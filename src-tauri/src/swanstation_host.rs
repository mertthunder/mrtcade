//! Native In-Process Libretro SwanStation (`swanstation_libretro.dll`) Host for mrtcade-rust.exe
//! Loads the open-source SwanStation PS1 Libretro core directly inside mrtcade's process:
//! - Software framebuffer (XRGB8888/RGB565) OR Offscreen OpenGL 3.3 Core HW-render FBO -> RGBA frame stream
//! - Direct winmm.dll waveOut 16-bit stereo PCM audio output
//! - Direct Libretro DualShock input_state_t (P1/P2 + analog sticks)
//! - Direct 2 MB PS1 SYSTEM_RAM read/write (`retro_get_memory_data(2)`) — ZERO savestate heuristics!
//! - Libretro Disk Control Interface (`RETRO_ENV_SET_DISK_CONTROL_INTERFACE` / EXT) for multi-disc swapping
//! - Per-game memory card & BIOS management helpers for PS1 & PS2

#[cfg(windows)]
use std::collections::HashMap;
#[cfg(windows)]
use std::ffi::{CStr, CString};
use std::fs;
#[cfg(windows)]
use std::os::raw::{c_char, c_int, c_uint, c_void};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicI32, AtomicU32, Ordering};
use std::sync::{Arc, Mutex, OnceLock};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[cfg(windows)]
const SWANSTATION_DLL_URL: &str =
    "https://buildbot.libretro.com/nightly/windows/x86_64/latest/swanstation_libretro.dll.zip";

