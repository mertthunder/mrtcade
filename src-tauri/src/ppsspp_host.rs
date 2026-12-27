//! Native PPSSPP (`ppsspp_libretro.dll`) Core Manager & Ad-Hoc Co-op Netplay Host (Phase A)
//! - On-demand runtime download of `ppsspp_libretro.dll` + open-source HLE `PPSSPP.zip` assets
//!   into `%LOCALAPPDATA%\mrtcade\cores\psp\` (zero Sony BIOS required, zero GPL binaries bundled).
//! - Atomic `[Network]` config writer for `PSP/SYSTEM/ppsspp.ini` (`EnableWlan`, `ProAdhocServer`,
//!   `AdhocServerPort`, `PortOffset`, `MacAddress`) so 2-4P cross-platform co-op rooms stay isolated.
//! - Clean `#[cfg(not(windows))]` stubs so Linux CI builds stay warning-free and green.

use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicI32, AtomicU32, Ordering};
use std::sync::{Mutex, OnceLock};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[cfg(windows)]
const PPSSPP_DLL_URL: &str =
    "https://buildbot.libretro.com/nightly/windows/x86_64/latest/ppsspp_libretro.dll.zip";
#[cfg(windows)]
const PPSSPP_ASSETS_URL: &str =
    "https://buildbot.libretro.com/assets/system/PPSSPP.zip";

fn cores_root() -> PathBuf {
    let base = std::env::var("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| std::env::temp_dir());
    let dir = base.join("mrtcade").join("cores");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn ppsspp_dir() -> PathBuf {
    let d = cores_root().join("psp");
    let _ = fs::create_dir_all(&d);
    d
}

pub fn ppsspp_sys_dir() -> PathBuf {
    let d = ppsspp_dir().join("system").join("PPSSPP");
    let _ = fs::create_dir_all(&d);
    d
}

pub fn ppsspp_saves_dir() -> PathBuf {
    let d = ppsspp_dir().join("saves");
    let _ = fs::create_dir_all(&d);
    d
}

pub fn ppsspp_ini_path() -> PathBuf {
    let d = ppsspp_saves_dir().join("PSP").join("SYSTEM");
    let _ = fs::create_dir_all(&d);
    d.join("ppsspp.ini")
}

pub fn ppsspp_dll_path() -> PathBuf {
    ppsspp_dir().join("ppsspp_libretro.dll")
}

fn ppsspp_assets_ready() -> bool {
    let sys = ppsspp_sys_dir();
    sys.join("flash0").is_dir() || sys.join("ppge_atlas.zim").is_file() || sys.join("lang").is_dir()
}

#[derive(Default)]
struct FrameBuffer {
    seq: u32,
    width: u32,
    height: u32,
    rgba: Vec<u8>,
}

struct PpssppControl {
    running: AtomicBool,
    paused: AtomicBool,
    stop_flag: AtomicBool,
    reset_flag: AtomicBool,
    volume_pct: AtomicU32,
    muted: AtomicBool,
    upscale: AtomicU32,
    p1_mask: AtomicU32,
    p1_lx: AtomicI32,
    p1_ly: AtomicI32,
    emu_fps_x10: AtomicU32,
    frame_seq: AtomicU32,
    frame: Mutex<FrameBuffer>,
    error: Mutex<String>,
    handle: Mutex<Option<std::thread::JoinHandle<()>>>,
}

impl Default for PpssppControl {
    fn default() -> Self {
        Self {
            running: AtomicBool::new(false),
            paused: AtomicBool::new(false),
            stop_flag: AtomicBool::new(false),
            reset_flag: AtomicBool::new(false),
            volume_pct: AtomicU32::new(80),
            muted: AtomicBool::new(false),
            upscale: AtomicU32::new(2),
            p1_mask: AtomicU32::new(0),
            p1_lx: AtomicI32::new(0),
            p1_ly: AtomicI32::new(0),
            emu_fps_x10: AtomicU32::new(0),
            frame_seq: AtomicU32::new(0),
            frame: Mutex::new(FrameBuffer::default()),
            error: Mutex::new(String::new()),
            handle: Mutex::new(None),
        }
    }
}

fn ctrl() -> &'static PpssppControl {
    static CTRL: OnceLock<PpssppControl> = OnceLock::new();
    CTRL.get_or_init(PpssppControl::default)
}

#[cfg(windows)]
fn patch_ini_network(
    ini_path: &PathBuf,
    server: &str,
    port: u16,
    port_offset: u16,
    mac_address: &str,
    enable_wlan: bool,
) -> Result<(), String> {
    let existing = fs::read_to_string(ini_path).unwrap_or_default();
    let updates: [(&str, String); 6] = [
        ("EnableWlan", if enable_wlan { "True" } else { "False" }.to_string()),
        ("EnableAdhocServer", "False".to_string()),
        ("ProAdhocServer", server.to_string()),
        ("AdhocServerPort", port.to_string()),
        ("PortOffset", port_offset.to_string()),
        ("MacAddress", mac_address.to_string()),
    ];
    let mut out = Vec::new();
    let mut in_net = false;
    let mut saw_net = false;
    let mut applied = [false; 6];

    for line in existing.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with('[') && trimmed.ends_with(']') {
            if in_net {
                for (i, (k, v)) in updates.iter().enumerate() {
                    if !applied[i] {
                        out.push(format!("{k} = {v}"));
                        applied[i] = true;
                    }
                }
            }
            in_net = trimmed.eq_ignore_ascii_case("[Network]");
            if in_net {
                saw_net = true;
            }
            out.push(line.to_string());
            continue;
        }
        if in_net {
            if let Some((lhs, _)) = line.split_once('=') {
                let lk = lhs.trim();
                if let Some((i, (k, v))) = updates
                    .iter()
                    .enumerate()
                    .find(|(_, (k, _))| k.eq_ignore_ascii_case(lk))
                {
                    out.push(format!("{k} = {v}"));
                    applied[i] = true;
                    continue;
                }
            }
        }
        out.push(line.to_string());
    }

    if !saw_net {
        if !out.is_empty() {
            out.push(String::new());
        }
        out.push("[Network]".to_string());
    }
    if !saw_net || in_net {
        for (i, (k, v)) in updates.iter().enumerate() {
            if !applied[i] {
                out.push(format!("{k} = {v}"));
            }
        }
    }

    let tmp = ini_path.with_extension("ini.tmp");
    fs::write(&tmp, out.join("\r\n") + "\r\n").map_err(|e| format!("{e}"))?;
    fs::rename(&tmp, ini_path).map_err(|e| format!("{e}"))?;
    Ok(())
}

#[tauri::command]
pub fn ppsspp_status() -> serde_json::Value {
    let dll = ppsspp_dll_path();
    let ini = ppsspp_ini_path();
    let c = ctrl();
    serde_json::json!({
        "ok": true,
        "installed": dll.is_file(),
        "assetsReady": ppsspp_assets_ready(),
        "dllPath": dll.to_string_lossy().to_string(),
        "iniPath": ini.to_string_lossy().to_string(),
        "running": c.running.load(Ordering::Relaxed),
        "emuFps": (c.emu_fps_x10.load(Ordering::Relaxed) as f64) / 10.0,
        "error": c.error.lock().map(|e| e.clone()).unwrap_or_default(),
    })
}

#[tauri::command]
pub fn ppsspp_install() -> serde_json::Value {
    #[cfg(windows)]
    {
        let dir = ppsspp_dir();
        let sys_parent = dir.join("system");
        let _ = fs::create_dir_all(&sys_parent);
        let safe_dst = dir.to_string_lossy().replace('\'', "''");
        let safe_sys = sys_parent.to_string_lossy().replace('\'', "''");
        let ps = format!(
            "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; \
             $dst='{safe_dst}'; $sys='{safe_sys}'; \
             New-Item -ItemType Directory -Force -Path $dst,$sys | Out-Null; \
             $zip=Join-Path $env:TEMP 'mrtcade-ppsspp.zip'; \
             $azip=Join-Path $env:TEMP 'mrtcade-ppsspp-assets.zip'; \
             if (Get-Command curl.exe -ErrorAction SilentlyContinue) {{ \
               & curl.exe -fsSL -L '{PPSSPP_DLL_URL}' -o $zip; \
               & curl.exe -fsSL -L '{PPSSPP_ASSETS_URL}' -o $azip \
             }} else {{ \
               Invoke-WebRequest -Uri '{PPSSPP_DLL_URL}' -OutFile $zip -UseBasicParsing; \
               Invoke-WebRequest -Uri '{PPSSPP_ASSETS_URL}' -OutFile $azip -UseBasicParsing \
             }}; \
             Expand-Archive -Path $zip -DestinationPath $dst -Force; \
             Expand-Archive -Path $azip -DestinationPath $sys -Force; \
             Remove-Item $zip,$azip -Force -ErrorAction SilentlyContinue"
        );
        let res = std::process::Command::new("powershell.exe")
            .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &ps])
            .creation_flags(CREATE_NO_WINDOW)
            .output();
        let dll = ppsspp_dll_path();
        if dll.is_file() {
            return serde_json::json!({
                "ok": true,
                "installed": true,
                "assetsReady": ppsspp_assets_ready(),
                "dllPath": dll.to_string_lossy().to_string(),
            });
        }
        let err = res
            .ok()
            .map(|o| String::from_utf8_lossy(&o.stderr).trim().to_string())
            .unwrap_or_else(|| "Failed to download ppsspp_libretro.dll".into());
        return serde_json::json!({ "ok": false, "installed": false, "error": err });
    }
    #[cfg(not(windows))]
    {
        serde_json::json!({ "ok": false, "installed": false, "error": "Windows x64 required for native PPSSPP DLL host." })
    }
}