fn cores_root() -> PathBuf {
    let base = std::env::var("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| std::env::temp_dir());
    let dir = base.join("mrtcade").join("cores");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn swanstation_dir() -> PathBuf {
    let d = cores_root().join("swanstation");
    let _ = fs::create_dir_all(&d);
    d
}

pub fn swanstation_sys_dir() -> PathBuf {
    let d = swanstation_dir().join("system");
    let _ = fs::create_dir_all(&d);
    d
}

pub fn swanstation_saves_dir() -> PathBuf {
    let d = swanstation_dir().join("saves");
    let _ = fs::create_dir_all(&d);
    d
}

pub fn swanstation_dll_path() -> PathBuf {
    swanstation_dir().join("swanstation_libretro.dll")
}

fn find_ps1_bios_name() -> Option<String> {
    // Also mirror any user BIOS already stored under %LOCALAPPDATA%\mrtcade\bios\ps1
    let alt_bios_dir = std::env::var("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| std::env::temp_dir())
        .join("mrtcade")
        .join("bios")
        .join("ps1");
    let sys = swanstation_sys_dir();
    if alt_bios_dir.is_dir() {
        if let Ok(rd) = fs::read_dir(&alt_bios_dir) {
            for e in rd.flatten() {
                let p = e.path();
                if p.is_file() {
                    if let Some(name) = p.file_name() {
                        let dst = sys.join(name);
                        if !dst.is_file() {
                            let _ = fs::copy(&p, &dst);
                        }
                    }
                }
            }
        }
    }
    let Ok(rd) = fs::read_dir(&sys) else { return None; };
    for e in rd.flatten() {
        let p = e.path();
        if !p.is_file() {
            continue;
        }
        let name = p.file_name().and_then(|s| s.to_str()).unwrap_or("");
        let low = name.to_lowercase();
        if (low.starts_with("scph") || low.starts_with("psx") || low.contains("psxonpsp"))
            && (low.ends_with(".bin") || low.ends_with(".rom"))
        {
            return Some(name.to_string());
        }
    }
    None
}

// =========================================================================
// Shared Runtime State
// =========================================================================

#[derive(Default, Clone)]
struct FrameBuffer {
    seq: u32,
    width: u32,
    height: u32,
    rgba: Vec<u8>,
}

struct PortInput {
    mask: AtomicU32,
    lx: AtomicI32,
    ly: AtomicI32,
    rx: AtomicI32,
    ry: AtomicI32,
}

impl Default for PortInput {
    fn default() -> Self {
        Self {
            mask: AtomicU32::new(0),
            lx: AtomicI32::new(0),
            ly: AtomicI32::new(0),
            rx: AtomicI32::new(0),
            ry: AtomicI32::new(0),
        }
    }
}

struct SwanControl {
    running: Arc<AtomicBool>,
    stop_flag: Arc<AtomicBool>,
    paused: Arc<AtomicBool>,
    reset_flag: Arc<AtomicBool>,
    volume_pct: Arc<AtomicU32>,
    muted: Arc<AtomicBool>,
    upscale: Arc<AtomicU32>,
    error: Mutex<String>,
    frame: Mutex<FrameBuffer>,
    frame_seq: AtomicU32,
    emu_fps_x10: AtomicU32,
    disc_index: AtomicU32,
    disc_count: AtomicU32,
    ports: [PortInput; 2],
    save_req: Mutex<Option<std::sync::mpsc::Sender<Result<Vec<u8>, String>>>>,
    load_req: Mutex<Option<(Vec<u8>, std::sync::mpsc::Sender<Result<(), String>>)>>,
    ram_read_req: Mutex<Option<(usize, usize, std::sync::mpsc::Sender<Vec<u8>>)>>,
    ram_write_req: Mutex<Option<(usize, Vec<u8>, std::sync::mpsc::Sender<bool>)>>,
    disc_swap_req: Mutex<Option<(u32, Option<String>, std::sync::mpsc::Sender<Result<u32, String>>)>>,
    handle: Mutex<Option<std::thread::JoinHandle<()>>>,
}

fn ctrl() -> &'static SwanControl {
    static C: OnceLock<SwanControl> = OnceLock::new();
    C.get_or_init(|| SwanControl {
        running: Arc::new(AtomicBool::new(false)),
        stop_flag: Arc::new(AtomicBool::new(false)),
        paused: Arc::new(AtomicBool::new(false)),
        reset_flag: Arc::new(AtomicBool::new(false)),
        volume_pct: Arc::new(AtomicU32::new(80)),
        muted: Arc::new(AtomicBool::new(false)),
        upscale: Arc::new(AtomicU32::new(2)),
        error: Mutex::new(String::new()),
        frame: Mutex::new(FrameBuffer::default()),
        frame_seq: AtomicU32::new(0),
        emu_fps_x10: AtomicU32::new(600),
        disc_index: AtomicU32::new(0),
        disc_count: AtomicU32::new(1),
        ports: [PortInput::default(), PortInput::default()],
        save_req: Mutex::new(None),
        load_req: Mutex::new(None),
        ram_read_req: Mutex::new(None),
        ram_write_req: Mutex::new(None),
        disc_swap_req: Mutex::new(None),
        handle: Mutex::new(None),
    })
}

// =========================================================================
// Win32 + Libretro SwanStation Host Implementation
// =========================================================================

#[cfg(windows)]
mod swan_abi {
    use std::os::raw::{c_char, c_double, c_float, c_int, c_uint, c_void};

    pub const RETRO_MEMORY_SYSTEM_RAM: c_uint = 2;
    pub const RETRO_HW_FRAME_BUFFER_VALID: *const c_void = (-1isize) as *const c_void;
    pub const RETRO_PIXEL_FORMAT_XRGB8888: c_uint = 1;
    pub const RETRO_PIXEL_FORMAT_RGB565: c_uint = 2;
    pub const RETRO_HW_CONTEXT_OPENGL: c_uint = 1;
    pub const RETRO_HW_CONTEXT_OPENGL_CORE: c_uint = 3;
    pub const RETRO_DEVICE_JOYPAD: c_uint = 1;
    pub const RETRO_DEVICE_ANALOG: c_uint = 5;
    pub const RETRO_DEVICE_INDEX_ANALOG_BUTTON: c_uint = 2;
    pub const RETRO_DEVICE_ID_JOYPAD_MASK: c_uint = 256;
    pub const RETRO_DEVICE_PS1_ANALOG: c_uint = (1 << 8) | RETRO_DEVICE_ANALOG;

    pub const RETRO_ENV_SET_ROTATION: c_uint = 1;
    pub const RETRO_ENV_GET_OVERSCAN: c_uint = 2;
    pub const RETRO_ENV_GET_CAN_DUPE: c_uint = 3;
    pub const RETRO_ENV_GET_SYSTEM_DIRECTORY: c_uint = 9;
    pub const RETRO_ENV_SET_PIXEL_FORMAT: c_uint = 10;
    pub const RETRO_ENV_SET_INPUT_DESCRIPTORS: c_uint = 11;
    pub const RETRO_ENV_SET_DISK_CONTROL_INTERFACE: c_uint = 13;
    pub const RETRO_ENV_SET_HW_RENDER: c_uint = 14;
    pub const RETRO_ENV_GET_VARIABLE: c_uint = 15;
    pub const RETRO_ENV_SET_VARIABLES: c_uint = 16;
    pub const RETRO_ENV_GET_VARIABLE_UPDATE: c_uint = 17;
    pub const RETRO_ENV_SET_SUPPORT_NO_GAME: c_uint = 18;
    pub const RETRO_ENV_GET_INPUT_DEVICE_CAPABILITIES: c_uint = 24;
    pub const RETRO_ENV_GET_LOG_INTERFACE: c_uint = 27;
    pub const RETRO_ENV_GET_SAVE_DIRECTORY: c_uint = 31;
    pub const RETRO_ENV_SET_SYSTEM_AV_INFO: c_uint = 32;
    pub const RETRO_ENV_SET_CONTROLLER_INFO: c_uint = 35;
    pub const RETRO_ENV_SET_GEOMETRY: c_uint = 37;
    pub const RETRO_ENV_GET_LANGUAGE: c_uint = 39;
    pub const RETRO_ENV_SET_SERIALIZATION_QUIRKS: c_uint = 44;
    pub const RETRO_ENV_GET_INPUT_BITMASKS: c_uint = 51;
    pub const RETRO_ENV_GET_CORE_OPTIONS_VERSION: c_uint = 52;
    pub const RETRO_ENV_SET_CORE_OPTIONS: c_uint = 53;
    pub const RETRO_ENV_SET_CORE_OPTIONS_INTL: c_uint = 54;
    pub const RETRO_ENV_SET_CORE_OPTIONS_DISPLAY: c_uint = 55;
    pub const RETRO_ENV_GET_PREFERRED_HW_RENDER: c_uint = 56;
    pub const RETRO_ENV_GET_DISK_CONTROL_INTERFACE_VERSION: c_uint = 57;
    pub const RETRO_ENV_SET_DISK_CONTROL_EXT_INTERFACE: c_uint = 58;
    pub const RETRO_ENV_SET_CORE_OPTIONS_V2: c_uint = 67;
    pub const RETRO_ENV_SET_CORE_OPTIONS_V2_INTL: c_uint = 68;
    pub const RETRO_ENV_EXPERIMENTAL: c_uint = 0x10000;

    #[repr(C)]
    pub struct RetroGameInfo {
        pub path: *const c_char,
        pub data: *const c_void,
        pub size: usize,
        pub meta: *const c_char,
    }

    #[repr(C)]
    pub struct RetroGameGeometry {
        pub base_width: c_uint,
        pub base_height: c_uint,
        pub max_width: c_uint,
        pub max_height: c_uint,
        pub aspect_ratio: c_float,
    }

    #[repr(C)]
    pub struct RetroSystemTiming {
        pub fps: c_double,
        pub sample_rate: c_double,
    }

    #[repr(C)]
    pub struct RetroSystemAvInfo {
        pub geometry: RetroGameGeometry,
        pub timing: RetroSystemTiming,
    }

    #[repr(C)]
    pub struct RetroVariable {
        pub key: *const c_char,
        pub value: *const c_char,
    }

    #[repr(C)]
    pub struct RetroCoreOptionValue {
        pub value: *const c_char,
        pub label: *const c_char,
    }

    #[repr(C)]
    pub struct RetroCoreOptionDefinition {
        pub key: *const c_char,
        pub desc: *const c_char,
        pub info: *const c_char,
        pub values: [RetroCoreOptionValue; 128],
        pub default_value: *const c_char,
    }

    #[repr(C)]
    pub struct RetroCoreOptionV2Definition {
        pub key: *const c_char,
        pub desc: *const c_char,
        pub desc_categorized: *const c_char,
        pub info: *const c_char,
        pub info_categorized: *const c_char,
        pub category_key: *const c_char,
        pub values: [RetroCoreOptionValue; 128],
        pub default_value: *const c_char,
    }

    #[repr(C)]
    pub struct RetroCoreOptionsV2 {
        pub categories: *const c_void,
        pub definitions: *const RetroCoreOptionV2Definition,
    }

    #[repr(C)]
    pub struct RetroLogCallback {
        pub log: extern "C" fn(level: c_int, fmt: *const c_char),
    }

    #[repr(C)]
    pub struct RetroControllerDescription {
        pub desc: *const c_char,
        pub id: c_uint,
    }

    #[repr(C)]
    pub struct RetroControllerInfo {
        pub types: *const RetroControllerDescription,
        pub num_types: c_uint,
    }

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    pub struct RetroDiskControlCallback {
        pub set_eject_state: Option<extern "C" fn(ejected: bool) -> bool>,
        pub get_eject_state: Option<extern "C" fn() -> bool>,
        pub get_image_index: Option<extern "C" fn() -> c_uint>,
        pub set_image_index: Option<extern "C" fn(index: c_uint) -> bool>,
        pub get_num_images: Option<extern "C" fn() -> c_uint>,
        pub replace_image_index: Option<extern "C" fn(index: c_uint, info: *const RetroGameInfo) -> bool>,
        pub add_image_index: Option<extern "C" fn() -> bool>,
    }

    #[repr(C)]
    pub struct RetroDiskControlExtCallback {
        pub set_eject_state: Option<extern "C" fn(ejected: bool) -> bool>,
        pub get_eject_state: Option<extern "C" fn() -> bool>,
        pub get_image_index: Option<extern "C" fn() -> c_uint>,
        pub set_image_index: Option<extern "C" fn(index: c_uint) -> bool>,
        pub get_num_images: Option<extern "C" fn() -> c_uint>,
        pub replace_image_index: Option<extern "C" fn(index: c_uint, info: *const RetroGameInfo) -> bool>,
        pub add_image_index: Option<extern "C" fn() -> bool>,
        pub set_initial_image: Option<extern "C" fn(index: c_uint, path: *const c_char) -> bool>,
        pub get_image_path: Option<extern "C" fn(index: c_uint, path: *mut c_char, len: usize) -> bool>,
        pub get_image_label: Option<extern "C" fn(index: c_uint, label: *mut c_char, len: usize) -> bool>,
    }

    pub type HwContextResetFn = Option<extern "C" fn()>;
    pub type HwGetCurrentFbFn = Option<extern "C" fn() -> usize>;
    pub type HwGetProcAddrFn = Option<extern "C" fn(*const c_char) -> *mut c_void>;

    #[repr(C)]
    pub struct RetroHwRenderCallback {
        pub context_type: c_uint,
        pub context_reset: HwContextResetFn,
        pub get_current_framebuffer: HwGetCurrentFbFn,
        pub get_proc_address: HwGetProcAddrFn,
        pub depth: bool,
        pub stencil: bool,
        pub bottom_left_origin: bool,
        pub version_major: c_uint,
        pub version_minor: c_uint,
        pub cache_context: bool,
        pub context_destroy: HwContextResetFn,
        pub debug_context: bool,
    }

    pub type EnvCb = extern "C" fn(cmd: c_uint, data: *mut c_void) -> bool;
    pub type VideoCb = extern "C" fn(data: *const c_void, width: c_uint, height: c_uint, pitch: usize);
    pub type AudioSampleCb = extern "C" fn(left: i16, right: i16);
    pub type AudioBatchCb = extern "C" fn(data: *const i16, frames: usize) -> usize;
    pub type InputPollCb = extern "C" fn();
    pub type InputStateCb = extern "C" fn(port: c_uint, device: c_uint, index: c_uint, id: c_uint) -> i16;
}

#[cfg(windows)]
mod win_swan {
    use super::swan_abi::*;
    use super::*;
    use std::ptr;

    #[link(name = "kernel32")]
    extern "system" {
        fn LoadLibraryW(name: *const u16) -> *mut c_void;
        fn FreeLibrary(hmod: *mut c_void) -> i32;
        fn GetProcAddress(hmod: *mut c_void, name: *const c_char) -> *mut c_void;
        fn SetDllDirectoryW(path: *const u16) -> i32;
        fn GetModuleHandleW(name: *const u16) -> *mut c_void;
    }

    #[link(name = "user32")]
    extern "system" {
        fn CreateWindowExW(
            ex_style: u32,
            class_name: *const u16,
            window_name: *const u16,
            style: u32,
            x: i32,
            y: i32,
            w: i32,
            h: i32,
            parent: *mut c_void,
            menu: *mut c_void,
            instance: *mut c_void,
            param: *mut c_void,
        ) -> *mut c_void;
        fn DestroyWindow(hwnd: *mut c_void) -> i32;
        fn GetDC(hwnd: *mut c_void) -> *mut c_void;
        fn ReleaseDC(hwnd: *mut c_void, hdc: *mut c_void) -> i32;
    }

    #[repr(C)]
    struct PixelFormatDescriptor {
        n_size: u16,
        n_version: u16,
        dw_flags: u32,
        i_pixel_type: u8,
        c_color_bits: u8,
        c_red_bits: u8,
        c_red_shift: u8,
        c_green_bits: u8,
        c_green_shift: u8,
        c_blue_bits: u8,
        c_blue_shift: u8,
        c_alpha_bits: u8,
        c_alpha_shift: u8,
        c_accum_bits: u8,
        c_accum_red_bits: u8,
        c_accum_green_bits: u8,
        c_accum_blue_bits: u8,
        c_accum_alpha_bits: u8,
        c_depth_bits: u8,
        c_stencil_bits: u8,
        c_aux_buffers: u8,
        i_layer_type: u8,
        b_reserved: u8,
        dw_layer_mask: u32,
        dw_visible_mask: u32,
        dw_damage_mask: u32,
    }

    #[link(name = "gdi32")]
    extern "system" {
        fn ChoosePixelFormat(hdc: *mut c_void, pfd: *const PixelFormatDescriptor) -> i32;
        fn SetPixelFormat(hdc: *mut c_void, format: i32, pfd: *const PixelFormatDescriptor) -> i32;
    }

    #[link(name = "opengl32")]
    extern "system" {
        fn wglCreateContext(hdc: *mut c_void) -> *mut c_void;
        fn wglDeleteContext(hglrc: *mut c_void) -> i32;
        fn wglMakeCurrent(hdc: *mut c_void, hglrc: *mut c_void) -> i32;
        fn wglGetProcAddress(name: *const c_char) -> *mut c_void;
        fn glReadPixels(x: i32, y: i32, w: i32, h: i32, format: u32, ty: u32, data: *mut c_void);
        fn glPixelStorei(pname: u32, param: i32);
    }

    #[repr(C)]
    struct WaveFormatEx {
        w_format_tag: u16,
        n_channels: u16,
        n_samples_per_sec: u32,
        n_avg_bytes_per_sec: u32,
        n_block_align: u16,
        w_bits_per_sample: u16,
        cb_size: u16,
    }

    #[repr(C)]
    struct WaveHdr {
        lp_data: *mut u8,
        dw_buffer_length: u32,
        dw_bytes_recorded: u32,
        dw_user: usize,
        dw_flags: u32,
        dw_loops: u32,
        lp_next: *mut WaveHdr,
        reserved: usize,
    }

    #[link(name = "winmm")]
    extern "system" {
        fn waveOutOpen(
            phwo: *mut *mut c_void,
            device_id: u32,
            pwfx: *const WaveFormatEx,
            callback: usize,
            instance: usize,
            fdw_open: u32,
        ) -> u32;
        fn waveOutPrepareHeader(hwo: *mut c_void, pwh: *mut WaveHdr, cbwh: u32) -> u32;
        fn waveOutUnprepareHeader(hwo: *mut c_void, pwh: *mut WaveHdr, cbwh: u32) -> u32;
        fn waveOutWrite(hwo: *mut c_void, pwh: *mut WaveHdr, cbwh: u32) -> u32;
        fn waveOutReset(hwo: *mut c_void) -> u32;
        fn waveOutClose(hwo: *mut c_void) -> u32;
        fn timeBeginPeriod(u_period: u32) -> u32;
        fn timeEndPeriod(u_period: u32) -> u32;
    }

    const GL_TEXTURE_2D: u32 = 0x0DE1;
    const GL_RGBA: u32 = 0x1908;
    const GL_RGBA8: i32 = 0x8058;
    const GL_UNSIGNED_BYTE: u32 = 0x1401;
    const GL_TEXTURE_MIN_FILTER: u32 = 0x2801;
    const GL_TEXTURE_MAG_FILTER: u32 = 0x2800;
    const GL_LINEAR: i32 = 0x2601;
    const GL_FRAMEBUFFER: u32 = 0x8D40;
    const GL_READ_FRAMEBUFFER: u32 = 0x8CA8;
    const GL_RENDERBUFFER: u32 = 0x8D41;
    const GL_COLOR_ATTACHMENT0: u32 = 0x8CE0;
    const GL_DEPTH_STENCIL_ATTACHMENT: u32 = 0x821A;
    const GL_DEPTH24_STENCIL8: u32 = 0x88F0;
    const GL_PACK_ALIGNMENT: u32 = 0x0D05;
    const GL_FRAMEBUFFER_COMPLETE: u32 = 0x8CD5;

    type GlGenFn = extern "system" fn(i32, *mut u32);
    type GlDeleteFn = extern "system" fn(i32, *const u32);
    type GlBindFn = extern "system" fn(u32, u32);
    type GlTexImage2DFn = extern "system" fn(u32, i32, i32, i32, i32, i32, u32, u32, *const c_void);
    type GlTexParamIFn = extern "system" fn(u32, u32, i32);
    type GlRenderbufferStorageFn = extern "system" fn(u32, u32, i32, i32);
    type GlFramebufferTexture2DFn = extern "system" fn(u32, u32, u32, u32, i32);
    type GlFramebufferRenderbufferFn = extern "system" fn(u32, u32, u32, u32);
    type GlCheckFramebufferStatusFn = extern "system" fn(u32) -> u32;
    type WglCreateContextAttribsArbFn =
        extern "system" fn(*mut c_void, *mut c_void, *const i32) -> *mut c_void;

    struct GlFboProcs {
        gen_fb: GlGenFn,
        del_fb: GlDeleteFn,
        bind_fb: GlBindFn,
        gen_tex: GlGenFn,
        del_tex: GlDeleteFn,
        bind_tex: GlBindFn,
        tex_img: GlTexImage2DFn,
        tex_param: GlTexParamIFn,
        gen_rb: GlGenFn,
        del_rb: GlDeleteFn,
        bind_rb: GlBindFn,
        rb_storage: GlRenderbufferStorageFn,
        fb_tex: GlFramebufferTexture2DFn,
        fb_rb: GlFramebufferRenderbufferFn,
        check_fb: GlCheckFramebufferStatusFn,
    }

    fn to_wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    unsafe fn gl_sym(name: &str) -> *mut c_void {
        let cs = CString::new(name).unwrap();
        let p = wglGetProcAddress(cs.as_ptr());
        let addr = p as usize;
        if addr > 3 && addr != usize::MAX {
            return p;
        }
        let gl_name = to_wide("opengl32.dll");
        let h = GetModuleHandleW(gl_name.as_ptr());
        if !h.is_null() {
            return GetProcAddress(h, cs.as_ptr());
        }
        ptr::null_mut()
    }

    unsafe fn load_fbo_procs() -> Option<GlFboProcs> {
        let p = |s: &str| -> *mut c_void { gl_sym(s) };
        let gen_fb = p("glGenFramebuffers");
        let del_fb = p("glDeleteFramebuffers");
        let bind_fb = p("glBindFramebuffer");
        let gen_tex = p("glGenTextures");
        let del_tex = p("glDeleteTextures");
        let bind_tex = p("glBindTexture");
        let tex_img = p("glTexImage2D");
        let tex_param = p("glTexParameteri");
        let gen_rb = p("glGenRenderbuffers");
        let del_rb = p("glDeleteRenderbuffers");
        let bind_rb = p("glBindRenderbuffer");
        let rb_storage = p("glRenderbufferStorage");
        let fb_tex = p("glFramebufferTexture2D");
        let fb_rb = p("glFramebufferRenderbuffer");
        let check_fb = p("glCheckFramebufferStatus");
        if gen_fb.is_null() || bind_fb.is_null() || gen_tex.is_null() || fb_tex.is_null() || gen_rb.is_null() || fb_rb.is_null() {
            return None;
        }
        Some(GlFboProcs {
            gen_fb: std::mem::transmute(gen_fb),
            del_fb: std::mem::transmute(del_fb),
            bind_fb: std::mem::transmute(bind_fb),
            gen_tex: std::mem::transmute(gen_tex),
            del_tex: std::mem::transmute(del_tex),
            bind_tex: std::mem::transmute(bind_tex),
            tex_img: std::mem::transmute(tex_img),
            tex_param: std::mem::transmute(tex_param),
            gen_rb: std::mem::transmute(gen_rb),
            del_rb: std::mem::transmute(del_rb),
            bind_rb: std::mem::transmute(bind_rb),
            rb_storage: std::mem::transmute(rb_storage),
            fb_tex: std::mem::transmute(fb_tex),
            fb_rb: std::mem::transmute(fb_rb),
            check_fb: std::mem::transmute(check_fb),
        })
    }

    struct WaveOutRing {
        hwo: *mut c_void,
        bufs: Vec<Box<[u8]>>,
        hdrs: Vec<Box<WaveHdr>>,
        idx: usize,
        acc: Vec<i16>,
    }

    impl WaveOutRing {
        unsafe fn new(sample_rate: u32) -> Option<Self> {
            let sr = sample_rate.clamp(16000, 96000);
            let wfx = WaveFormatEx {
                w_format_tag: 1,
                n_channels: 2,
                n_samples_per_sec: sr,
                n_avg_bytes_per_sec: sr * 4,
                n_block_align: 4,
                w_bits_per_sample: 16,
                cb_size: 0,
            };
            let mut hwo: *mut c_void = ptr::null_mut();
            if waveOutOpen(&mut hwo, u32::MAX, &wfx, 0, 0, 0) != 0 || hwo.is_null() {
                return None;
            }
            const SLOTS: usize = 10;
            const BYTES: usize = 4096;
            let mut bufs = Vec::with_capacity(SLOTS);
            let mut hdrs = Vec::with_capacity(SLOTS);
            for _ in 0..SLOTS {
                let mut b = vec![0u8; BYTES].into_boxed_slice();
                let h = Box::new(WaveHdr {
                    lp_data: b.as_mut_ptr(),
                    dw_buffer_length: BYTES as u32,
                    dw_bytes_recorded: 0,
                    dw_user: 0,
                    dw_flags: 0,
                    dw_loops: 0,
                    lp_next: ptr::null_mut(),
                    reserved: 0,
                });
                bufs.push(b);
                hdrs.push(h);
            }
            Some(Self { hwo, bufs, hdrs, idx: 0, acc: Vec::with_capacity(2048) })
        }

        unsafe fn push_stereo(&mut self, samples: &[i16], vol_pct: u32, muted: bool) {
            let scale = if muted || vol_pct == 0 {
                0.0f32
            } else {
                (vol_pct.min(100) as f32) / 100.0f32
            };
            for &s in samples {
                let v = (s as f32 * scale).round().clamp(-32767.0, 32767.0) as i16;
                self.acc.push(v);
            }
            const CHUNK_SAMPLES: usize = 2048;
            while self.acc.len() >= CHUNK_SAMPLES {
                let slot = self.idx % self.hdrs.len();
                let hdr = self.hdrs[slot].as_mut();
                if (hdr.dw_flags & 0x10) != 0 && (hdr.dw_flags & 0x01) == 0 {
                    self.acc.drain(0..CHUNK_SAMPLES);
                    continue;
                }
                if (hdr.dw_flags & 0x02) != 0 {
                    waveOutUnprepareHeader(self.hwo, hdr, std::mem::size_of::<WaveHdr>() as u32);
                }
                let src = &self.acc[0..CHUNK_SAMPLES];
                let dst = &mut self.bufs[slot][0..CHUNK_SAMPLES * 2];
                for (i, &sm) in src.iter().enumerate() {
                    let le = sm.to_le_bytes();
                    dst[i * 2] = le[0];
                    dst[i * 2 + 1] = le[1];
                }
                hdr.lp_data = dst.as_mut_ptr();
                hdr.dw_buffer_length = (CHUNK_SAMPLES * 2) as u32;
                hdr.dw_flags = 0;
                waveOutPrepareHeader(self.hwo, hdr, std::mem::size_of::<WaveHdr>() as u32);
                waveOutWrite(self.hwo, hdr, std::mem::size_of::<WaveHdr>() as u32);
                self.acc.drain(0..CHUNK_SAMPLES);
                self.idx = self.idx.wrapping_add(1);
            }
        }

        unsafe fn close(mut self) {
            waveOutReset(self.hwo);
            for hdr in self.hdrs.iter_mut() {
                if (hdr.dw_flags & 0x02) != 0 {
                    waveOutUnprepareHeader(self.hwo, hdr.as_mut(), std::mem::size_of::<WaveHdr>() as u32);
                }
            }
            waveOutClose(self.hwo);
        }
    }

    struct ActiveCtx {
        sys_dir: CString,
        save_dir: CString,
        pixel_format: c_uint,
        vars: HashMap<String, CString>,
        hw_reset: HwContextResetFn,
        hw_destroy: HwContextResetFn,
        hw_bottom_left: bool,
        hw_ready: bool,
        fbo_id: u32,
        tex_id: u32,
        rb_id: u32,
        fbo_w: i32,
        fbo_h: i32,
        pad_device_id: c_uint,
        disk_cb: RetroDiskControlCallback,
        gl_procs: Option<GlFboProcs>,
        raw_scratch: Vec<u8>,
        frame_out: Vec<u8>,
        audio: Option<WaveOutRing>,
        target_sample_rate: u32,
        fps: f64,
        upscale: u32,
    }

    static mut ACTIVE_CTX: *mut ActiveCtx = ptr::null_mut();

    extern "C" fn log_noop(_level: c_int, _fmt: *const c_char) {}

    extern "C" fn get_current_fb_cb() -> usize {
        unsafe {
            if ACTIVE_CTX.is_null() { return 0; }
            (*ACTIVE_CTX).fbo_id as usize
        }
    }

    extern "C" fn get_gl_proc_cb(sym: *const c_char) -> *mut c_void {
        if sym.is_null() { return ptr::null_mut(); }
        unsafe {
            let s = CStr::from_ptr(sym).to_string_lossy();
            gl_sym(&s)
        }
    }

    fn pick_swan_var(
        key: &str,
        allowed: &[String],
        default_val: Option<&str>,
        hw_ready: bool,
        upscale: u32,
    ) -> Option<String> {
        let low = key.to_lowercase();
        let find_match = |pred: &dyn Fn(&str) -> bool| -> Option<String> {
            allowed.iter().find(|v| pred(&v.to_lowercase())).cloned()
        };
        if low.contains("gpu.renderer") || low.ends_with("renderer") {
            if hw_ready {
                return find_match(&|v| v == "opengl")
                    .or_else(|| find_match(&|v| v.contains("software")));
            }
            return find_match(&|v| v.contains("software"));
        }
        if low.contains("resolutionscale") || low.contains("internal_resolution") {
            let want = upscale.clamp(1, 4).to_string();
            return find_match(&|v| v == want || v.starts_with(&want))
                .or_else(|| find_match(&|v| v == "1"));
        }
        if low.contains("pgxpenable") {
            return find_match(&|v| v == "true" || v == "enabled" || v == "on");
        }
        if low.contains("controller1.type") || low.contains("controller2.type") {
            return find_match(&|v| v.contains("analogcontroller") || v.contains("dualshock"))
                .or_else(|| allowed.first().cloned());
        }
        if low.contains("memorycards.card1type") {
            return find_match(&|v| v == "pergametitle" || v == "libretro")
                .or_else(|| allowed.first().cloned());
        }
        if let Some(dv) = default_val {
            if !dv.is_empty() {
                return Some(dv.to_string());
            }
        }
        allowed.first().cloned()
    }

    unsafe fn register_var(ctx: &mut ActiveCtx, key: &str, opts: &[String], def_val: Option<&str>) {
        if let Some(val) = pick_swan_var(key, opts, def_val, ctx.hw_ready, ctx.upscale) {
            if let Ok(cs) = CString::new(val) {
                ctx.vars.insert(key.to_string(), cs);
            }
        }
    }

    unsafe fn ensure_fbo(ctx: &mut ActiveCtx, w: i32, h: i32) {
        let nw = w.clamp(320, 2560);
        let nh = h.clamp(240, 2048);
        let Some(gl) = ctx.gl_procs.as_ref() else { return; };
        if ctx.fbo_id != 0 && ctx.fbo_w == nw && ctx.fbo_h == nh {
            return;
        }
        if ctx.fbo_id != 0 {
            (gl.del_fb)(1, &ctx.fbo_id);
            (gl.del_tex)(1, &ctx.tex_id);
            (gl.del_rb)(1, &ctx.rb_id);
            ctx.fbo_id = 0;
        }
        let mut fb = 0u32;
        let mut tex = 0u32;
        let mut rb = 0u32;
        (gl.gen_fb)(1, &mut fb);
        (gl.bind_fb)(GL_FRAMEBUFFER, fb);
        (gl.gen_tex)(1, &mut tex);
        (gl.bind_tex)(GL_TEXTURE_2D, tex);
        (gl.tex_img)(GL_TEXTURE_2D, 0, GL_RGBA8, nw, nh, 0, GL_RGBA, GL_UNSIGNED_BYTE, ptr::null());
        (gl.tex_param)(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
        (gl.tex_param)(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
        (gl.fb_tex)(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, tex, 0);
        (gl.gen_rb)(1, &mut rb);
        (gl.bind_rb)(GL_RENDERBUFFER, rb);
        (gl.rb_storage)(GL_RENDERBUFFER, GL_DEPTH24_STENCIL8, nw, nh);
        (gl.fb_rb)(GL_FRAMEBUFFER, GL_DEPTH_STENCIL_ATTACHMENT, GL_RENDERBUFFER, rb);
        if (gl.check_fb)(GL_FRAMEBUFFER) == GL_FRAMEBUFFER_COMPLETE {
            ctx.fbo_id = fb;
            ctx.tex_id = tex;
            ctx.rb_id = rb;
            ctx.fbo_w = nw;
            ctx.fbo_h = nh;
        } else {
            (gl.del_fb)(1, &fb);
            (gl.del_tex)(1, &tex);
            (gl.del_rb)(1, &rb);
        }
    }

    extern "C" fn env_cb(cmd: c_uint, data: *mut c_void) -> bool {
        unsafe {
            if ACTIVE_CTX.is_null() { return false; }
            let ctx = &mut *ACTIVE_CTX;
            let base = cmd & !RETRO_ENV_EXPERIMENTAL;
            match base {
                RETRO_ENV_GET_SYSTEM_DIRECTORY => {
                    if !data.is_null() { *(data as *mut *const c_char) = ctx.sys_dir.as_ptr(); }
                    true
                }
                RETRO_ENV_GET_SAVE_DIRECTORY => {
                    if !data.is_null() { *(data as *mut *const c_char) = ctx.save_dir.as_ptr(); }
                    true
                }
                RETRO_ENV_GET_CAN_DUPE => {
                    if !data.is_null() { *(data as *mut bool) = true; }
                    true
                }
                RETRO_ENV_GET_OVERSCAN => {
                    if !data.is_null() { *(data as *mut bool) = false; }
                    true
                }
                RETRO_ENV_GET_INPUT_BITMASKS => true,
                RETRO_ENV_SET_ROTATION | RETRO_ENV_SET_INPUT_DESCRIPTORS | RETRO_ENV_SET_CORE_OPTIONS_DISPLAY | RETRO_ENV_SET_SERIALIZATION_QUIRKS => true,
                RETRO_ENV_SET_SUPPORT_NO_GAME => true,
                RETRO_ENV_GET_DISK_CONTROL_INTERFACE_VERSION => {
                    if !data.is_null() { *(data as *mut c_uint) = 1; }
                    true
                }
                RETRO_ENV_SET_DISK_CONTROL_INTERFACE => {
                    if !data.is_null() {
                        let d = &*(data as *const RetroDiskControlCallback);
                        ctx.disk_cb = *d;
                    }
                    true
                }
                RETRO_ENV_SET_DISK_CONTROL_EXT_INTERFACE => {
                    if !data.is_null() {
                        let d = &*(data as *const RetroDiskControlExtCallback);
                        ctx.disk_cb = RetroDiskControlCallback {
                            set_eject_state: d.set_eject_state,
                            get_eject_state: d.get_eject_state,
                            get_image_index: d.get_image_index,
                            set_image_index: d.set_image_index,
                            get_num_images: d.get_num_images,
                            replace_image_index: d.replace_image_index,
                            add_image_index: d.add_image_index,
                        };
                    }
                    true
                }
                RETRO_ENV_SET_CONTROLLER_INFO => {
                    if !data.is_null() {
                        let info = &*(data as *const RetroControllerInfo);
                        if !info.types.is_null() && info.num_types > 0 {
                            for i in 0..(info.num_types as usize).min(32) {
                                let d = &*info.types.add(i);
                                if !d.desc.is_null() {
                                    let name = CStr::from_ptr(d.desc).to_string_lossy().to_lowercase();
                                    if name.contains("dualshock") || name.contains("analog") {
                                        ctx.pad_device_id = d.id;
                                        break;
                                    }
                                }
                            }
                        }
                    }
                    true
                }
                RETRO_ENV_GET_LANGUAGE => {
                    if !data.is_null() { *(data as *mut c_uint) = 0; }
                    true
                }
                RETRO_ENV_GET_INPUT_DEVICE_CAPABILITIES => {
                    if !data.is_null() {
                        *(data as *mut u64) = (1u64 << RETRO_DEVICE_JOYPAD) | (1u64 << RETRO_DEVICE_ANALOG);
                    }
                    true
                }
                RETRO_ENV_SET_PIXEL_FORMAT => {
                    if data.is_null() { return false; }
                    let fmt = *(data as *const c_uint);
                    if fmt == RETRO_PIXEL_FORMAT_XRGB8888 || fmt == RETRO_PIXEL_FORMAT_RGB565 {
                        ctx.pixel_format = fmt;
                        true
                    } else {
                        false
                    }
                }
                RETRO_ENV_GET_PREFERRED_HW_RENDER => {
                    if !data.is_null() {
                        *(data as *mut c_uint) = if ctx.hw_ready { RETRO_HW_CONTEXT_OPENGL_CORE } else { 0 };
                    }
                    ctx.hw_ready
                }
                RETRO_ENV_SET_HW_RENDER => {
                    if data.is_null() || !ctx.hw_ready { return false; }
                    let cb = &mut *(data as *mut RetroHwRenderCallback);
                    if cb.context_type == RETRO_HW_CONTEXT_OPENGL_CORE || cb.context_type == RETRO_HW_CONTEXT_OPENGL {
                        ctx.hw_reset = cb.context_reset;
                        ctx.hw_destroy = cb.context_destroy;
                        ctx.hw_bottom_left = cb.bottom_left_origin;
                        cb.get_current_framebuffer = Some(get_current_fb_cb);
                        cb.get_proc_address = Some(get_gl_proc_cb);
                        true
                    } else {
                        false
                    }
                }
                RETRO_ENV_GET_CORE_OPTIONS_VERSION => {
                    if !data.is_null() { *(data as *mut c_uint) = 2; }
                    true
                }
                RETRO_ENV_SET_VARIABLES => {
                    if data.is_null() { return false; }
                    let mut p = data as *const RetroVariable;
                    while !(*p).key.is_null() && !(*p).value.is_null() {
                        let k = CStr::from_ptr((*p).key).to_string_lossy().to_string();
                        let v = CStr::from_ptr((*p).value).to_string_lossy().to_string();
                        if let Some(pipe_part) = v.split(';').nth(1) {
                            let opts: Vec<String> = pipe_part.trim().split('|').map(|s| s.trim().to_string()).collect();
                            register_var(ctx, &k, &opts, None);
                        }
                        p = p.add(1);
                    }
                    true
                }
                RETRO_ENV_SET_CORE_OPTIONS | RETRO_ENV_SET_CORE_OPTIONS_INTL => {
                    if data.is_null() { return false; }
                    let mut p = if base == RETRO_ENV_SET_CORE_OPTIONS_INTL {
                        *(data as *const *const RetroCoreOptionDefinition)
                    } else {
                        data as *const RetroCoreOptionDefinition
                    };
                    if p.is_null() { return false; }
                    while !(*p).key.is_null() {
                        let k = CStr::from_ptr((*p).key).to_string_lossy().to_string();
                        let mut opts = Vec::new();
                        for v in (*p).values.iter() {
                            if v.value.is_null() { break; }
                            opts.push(CStr::from_ptr(v.value).to_string_lossy().to_string());
                        }
                        let def_str = if !(*p).default_value.is_null() {
                            Some(CStr::from_ptr((*p).default_value).to_string_lossy().to_string())
                        } else { None };
                        register_var(ctx, &k, &opts, def_str.as_deref());
                        p = p.add(1);
                    }
                    true
                }
                RETRO_ENV_SET_CORE_OPTIONS_V2 | RETRO_ENV_SET_CORE_OPTIONS_V2_INTL => {
                    if data.is_null() { return false; }
                    let v2_ptr = if base == RETRO_ENV_SET_CORE_OPTIONS_V2_INTL {
                        *(data as *const *const RetroCoreOptionsV2)
                    } else {
                        data as *const RetroCoreOptionsV2
                    };
                    if v2_ptr.is_null() || (*v2_ptr).definitions.is_null() { return false; }
                    let mut p = (*v2_ptr).definitions;
                    while !(*p).key.is_null() {
                        let k = CStr::from_ptr((*p).key).to_string_lossy().to_string();
                        let mut opts = Vec::new();
                        for v in (*p).values.iter() {
                            if v.value.is_null() { break; }
                            opts.push(CStr::from_ptr(v.value).to_string_lossy().to_string());
                        }
                        let def_str = if !(*p).default_value.is_null() {
                            Some(CStr::from_ptr((*p).default_value).to_string_lossy().to_string())
                        } else { None };
                        register_var(ctx, &k, &opts, def_str.as_deref());
                        p = p.add(1);
                    }
                    true
                }
                RETRO_ENV_GET_VARIABLE => {
                    if data.is_null() { return false; }
                    let var = &mut *(data as *mut RetroVariable);
                    if var.key.is_null() { return false; }
                    let k = CStr::from_ptr(var.key).to_string_lossy();
                    if let Some(cs) = ctx.vars.get(k.as_ref()) {
                        var.value = cs.as_ptr();
                        true
                    } else {
                        var.value = ptr::null();
                        false
                    }
                }
                RETRO_ENV_GET_VARIABLE_UPDATE => {
                    if !data.is_null() { *(data as *mut bool) = false; }
                    true
                }
                RETRO_ENV_GET_LOG_INTERFACE => {
                    if !data.is_null() { (*(data as *mut RetroLogCallback)).log = log_noop; }
                    true
                }
                RETRO_ENV_SET_GEOMETRY => true,
                RETRO_ENV_SET_SYSTEM_AV_INFO => {
                    if !data.is_null() {
                        let av = &*(data as *const RetroSystemAvInfo);
                        if av.timing.fps > 10.0 && av.timing.fps < 120.0 { ctx.fps = av.timing.fps; }
                        if av.timing.sample_rate > 10000.0 { ctx.target_sample_rate = av.timing.sample_rate.round() as u32; }
                    }
                    true
                }
                _ => false,
            }
        }
    }

    extern "C" fn video_cb(data: *const c_void, width: c_uint, height: c_uint, pitch: usize) {
        if data.is_null() || width == 0 || height == 0 { return; }
        unsafe {
            if ACTIVE_CTX.is_null() { return; }
            let ctx = &mut *ACTIVE_CTX;
            let w = (width as i32).clamp(1, 2560);
            let h = (height as i32).clamp(1, 2048);

            if data == RETRO_HW_FRAME_BUFFER_VALID {
                if let Some(gl) = ctx.gl_procs.as_ref() {
                    if ctx.fbo_id == 0 { return; }
                    let rw = w.min(ctx.fbo_w);
                    let rh = h.min(ctx.fbo_h);
                    let need = (rw * rh * 4) as usize;
                    if ctx.raw_scratch.len() < need { ctx.raw_scratch.resize(need, 0); }
                    (gl.bind_fb)(GL_READ_FRAMEBUFFER, ctx.fbo_id);
                    glPixelStorei(GL_PACK_ALIGNMENT, 1);
                    glReadPixels(0, 0, rw, rh, GL_RGBA, GL_UNSIGNED_BYTE, ctx.raw_scratch.as_mut_ptr() as *mut c_void);
                    (gl.bind_fb)(GL_READ_FRAMEBUFFER, 0);
                    if ctx.frame_out.len() != need { ctx.frame_out.resize(need, 0); }
                    if ctx.hw_bottom_left {
                        let row_bytes = (rw * 4) as usize;
                        for y in 0..(rh as usize) {
                            let src_y = (rh as usize) - 1 - y;
                            ctx.frame_out[y * row_bytes..(y + 1) * row_bytes]
                                .copy_from_slice(&ctx.raw_scratch[src_y * row_bytes..(src_y + 1) * row_bytes]);
                        }
                    } else {
                        ctx.frame_out[..need].copy_from_slice(&ctx.raw_scratch[..need]);
                    }
                    if w > ctx.fbo_w || h > ctx.fbo_h {
                        ensure_fbo(ctx, w.max(ctx.fbo_w), h.max(ctx.fbo_h));
                    }
                    let c = ctrl();
                    if let Ok(mut fb) = c.frame.try_lock() {
                        let next_seq = c.frame_seq.fetch_add(1, Ordering::Relaxed) + 1;
                        fb.seq = next_seq;
                        fb.width = rw as u32;
                        fb.height = rh as u32;
                        std::mem::swap(&mut fb.rgba, &mut ctx.frame_out);
                    }
                }
                return;
            }

            let uw = w as usize;
            let uh = h as usize;
            let mut out = vec![0u8; uw * uh * 4];
            let src_base = data as *const u8;
            if ctx.pixel_format == RETRO_PIXEL_FORMAT_XRGB8888 {
                for y in 0..uh {
                    let row = src_base.add(y * pitch);
                    let dst = &mut out[y * uw * 4..(y + 1) * uw * 4];
                    for x in 0..uw {
                        let b = *row.add(x * 4);
                        let g = *row.add(x * 4 + 1);
                        let r = *row.add(x * 4 + 2);
                        dst[x * 4] = r;
                        dst[x * 4 + 1] = g;
                        dst[x * 4 + 2] = b;
                        dst[x * 4 + 3] = 255;
                    }
                }
            } else {
                for y in 0..uh {
                    let row = src_base.add(y * pitch) as *const u16;
                    let dst = &mut out[y * uw * 4..(y + 1) * uw * 4];
                    for x in 0..uw {
                        let px = *row.add(x);
                        dst[x * 4] = (((px >> 11) & 0x1f) as u32 * 255 / 31) as u8;
                        dst[x * 4 + 1] = (((px >> 5) & 0x3f) as u32 * 255 / 63) as u8;
                        dst[x * 4 + 2] = ((px & 0x1f) as u32 * 255 / 31) as u8;
                        dst[x * 4 + 3] = 255;
                    }
                }
            }
            let c = ctrl();
            if let Ok(mut fb) = c.frame.try_lock() {
                let next_seq = c.frame_seq.fetch_add(1, Ordering::Relaxed) + 1;
                fb.seq = next_seq;
                fb.width = uw as u32;
                fb.height = uh as u32;
                fb.rgba = out;
            }
        }
    }

    extern "C" fn audio_sample_cb(left: i16, right: i16) {
        audio_batch_cb(&[left, right][0], 1);
    }

    extern "C" fn audio_batch_cb(data: *const i16, frames: usize) -> usize {
        if data.is_null() || frames == 0 { return frames; }
        unsafe {
            if ACTIVE_CTX.is_null() { return frames; }
            let ctx = &mut *ACTIVE_CTX;
            let c = ctrl();
            let slice = std::slice::from_raw_parts(data, frames * 2);
            if let Some(ring) = ctx.audio.as_mut() {
                ring.push_stereo(slice, c.volume_pct.load(Ordering::Relaxed), c.muted.load(Ordering::Relaxed));
            }
        }
        frames
    }

    extern "C" fn input_poll_cb() {}

    extern "C" fn input_state_cb(port: c_uint, device: c_uint, index: c_uint, id: c_uint) -> i16 {
        let idx = port as usize;
        if idx >= 2 { return 0; }
        let p = &ctrl().ports[idx];
        let base_dev = device & 0xFF;
        let mask = p.mask.load(Ordering::Relaxed);
        if base_dev == RETRO_DEVICE_ANALOG {
            return match (index, id) {
                (0, 0) => p.lx.load(Ordering::Relaxed).clamp(-32767, 32767) as i16,
                (0, 1) => p.ly.load(Ordering::Relaxed).clamp(-32767, 32767) as i16,
                (1, 0) => p.rx.load(Ordering::Relaxed).clamp(-32767, 32767) as i16,
                (1, 1) => p.ry.load(Ordering::Relaxed).clamp(-32767, 32767) as i16,
                (RETRO_DEVICE_INDEX_ANALOG_BUTTON, btn_id) if btn_id < 16 => {
                    if (mask & (1u32 << btn_id)) != 0 { 32767 } else { 0 }
                }
                _ => 0,
            };
        }
        if base_dev != RETRO_DEVICE_JOYPAD { return 0; }
        if id == RETRO_DEVICE_ID_JOYPAD_MASK { return (mask & 0xFFFF) as i16; }
        if id < 16 { return if (mask & (1u32 << id)) != 0 { 1 } else { 0 }; }
        0
    }

    pub fn run_thread(dll_path: PathBuf, rom_path: String) {
        let c = ctrl();
        let set_err = |msg: String| {
            if let Ok(mut e) = c.error.lock() { *e = msg; }
            c.running.store(false, Ordering::SeqCst);
        };

        unsafe {
            let dll_dir_w = to_wide(&dll_path.parent().unwrap_or(Path::new(".")).to_string_lossy());
            SetDllDirectoryW(dll_dir_w.as_ptr());
            let dll_w = to_wide(&dll_path.to_string_lossy());
            let hmod = LoadLibraryW(dll_w.as_ptr());
            if hmod.is_null() {
                set_err("Could not load swanstation_libretro.dll (missing VC++ runtime or corrupt download).".into());
                return;
            }

            macro_rules! load_sym {
                ($name:expr, $ty:ty) => {{
                    let cs = CString::new($name).unwrap();
                    let p = GetProcAddress(hmod, cs.as_ptr());
                    if p.is_null() {
                        FreeLibrary(hmod);
                        set_err(format!("swanstation_libretro.dll missing symbol: {}", $name));
                        return;
                    }
                    std::mem::transmute::<*mut c_void, $ty>(p)
                }};
            }

            let retro_init: extern "C" fn() = load_sym!("retro_init", _);
            let retro_deinit: extern "C" fn() = load_sym!("retro_deinit", _);
            let retro_set_env: extern "C" fn(EnvCb) = load_sym!("retro_set_environment", _);
            let retro_set_video: extern "C" fn(VideoCb) = load_sym!("retro_set_video_refresh", _);
            let retro_set_audio_s: extern "C" fn(AudioSampleCb) = load_sym!("retro_set_audio_sample", _);
            let retro_set_audio_b: extern "C" fn(AudioBatchCb) = load_sym!("retro_set_audio_sample_batch", _);
            let retro_set_input_poll: extern "C" fn(InputPollCb) = load_sym!("retro_set_input_poll", _);
            let retro_set_input_state: extern "C" fn(InputStateCb) = load_sym!("retro_set_input_state", _);
            let retro_load_game: extern "C" fn(*const RetroGameInfo) -> bool = load_sym!("retro_load_game", _);
            let retro_unload_game: extern "C" fn() = load_sym!("retro_unload_game", _);
            let retro_run: extern "C" fn() = load_sym!("retro_run", _);
            let retro_reset: extern "C" fn() = load_sym!("retro_reset", _);
            let retro_serialize_size: extern "C" fn() -> usize = load_sym!("retro_serialize_size", _);
            let retro_serialize: extern "C" fn(*mut c_void, usize) -> bool = load_sym!("retro_serialize", _);
            let retro_unserialize: extern "C" fn(*const c_void, usize) -> bool = load_sym!("retro_unserialize", _);
            let retro_get_system_av_info: extern "C" fn(*mut RetroSystemAvInfo) = load_sym!("retro_get_system_av_info", _);
            let retro_set_controller_port_device: extern "C" fn(c_uint, c_uint) = load_sym!("retro_set_controller_port_device", _);
            let retro_get_memory_data: Option<extern "C" fn(c_uint) -> *mut c_void> = {
                let cs = CString::new("retro_get_memory_data").unwrap();
                let p = GetProcAddress(hmod, cs.as_ptr());
                if p.is_null() { None } else { Some(std::mem::transmute(p)) }
            };
            let retro_get_memory_size: Option<extern "C" fn(c_uint) -> usize> = {
                let cs = CString::new("retro_get_memory_size").unwrap();
                let p = GetProcAddress(hmod, cs.as_ptr());
                if p.is_null() { None } else { Some(std::mem::transmute(p)) }
            };

            // Hidden offscreen OpenGL 3.3 Core window (falls back gracefully to Software if unavailable)
            let class_w = to_wide("STATIC");
            let title_w = to_wide("mrtcade_swanstation_gl");
            let hwnd = CreateWindowExW(0, class_w.as_ptr(), title_w.as_ptr(), 0x80000000, 0, 0, 1024, 768, ptr::null_mut(), ptr::null_mut(), ptr::null_mut(), ptr::null_mut());
            let mut hdc: *mut c_void = ptr::null_mut();
            let mut hglrc: *mut c_void = ptr::null_mut();
            let mut hw_ready = false;

            if !hwnd.is_null() {
                hdc = GetDC(hwnd);
                let mut pfd: PixelFormatDescriptor = std::mem::zeroed();
                pfd.n_size = std::mem::size_of::<PixelFormatDescriptor>() as u16;
                pfd.n_version = 1;
                pfd.dw_flags = 0x00000024;
                pfd.c_color_bits = 32;
                pfd.c_depth_bits = 24;
                pfd.c_stencil_bits = 8;
                let pf = ChoosePixelFormat(hdc, &pfd);
                if pf != 0 && SetPixelFormat(hdc, pf, &pfd) != 0 {
                    let boot_rc = wglCreateContext(hdc);
                    if !boot_rc.is_null() && wglMakeCurrent(hdc, boot_rc) != 0 {
                        hglrc = boot_rc;
                        let create_arb = wglGetProcAddress(CString::new("wglCreateContextAttribsARB").unwrap().as_ptr());
                        let addr = create_arb as usize;
                        if addr > 3 && addr != usize::MAX {
                            let fn_arb: WglCreateContextAttribsArbFn = std::mem::transmute(create_arb);
                            let attribs: [i32; 7] = [0x2091, 3, 0x2092, 3, 0x9126, 1, 0];
                            let core_rc = fn_arb(hdc, ptr::null_mut(), attribs.as_ptr());
                            if !core_rc.is_null() && wglMakeCurrent(hdc, core_rc) != 0 {
                                wglDeleteContext(boot_rc);
                                hglrc = core_rc;
                            }
                        }
                        hw_ready = true;
                    }
                }
            }

            let sys_dir_p = swanstation_sys_dir();
            let save_dir_p = swanstation_saves_dir();
            let _ = find_ps1_bios_name();
            let upscale = c.upscale.load(Ordering::Relaxed).clamp(1, 4);

            let gl_procs = if hw_ready { load_fbo_procs() } else { None };
            let effective_hw = hw_ready && gl_procs.is_some();

            let mut ctx = Box::new(ActiveCtx {
                sys_dir: CString::new(sys_dir_p.to_string_lossy().as_ref()).unwrap(),
                save_dir: CString::new(save_dir_p.to_string_lossy().as_ref()).unwrap(),
                pixel_format: RETRO_PIXEL_FORMAT_XRGB8888,
                vars: HashMap::new(),
                hw_reset: None,
                hw_destroy: None,
                hw_bottom_left: true,
                hw_ready: effective_hw,
                fbo_id: 0,
                tex_id: 0,
                rb_id: 0,
                fbo_w: 0,
                fbo_h: 0,
                pad_device_id: RETRO_DEVICE_PS1_ANALOG,
                disk_cb: RetroDiskControlCallback::default(),
                gl_procs,
                raw_scratch: Vec::new(),
                frame_out: Vec::new(),
                audio: None,
                target_sample_rate: 44100,
                fps: 59.94,
                upscale,
            });
            if effective_hw {
                ensure_fbo(&mut ctx, 640 * (upscale as i32), 480 * (upscale as i32));
            }
            ACTIVE_CTX = ctx.as_mut();

            retro_set_env(env_cb);
            retro_set_video(video_cb);
            retro_set_audio_s(audio_sample_cb);
            retro_set_audio_b(audio_batch_cb);
            retro_set_input_poll(input_poll_cb);
            retro_set_input_state(input_state_cb);
            retro_init();

            let rom_c = match CString::new(rom_path.as_str()) {
                Ok(v) => v,
                Err(_) => {
                    retro_deinit();
                    ACTIVE_CTX = ptr::null_mut();
                    if !hglrc.is_null() { wglMakeCurrent(ptr::null_mut(), ptr::null_mut()); wglDeleteContext(hglrc); }
                    if !hwnd.is_null() { if !hdc.is_null() { ReleaseDC(hwnd, hdc); } DestroyWindow(hwnd); }
                    FreeLibrary(hmod);
                    set_err("Invalid PS1 ROM path.".into());
                    return;
                }
            };
            let game = RetroGameInfo { path: rom_c.as_ptr(), data: ptr::null(), size: 0, meta: ptr::null() };
            if !retro_load_game(&game) {
                retro_deinit();
                ACTIVE_CTX = ptr::null_mut();
                if !hglrc.is_null() { wglMakeCurrent(ptr::null_mut(), ptr::null_mut()); wglDeleteContext(hglrc); }
                if !hwnd.is_null() { if !hdc.is_null() { ReleaseDC(hwnd, hdc); } DestroyWindow(hwnd); }
                FreeLibrary(hmod);
                set_err("SwanStation failed to load the PS1 disc image.".into());
                return;
            }

            let mut av: RetroSystemAvInfo = std::mem::zeroed();
            retro_get_system_av_info(&mut av);
            if av.timing.fps > 10.0 && av.timing.fps < 120.0 { ctx.fps = av.timing.fps; }
            if av.timing.sample_rate > 10000.0 { ctx.target_sample_rate = av.timing.sample_rate.round() as u32; }
            if effective_hw {
                ensure_fbo(&mut ctx, (av.geometry.max_width as i32).max(1280), (av.geometry.max_height as i32).max(960));
            }
            ctx.audio = WaveOutRing::new(ctx.target_sample_rate);
            if let Some(reset_fn) = ctx.hw_reset { reset_fn(); }
            retro_set_controller_port_device(0, ctx.pad_device_id);
            retro_set_controller_port_device(1, ctx.pad_device_id);

            if let Some(get_num) = ctx.disk_cb.get_num_images {
                c.disc_count.store(get_num().max(1), Ordering::Relaxed);
            }
            if let Some(get_idx) = ctx.disk_cb.get_image_index {
                c.disc_index.store(get_idx(), Ordering::Relaxed);
            }
            c.running.store(true, Ordering::SeqCst);

            timeBeginPeriod(1);
            let frame_dur = std::time::Duration::from_secs_f64(1.0 / ctx.fps.max(30.0));
            let mut next_tick = std::time::Instant::now();
            let mut fps_win_start = std::time::Instant::now();
            let mut emu_frames: u32 = 0;

            while !c.stop_flag.load(Ordering::Relaxed) {
                if c.paused.load(Ordering::Relaxed) {
                    c.emu_fps_x10.store(0, Ordering::Relaxed);
                    fps_win_start = std::time::Instant::now();
                    emu_frames = 0;
                    std::thread::sleep(std::time::Duration::from_millis(16));
                    next_tick = std::time::Instant::now();
                    continue;
                }
                if c.reset_flag.swap(false, Ordering::Relaxed) {
                    retro_reset();
                }

                // Savestates
                if let Ok(mut slot) = c.save_req.lock() {
                    if let Some(tx) = slot.take() {
                        let sz = retro_serialize_size();
                        if sz > 0 && sz <= 64 * 1024 * 1024 {
                            let mut buf = vec![0u8; sz];
                            if retro_serialize(buf.as_mut_ptr() as *mut c_void, sz) {
                                let _ = tx.send(Ok(buf));
                            } else {
                                let _ = tx.send(Err("retro_serialize failed".into()));
                            }
                        } else {
                            let _ = tx.send(Err("Invalid savestate size".into()));
                        }
                    }
                }
                if let Ok(mut slot) = c.load_req.lock() {
                    if let Some((data, tx)) = slot.take() {
                        let ok = retro_unserialize(data.as_ptr() as *const c_void, data.len());
                        let _ = tx.send(if ok { Ok(()) } else { Err("retro_unserialize failed".into()) });
                    }
                }

                // Direct 2 MB PS1 SYSTEM_RAM read
                if let Ok(mut slot) = c.ram_read_req.lock() {
                    if let Some((off, len, tx)) = slot.take() {
                        let mut out = Vec::new();
                        if let (Some(gmd), Some(gms)) = (retro_get_memory_data, retro_get_memory_size) {
                            let p = gmd(RETRO_MEMORY_SYSTEM_RAM) as *const u8;
                            let sz = gms(RETRO_MEMORY_SYSTEM_RAM);
                            if !p.is_null() && off < sz {
                                let take = len.min(sz - off);
                                out = std::slice::from_raw_parts(p.add(off), take).to_vec();
                            }
                        }
                        let _ = tx.send(out);
                    }
                }

                // Direct PS1 SYSTEM_RAM write (solo cheats)
                if let Ok(mut slot) = c.ram_write_req.lock() {
                    if let Some((off, bytes, tx)) = slot.take() {
                        let mut ok = false;
                        if let (Some(gmd), Some(gms)) = (retro_get_memory_data, retro_get_memory_size) {
                            let p = gmd(RETRO_MEMORY_SYSTEM_RAM) as *mut u8;
                            let sz = gms(RETRO_MEMORY_SYSTEM_RAM);
                            if !p.is_null() && off + bytes.len() <= sz {
                                ptr::copy_nonoverlapping(bytes.as_ptr(), p.add(off), bytes.len());
                                ok = true;
                            }
                        }
                        let _ = tx.send(ok);
                    }
                }

                // Hot Disc Swapping (Eject -> set/replace image -> Insert)
                if let Ok(mut slot) = c.disc_swap_req.lock() {
                    if let Some((target_idx, path_opt, tx)) = slot.take() {
                        let cb = ctx.disk_cb;
                        if let (Some(set_eject), Some(set_idx)) = (cb.set_eject_state, cb.set_image_index) {
                            let _ = set_eject(true);
                            let mut ok = false;
                            if let Some(ref pstr) = path_opt {
                                if let (Some(replace_fn), Ok(cs)) = (cb.replace_image_index, CString::new(pstr.as_str())) {
                                    let count = cb.get_num_images.map(|f| f()).unwrap_or(1);
                                    let mut idx = target_idx;
                                    if idx >= count {
                                        if let Some(add_fn) = cb.add_image_index {
                                            if add_fn() {
                                                idx = cb.get_num_images.map(|f| f()).unwrap_or(count + 1).saturating_sub(1);
                                            }
                                        }
                                    }
                                    let info = RetroGameInfo { path: cs.as_ptr(), data: ptr::null(), size: 0, meta: ptr::null() };
                                    ok = replace_fn(idx, &info) && set_idx(idx);
                                    if ok { c.disc_index.store(idx, Ordering::Relaxed); }
                                }
                            } else {
                                ok = set_idx(target_idx);
                                if ok { c.disc_index.store(target_idx, Ordering::Relaxed); }
                            }
                            let _ = set_eject(false);
                            if let Some(get_num) = cb.get_num_images {
                                c.disc_count.store(get_num().max(1), Ordering::Relaxed);
                            }
                            let _ = tx.send(if ok { Ok(c.disc_index.load(Ordering::Relaxed)) } else { Err("Disc swap failed".into()) });
                        } else {
                            let _ = tx.send(Err("Core disk control interface unavailable".into()));
                        }
                    }
                }

                retro_run();
                emu_frames = emu_frames.wrapping_add(1);
                let elapsed = fps_win_start.elapsed().as_secs_f64();
                if elapsed >= 0.5 {
                    c.emu_fps_x10.store(((emu_frames as f64 / elapsed) * 10.0).round().clamp(0.0, 1200.0) as u32, Ordering::Relaxed);
                    emu_frames = 0;
                    fps_win_start = std::time::Instant::now();
                }

                next_tick += frame_dur;
                let now = std::time::Instant::now();
                if next_tick > now {
                    let rem = next_tick - now;
                    if rem > std::time::Duration::from_millis(2) {
                        std::thread::sleep(rem - std::time::Duration::from_micros(1500));
                    }
                    while std::time::Instant::now() < next_tick {
                        std::hint::spin_loop();
                    }
                } else if now - next_tick > std::time::Duration::from_millis(45) {
                    next_tick = now;
                }
            }

            timeEndPeriod(1);
            if let Some(d_fn) = ctx.hw_destroy { d_fn(); }
            if let Some(audio) = ctx.audio.take() { audio.close(); }
            if ctx.fbo_id != 0 {
                if let Some(gl) = ctx.gl_procs.as_ref() {
                    (gl.del_fb)(1, &ctx.fbo_id);
                    (gl.del_tex)(1, &ctx.tex_id);
                    (gl.del_rb)(1, &ctx.rb_id);
                }
            }
            retro_unload_game();
            retro_deinit();
            ACTIVE_CTX = ptr::null_mut();
            if !hglrc.is_null() { wglMakeCurrent(ptr::null_mut(), ptr::null_mut()); wglDeleteContext(hglrc); }
            if !hwnd.is_null() { if !hdc.is_null() { ReleaseDC(hwnd, hdc); } DestroyWindow(hwnd); }
            FreeLibrary(hmod);
            c.running.store(false, Ordering::SeqCst);
        }
    }
}

// =========================================================================
// Tauri Commands Exposed to Frontend
// =========================================================================

#[tauri::command]
pub fn swanstation_status() -> serde_json::Value {
    let dll = swanstation_dll_path();
    let bios_name = find_ps1_bios_name().unwrap_or_default();
    let c = ctrl();
    serde_json::json!({
        "ok": true,
        "installed": dll.is_file(),
        "dllPath": dll.to_string_lossy().to_string(),
        "biosReady": !bios_name.is_empty(),
        "biosName": bios_name,
        "running": c.running.load(Ordering::Relaxed),
        "emuFps": (c.emu_fps_x10.load(Ordering::Relaxed) as f64) / 10.0,
        "discIndex": c.disc_index.load(Ordering::Relaxed),
        "discCount": c.disc_count.load(Ordering::Relaxed),
        "error": c.error.lock().map(|e| e.clone()).unwrap_or_default(),
    })
}

#[tauri::command]
pub fn swanstation_install() -> serde_json::Value {
    #[cfg(windows)]
    {
        let dir = swanstation_dir();
        let safe_dst = dir.to_string_lossy().replace('\'', "''");
        let ps = format!(
            "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $dst='{safe_dst}'; New-Item -ItemType Directory -Force -Path $dst | Out-Null; $zip=Join-Path $env:TEMP 'mrtcade-swanstation.zip'; if (Get-Command curl.exe -ErrorAction SilentlyContinue) {{ & curl.exe -fsSL -L '{SWANSTATION_DLL_URL}' -o $zip }} else {{ Invoke-WebRequest -Uri '{SWANSTATION_DLL_URL}' -OutFile $zip -UseBasicParsing }}; Expand-Archive -Path $zip -DestinationPath $dst -Force; Remove-Item $zip -Force -ErrorAction SilentlyContinue"
        );
        let res = std::process::Command::new("powershell.exe")
            .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &ps])
            .creation_flags(CREATE_NO_WINDOW)
            .output();
        let dll = swanstation_dll_path();
        if dll.is_file() {
            return serde_json::json!({ "ok": true, "installed": true, "dllPath": dll.to_string_lossy().to_string() });
        }
        let err = res
            .ok()
            .map(|o| String::from_utf8_lossy(&o.stderr).trim().to_string())
            .unwrap_or_else(|| "Failed to download swanstation_libretro.dll".into());
        return serde_json::json!({ "ok": false, "installed": false, "error": err });
    }
    #[cfg(not(windows))]
    {
        serde_json::json!({ "ok": false, "installed": false, "error": "Windows x64 required for native SwanStation DLL host." })
    }
}

#[tauri::command]
pub fn swanstation_start(rom_path: String, upscale: Option<u32>) -> serde_json::Value {
    #[cfg(windows)]
    {
        swanstation_stop();
        let dll = swanstation_dll_path();
        if !dll.is_file() {
            return serde_json::json!({ "ok": false, "error": "SwanStation core not installed yet." });
        }
        let rp = PathBuf::from(&rom_path);
        if !rp.is_file() {
            return serde_json::json!({ "ok": false, "error": format!("PS1 ROM not found: {rom_path}") });
        }
        let c = ctrl();
        c.stop_flag.store(false, Ordering::SeqCst);
        c.paused.store(false, Ordering::SeqCst);
        c.reset_flag.store(false, Ordering::SeqCst);
        c.upscale.store(upscale.unwrap_or(2).clamp(1, 4), Ordering::Relaxed);
        if let Ok(mut e) = c.error.lock() { e.clear(); }
        if let Ok(mut fb) = c.frame.lock() { *fb = FrameBuffer::default(); }
        let owned = rom_path.clone();
        let jh = std::thread::Builder::new()
            .name("mrtcade-swanstation".into())
            .stack_size(12 * 1024 * 1024)
            .spawn(move || win_swan::run_thread(dll, owned))
            .ok();
        if let Ok(mut h) = c.handle.lock() { *h = jh; }
        for _ in 0..24 {
            std::thread::sleep(std::time::Duration::from_millis(40));
            if c.running.load(Ordering::Relaxed) {
                return serde_json::json!({ "ok": true, "mode": "native-swanstation" });
            }
            let err = c.error.lock().map(|e| e.clone()).unwrap_or_default();
            if !err.is_empty() {
                return serde_json::json!({ "ok": false, "error": err });
            }
        }
        return serde_json::json!({ "ok": true, "mode": "native-swanstation", "warming": true });
    }
    #[cfg(not(windows))]
    {
        let _ = (rom_path, upscale);
        serde_json::json!({ "ok": false, "error": "Windows x64 required for native SwanStation." })
    }
}

#[tauri::command]
pub fn swanstation_stop() -> serde_json::Value {
    let c = ctrl();
    c.stop_flag.store(true, Ordering::SeqCst);
    let jh = c.handle.lock().ok().and_then(|mut h| h.take());
    if let Some(handle) = jh {
        let _ = handle.join();
    }
    c.running.store(false, Ordering::SeqCst);
    serde_json::json!({ "ok": true })
}

#[tauri::command]
pub fn swanstation_poll_frame(last_seq: u32) -> tauri::ipc::Response {
    let c = ctrl();
    if c.frame_seq.load(Ordering::Relaxed) == last_seq {
        return tauri::ipc::Response::new(Vec::<u8>::new());
    }
    if let Ok(fb) = c.frame.lock() {
        if fb.seq == last_seq || fb.rgba.is_empty() {
            return tauri::ipc::Response::new(Vec::<u8>::new());
        }
        let emu_fps_x10 = c.emu_fps_x10.load(Ordering::Relaxed);
        let mut pkt = Vec::with_capacity(16 + fb.rgba.len());
        pkt.extend_from_slice(&fb.seq.to_le_bytes());
        pkt.extend_from_slice(&fb.width.to_le_bytes());
        pkt.extend_from_slice(&fb.height.to_le_bytes());
        pkt.extend_from_slice(&emu_fps_x10.to_le_bytes());
        pkt.extend_from_slice(&fb.rgba);
        return tauri::ipc::Response::new(pkt);
    }
    tauri::ipc::Response::new(Vec::<u8>::new())
}

#[tauri::command]
pub fn swanstation_set_input(
    p1_mask: u32,
    p2_mask: u32,
    p1_lx: Option<i32>,
    p1_ly: Option<i32>,
    p1_rx: Option<i32>,
    p1_ry: Option<i32>,
) -> serde_json::Value {
    let c = ctrl();
    c.ports[0].mask.store(p1_mask, Ordering::Relaxed);
    c.ports[1].mask.store(p2_mask, Ordering::Relaxed);
    if let Some(v) = p1_lx { c.ports[0].lx.store(v, Ordering::Relaxed); }
    if let Some(v) = p1_ly { c.ports[0].ly.store(v, Ordering::Relaxed); }
    if let Some(v) = p1_rx { c.ports[0].rx.store(v, Ordering::Relaxed); }
    if let Some(v) = p1_ry { c.ports[0].ry.store(v, Ordering::Relaxed); }
    serde_json::json!({ "ok": true })
}

#[tauri::command]
pub fn swanstation_read_ram(offset: usize, len: usize) -> tauri::ipc::Response {
    let c = ctrl();
    if !c.running.load(Ordering::Relaxed) || len == 0 || len > 0x200000 {
        return tauri::ipc::Response::new(Vec::<u8>::new());
    }
    let (tx, rx) = std::sync::mpsc::channel();
    if let Ok(mut slot) = c.ram_read_req.lock() {
        *slot = Some((offset, len, tx));
    }
    match rx.recv_timeout(std::time::Duration::from_millis(160)) {
        Ok(bytes) => tauri::ipc::Response::new(bytes),
        Err(_) => tauri::ipc::Response::new(Vec::<u8>::new()),
    }
}

#[tauri::command]
pub fn swanstation_write_ram(offset: usize, bytes: Vec<u8>) -> serde_json::Value {
    let c = ctrl();
    if !c.running.load(Ordering::Relaxed) || bytes.is_empty() || bytes.len() > 4096 {
        return serde_json::json!({ "ok": false });
    }
    let (tx, rx) = std::sync::mpsc::channel();
    if let Ok(mut slot) = c.ram_write_req.lock() {
        *slot = Some((offset, bytes, tx));
    }
    let ok = rx.recv_timeout(std::time::Duration::from_millis(120)).unwrap_or(false);
    serde_json::json!({ "ok": ok })
}

#[tauri::command]
pub fn swanstation_save_state() -> serde_json::Value {
    let c = ctrl();
    if !c.running.load(Ordering::Relaxed) {
        return serde_json::json!({ "ok": false, "error": "SwanStation is not running." });
    }
    let (tx, rx) = std::sync::mpsc::channel();
    if let Ok(mut s) = c.save_req.lock() { *s = Some(tx); }
    match rx.recv_timeout(std::time::Duration::from_secs(5)) {
        Ok(Ok(bytes)) => {
            let b64 = crate::b64_encode_rs(&bytes);
            serde_json::json!({ "ok": true, "b64": b64, "size": bytes.len() })
        }
        Ok(Err(e)) => serde_json::json!({ "ok": false, "error": e }),
        Err(_) => serde_json::json!({ "ok": false, "error": "Savestate timed out." }),
    }
}

#[tauri::command]
pub fn swanstation_load_state(bytes: Vec<u8>) -> serde_json::Value {
    let c = ctrl();
    if !c.running.load(Ordering::Relaxed) {
        return serde_json::json!({ "ok": false, "error": "SwanStation is not running." });
    }
    let (tx, rx) = std::sync::mpsc::channel();
    if let Ok(mut l) = c.load_req.lock() { *l = Some((bytes, tx)); }
    match rx.recv_timeout(std::time::Duration::from_secs(5)) {
        Ok(Ok(())) => serde_json::json!({ "ok": true }),
        Ok(Err(e)) => serde_json::json!({ "ok": false, "error": e }),
        Err(_) => serde_json::json!({ "ok": false, "error": "Loadstate timed out." }),
    }
}

#[tauri::command]
pub fn swanstation_swap_disc(index: u32, path: Option<String>) -> serde_json::Value {
    let c = ctrl();
    if !c.running.load(Ordering::Relaxed) {
        return serde_json::json!({ "ok": false, "error": "SwanStation is not running." });
    }
    let (tx, rx) = std::sync::mpsc::channel();
    if let Ok(mut s) = c.disc_swap_req.lock() { *s = Some((index, path, tx)); }
    match rx.recv_timeout(std::time::Duration::from_secs(5)) {
        Ok(Ok(new_idx)) => serde_json::json!({ "ok": true, "discIndex": new_idx }),
        Ok(Err(e)) => serde_json::json!({ "ok": false, "error": e }),
        Err(_) => serde_json::json!({ "ok": false, "error": "Disc swap timed out." }),
    }
}

#[tauri::command]
pub fn swanstation_set_volume(volume_pct: u32, muted: bool) -> serde_json::Value {
    let c = ctrl();
    c.volume_pct.store(volume_pct.min(100), Ordering::Relaxed);
    c.muted.store(muted, Ordering::Relaxed);
    serde_json::json!({ "ok": true })
}

#[tauri::command]
pub fn swanstation_set_paused(paused: bool) -> serde_json::Value {
    ctrl().paused.store(paused, Ordering::SeqCst);
    serde_json::json!({ "ok": true, "paused": paused })
}

#[tauri::command]
pub fn swanstation_reset() -> serde_json::Value {
    ctrl().reset_flag.store(true, Ordering::SeqCst);
    serde_json::json!({ "ok": true })
}

#[tauri::command]
pub fn swanstation_import_bios(path: String) -> serde_json::Value {
    let src = PathBuf::from(&path);
    if !src.is_file() {
        return serde_json::json!({ "ok": false, "error": "Selected BIOS file not found." });
    }
    let Some(name) = src.file_name() else {
        return serde_json::json!({ "ok": false, "error": "Invalid BIOS filename." });
    };
    let dst = swanstation_sys_dir().join(name);
    match fs::copy(&src, &dst) {
        Ok(_) => serde_json::json!({ "ok": true, "name": name.to_string_lossy().to_string() }),
        Err(e) => serde_json::json!({ "ok": false, "error": format!("{e}") }),
    }
}

#[tauri::command]
pub fn swanstation_list_memcards() -> serde_json::Value {
    let mut items = Vec::new();
    let dirs: [(&str, PathBuf); 3] = [
        ("ps1", swanstation_saves_dir()),
        ("ps2", cores_root().join("lrps2").join("saves")),
        ("ps2", cores_root().join("pcsx2").join("memcards")),
    ];
    for (con, dir) in dirs.iter() {
        if !dir.is_dir() { continue; }
        let Ok(rd) = fs::read_dir(dir) else { continue; };
        for e in rd.flatten() {
            let p = e.path();
            if !p.is_file() { continue; }
            let ext = p.extension().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
            if !matches!(ext.as_str(), "mcd" | "mcr" | "srm" | "ps2" | "sav") { continue; }
            let Ok(meta) = p.metadata() else { continue; };
            let modified_ms = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            items.push(serde_json::json!({
                "consoleType": con,
                "name": p.file_name().and_then(|s| s.to_str()).unwrap_or(""),
                "path": p.to_string_lossy().to_string(),
                "size": meta.len(),
                "modifiedMs": modified_ms,
            }));
        }
    }
    serde_json::json!({ "ok": true, "items": items })
}

#[tauri::command]
pub fn swanstation_read_memcard(path: String) -> tauri::ipc::Response {
    let root = cores_root();
    let Ok(canon_root) = fs::canonicalize(&root) else {
        return tauri::ipc::Response::new(Vec::<u8>::new());
    };
    let Ok(canon_p) = fs::canonicalize(PathBuf::from(&path)) else {
        return tauri::ipc::Response::new(Vec::<u8>::new());
    };
    if !canon_p.starts_with(&canon_root) || !canon_p.is_file() {
        return tauri::ipc::Response::new(Vec::<u8>::new());
    }
    match fs::read(&canon_p) {
        Ok(b) if b.len() <= 32 * 1024 * 1024 => tauri::ipc::Response::new(b),
        _ => tauri::ipc::Response::new(Vec::<u8>::new()),
    }
}

#[tauri::command]
pub fn swanstation_write_memcard(console_type: String, file_name: String, bytes: Vec<u8>) -> serde_json::Value {
    let clean: String = file_name
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | ' '))
        .collect();
    let safe_name = clean.trim().trim_matches('.');
    if safe_name.is_empty() || safe_name.contains("..") || bytes.is_empty() || bytes.len() > 32 * 1024 * 1024 {
        return serde_json::json!({ "ok": false, "error": "Invalid memory card filename or size." });
    }
    let dir = if console_type.eq_ignore_ascii_case("ps2") {
        let d = cores_root().join("lrps2").join("saves");
        let _ = fs::create_dir_all(&d);
        d
    } else {
        swanstation_saves_dir()
    };
    let dst = dir.join(safe_name);
    match fs::write(&dst, &bytes) {
        Ok(_) => serde_json::json!({ "ok": true, "path": dst.to_string_lossy().to_string() }),
        Err(e) => serde_json::json!({ "ok": false, "error": format!("{e}") }),
    }
}