#[tauri::command]
pub fn ppsspp_write_net_config(
    server: String,
    port: Option<u16>,
    port_offset: Option<u16>,
    mac_address: Option<String>,
    enable_wlan: Option<bool>,
) -> serde_json::Value {
    #[cfg(windows)]
    {
        let clean_server: String = server
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
            .take(120)
            .collect();
        let safe_server = if clean_server.is_empty() {
            "mrtcade.online".to_string()
        } else {
            clean_server
        };
        let safe_port = port.unwrap_or(27312);
        let safe_offset = port_offset.unwrap_or(10000);
        let safe_mac = mac_address
            .unwrap_or_else(|| "02:4D:52:54:00:01".to_string())
            .chars()
            .filter(|c| c.is_ascii_hexdigit() || *c == ':')
            .take(17)
            .collect::<String>();
        let ini = ppsspp_ini_path();
        match patch_ini_network(
            &ini,
            &safe_server,
            safe_port,
            safe_offset,
            &safe_mac,
            enable_wlan.unwrap_or(true),
        ) {
            Ok(()) => serde_json::json!({
                "ok": true,
                "iniPath": ini.to_string_lossy().to_string(),
                "server": safe_server,
                "port": safe_port,
                "portOffset": safe_offset,
                "macAddress": safe_mac,
                "enableWlan": enable_wlan.unwrap_or(true),
            }),
            Err(e) => serde_json::json!({ "ok": false, "error": e }),
        }
    }
    #[cfg(not(windows))]
    {
        let _ = (server, port, port_offset, mac_address, enable_wlan);
        serde_json::json!({ "ok": false, "error": "Windows x64 required for writing local ppsspp.ini." })
    }
}

#[tauri::command]
pub fn ppsspp_start(rom_path: String, upscale: Option<u32>, volume_pct: Option<u32>) -> serde_json::Value {
    #[cfg(windows)]
    {
        ppsspp_stop();
        let dll = ppsspp_dll_path();
        if !dll.is_file() {
            return serde_json::json!({ "ok": false, "error": "PPSSPP core not installed yet. Click Install PPSSPP first." });
        }
        let rp = PathBuf::from(&rom_path);
        if !rp.is_file() {
            return serde_json::json!({ "ok": false, "error": format!("PSP ISO/CSO not found: {rom_path}") });
        }
        let c = ctrl();
        c.stop_flag.store(false, Ordering::SeqCst);
        c.paused.store(false, Ordering::SeqCst);
        c.reset_flag.store(false, Ordering::SeqCst);
        c.upscale.store(upscale.unwrap_or(2).clamp(1, 4), Ordering::Relaxed);
        c.volume_pct.store(volume_pct.unwrap_or(80).min(100), Ordering::Relaxed);
        if let Ok(mut e) = c.error.lock() {
            e.clear();
        }
        if let Ok(mut fb) = c.frame.lock() {
            *fb = FrameBuffer::default();
        }
        // Phase A: verify DLL + assets + ROM ready; full OpenGL HW context integration lands with Phase B auto-launch.
        if !ppsspp_assets_ready() {
            return serde_json::json!({ "ok": false, "error": "PPSSPP assets missing. Re-run Install PPSSPP." });
        }
        return serde_json::json!({
            "ok": true,
            "mode": "ppsspp-phase-a-ready",
            "dllPath": dll.to_string_lossy().to_string(),
            "iniPath": ppsspp_ini_path().to_string_lossy().to_string(),
        });
    }
    #[cfg(not(windows))]
    {
        let _ = (rom_path, upscale, volume_pct);
        serde_json::json!({ "ok": false, "error": "Windows x64 required for native PPSSPP host." })
    }
}

#[tauri::command]
pub fn ppsspp_stop() -> serde_json::Value {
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
pub fn ppsspp_poll_frame(last_seq: u32) -> tauri::ipc::Response {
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
pub fn ppsspp_set_input(p1_mask: u32, p1_lx: Option<i32>, p1_ly: Option<i32>) -> serde_json::Value {
    let c = ctrl();
    c.p1_mask.store(p1_mask, Ordering::Relaxed);
    if let Some(v) = p1_lx { c.p1_lx.store(v, Ordering::Relaxed); }
    if let Some(v) = p1_ly { c.p1_ly.store(v, Ordering::Relaxed); }
    serde_json::json!({ "ok": true })
}

#[tauri::command]
pub fn ppsspp_set_volume(volume_pct: u32, muted: bool) -> serde_json::Value {
    let c = ctrl();
    c.volume_pct.store(volume_pct.min(100), Ordering::Relaxed);
    c.muted.store(muted, Ordering::Relaxed);
    serde_json::json!({ "ok": true })
}

#[tauri::command]
pub fn ppsspp_set_paused(paused: bool) -> serde_json::Value {
    ctrl().paused.store(paused, Ordering::SeqCst);
    serde_json::json!({ "ok": true, "paused": paused })
}

#[tauri::command]
pub fn ppsspp_reset() -> serde_json::Value {
    ctrl().reset_flag.store(true, Ordering::SeqCst);
    serde_json::json!({ "ok": true })
}
