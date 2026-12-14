#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::collections::HashSet;
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{Manager, Window};

const DISCORD_APP_ID: &str = "1581706896971145269";
const CREATE_NO_WINDOW: u32 = 0x08000000;

struct DiscordRpcState {
    pipe: Mutex<Option<File>>,
    session_start: u64,
}

struct ActiveExternalProc {
    child: Option<Child>,
    game_id: String,
    title: String,
    system: String,
    start_epoch: u64,
    last_finished_id: String,
    last_finished_sec: u64,
    last_finished_at: u64,
}

struct StationRuntimeState {
    active: Mutex<ActiveExternalProc>,
}

fn unix_now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn discord_write_frame(f: &mut File, opcode: u32, payload: &str) -> std::io::Result<()> {
    let bytes = payload.as_bytes();
    let mut header = [0u8; 8];
    header[0..4].copy_from_slice(&opcode.to_le_bytes());
    header[4..8].copy_from_slice(&(bytes.len() as u32).to_le_bytes());
    f.write_all(&header)?;
    f.write_all(bytes)?;
    f.flush()
}

fn discord_read_frame(f: &mut File) -> std::io::Result<()> {
    let mut header = [0u8; 8];
    f.read_exact(&mut header)?;
    let len = u32::from_le_bytes([header[4], header[5], header[6], header[7]]) as usize;
    if len > 0 && len <= 131_072 {
        let mut buf = vec![0u8; len];
        f.read_exact(&mut buf)?;
    }
    Ok(())
}

fn discord_connect_pipe() -> Option<File> {
    for i in 0..10 {
        let pipe_path = format!(r"\\.\pipe\discord-ipc-{i}");
        if let Ok(mut f) = OpenOptions::new().read(true).write(true).open(&pipe_path) {
            let hs = serde_json::json!({
                "v": 1,
                "client_id": DISCORD_APP_ID
            })
            .to_string();
            if discord_write_frame(&mut f, 0, &hs).is_ok() && discord_read_frame(&mut f).is_ok() {
                return Some(f);
            }
        }
    }
    None
}

fn send_discord_activity(state: &DiscordRpcState, details: &str, status: &str, start_epoch: u64) {
    let Ok(mut guard) = state.pipe.lock() else {
        return;
    };
    if guard.is_none() {
        *guard = discord_connect_pipe();
    }
    let Some(pipe) = guard.as_mut() else {
        return;
    };

    let safe_details = if details.trim().len() >= 2 {
        details.trim()
    } else {
        "Browsing Library"
    };
    let safe_state = if status.trim().len() >= 2 {
        status.trim()
    } else {
        "mrtcade · Native Rust"
    };
    let ts = if start_epoch > 0 {
        start_epoch
    } else {
        state.session_start
    };
    let payload = serde_json::json!({
        "cmd": "SET_ACTIVITY",
        "args": {
            "pid": std::process::id(),
            "activity": {
                "details": safe_details,
                "state": safe_state,
                "timestamps": { "start": ts },
                "buttons": [
                    { "label": "Download mrtcade", "url": "https://mrtcade.online" }
                ]
            }
        },
        "nonce": format!("mrt-{}", unix_now_secs())
    })
    .to_string();

    if discord_write_frame(pipe, 1, &payload).is_err() || discord_read_frame(pipe).is_err() {
        *guard = None;
    }
}

fn prefs_file_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("config dir error: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("mkdir error: {e}"))?;
    Ok(dir.join("prefs.json"))
}

fn station_config_path() -> PathBuf {
    let base = std::env::var("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| std::env::temp_dir());
    let dir = base.join("mrtcade");
    let _ = fs::create_dir_all(&dir);
    dir.join("station.json")
}

fn media_cache_path() -> PathBuf {
    let base = std::env::var("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| std::env::temp_dir());
    let dir = base.join("mrtcade");
    let _ = fs::create_dir_all(&dir);
    dir.join("media-cache.json")
}

fn find_exe_in_tree(dir: &Path, names: &[&str], depth: usize) -> Option<String> {
    if depth > 3 || !dir.is_dir() {
        return None;
    }
    for name in names {
        let p = dir.join(name);
        if p.is_file() {
            return Some(p.to_string_lossy().to_string());
        }
    }
    if depth < 3 {
        if let Ok(rd) = fs::read_dir(dir) {
            for ent in rd.flatten() {
                let p = ent.path();
                if p.is_dir() {
                    if let Some(hit) = find_exe_in_tree(&p, names, depth + 1) {
                        return Some(hit);
                    }
                }
            }
        }
    }
    None
}

fn detect_emulators_value(extra_root: &str) -> serde_json::Value {
    let prog = std::env::var("ProgramFiles").unwrap_or_else(|_| r"C:\Program Files".to_string());
    let prog_x86 =
        std::env::var("ProgramFiles(x86)").unwrap_or_else(|_| r"C:\Program Files (x86)".to_string());
    let local = std::env::var("LOCALAPPDATA").unwrap_or_default();
    let roaming = std::env::var("APPDATA").unwrap_or_default();
    let profile = std::env::var("USERPROFILE").unwrap_or_default();

    let specs: &[(&str, &str, &str, &[&str], Vec<String>)] = &[
        (
            "ps2",
            "PCSX2",
            "-fullscreen -batch -- \"{rom}\"",
            &["pcsx2-qt.exe", "pcsx2.exe"],
            vec![
                format!(r"{prog}\PCSX2\pcsx2-qt.exe"),
                format!(r"{local}\PCSX2\pcsx2-qt.exe"),
                format!(r"{profile}\Downloads\PCSX2\pcsx2-qt.exe"),
                r"C:\Emulators\PCSX2\pcsx2-qt.exe".to_string(),
                r"D:\Emulators\PCSX2\pcsx2-qt.exe".to_string(),
                format!(r"{prog_x86}\PCSX2\pcsx2.exe"),
            ],
        ),
        (
            "ps3",
            "RPCS3",
            "--no-gui \"{rom}\"",
            &["rpcs3.exe"],
            vec![
                format!(r"{prog}\RPCS3\rpcs3.exe"),
                format!(r"{local}\RPCS3\rpcs3.exe"),
                r"C:\Emulators\RPCS3\rpcs3.exe".to_string(),
                r"D:\Emulators\RPCS3\rpcs3.exe".to_string(),
            ],
        ),
        (
            "ps1_ext",
            "DuckStation",
            "-fullscreen -batch -- \"{rom}\"",
            &["duckstation-qt-x64-ReleaseLTCG.exe", "duckstation.exe"],
            vec![
                format!(r"{prog}\DuckStation\duckstation-qt-x64-ReleaseLTCG.exe"),
                format!(r"{local}\DuckStation\duckstation-qt-x64-ReleaseLTCG.exe"),
                r"C:\Emulators\DuckStation\duckstation-qt-x64-ReleaseLTCG.exe".to_string(),
                r"D:\Emulators\DuckStation\duckstation-qt-x64-ReleaseLTCG.exe".to_string(),
            ],
        ),
        (
            "gc",
            "Dolphin",
            "-b -e \"{rom}\"",
            &["Dolphin.exe"],
            vec![
                format!(r"{prog}\Dolphin-x64\Dolphin.exe"),
                format!(r"{prog}\Dolphin\Dolphin.exe"),
                format!(r"{local}\Dolphin\Dolphin.exe"),
                r"C:\Emulators\Dolphin\Dolphin.exe".to_string(),
                r"D:\Emulators\Dolphin\Dolphin.exe".to_string(),
            ],
        ),
        (
            "wii",
            "Dolphin",
            "-b -e \"{rom}\"",
            &["Dolphin.exe"],
            vec![
                format!(r"{prog}\Dolphin-x64\Dolphin.exe"),
                format!(r"{prog}\Dolphin\Dolphin.exe"),
                format!(r"{local}\Dolphin\Dolphin.exe"),
                r"C:\Emulators\Dolphin\Dolphin.exe".to_string(),
                r"D:\Emulators\Dolphin\Dolphin.exe".to_string(),
            ],
        ),
        (
            "psp",
            "PPSSPP",
            "--fullscreen \"{rom}\"",
            &["PPSSPPWindows64.exe", "PPSSPPWindows.exe"],
            vec![
                format!(r"{prog}\PPSSPP\PPSSPPWindows64.exe"),
                format!(r"{local}\PPSSPP\PPSSPPWindows64.exe"),
                r"C:\Emulators\PPSSPP\PPSSPPWindows64.exe".to_string(),
                r"D:\Emulators\PPSSPP\PPSSPPWindows64.exe".to_string(),
            ],
        ),
        (
            "wiiu",
            "Cemu",
            "-f -g \"{rom}\"",
            &["Cemu.exe"],
            vec![
                format!(r"{prog}\Cemu\Cemu.exe"),
                r"C:\Emulators\Cemu\Cemu.exe".to_string(),
                r"D:\Emulators\Cemu\Cemu.exe".to_string(),
            ],
        ),
        (
            "switch",
            "Ryujinx",
            "--fullscreen \"{rom}\"",
            &["Ryujinx.exe", "yuzu.exe", "suyu.exe"],
            vec![
                format!(r"{prog}\Ryujinx\Ryujinx.exe"),
                format!(r"{local}\Ryujinx\Ryujinx.exe"),
                r"C:\Emulators\Ryujinx\Ryujinx.exe".to_string(),
                r"D:\Emulators\Ryujinx\Ryujinx.exe".to_string(),
            ],
        ),
        (
            "x360",
            "Xenia",
            "--fullscreen \"{rom}\"",
            &["xenia_canary.exe", "xenia.exe"],
            vec![
                r"C:\Emulators\Xenia\xenia_canary.exe".to_string(),
                r"D:\Emulators\Xenia\xenia_canary.exe".to_string(),
            ],
        ),
        (
            "retroarch",
            "RetroArch",
            "-f -L \"{core}\" \"{rom}\"",
            &["retroarch.exe"],
            vec![
                r"C:\RetroArch-Win64\retroarch.exe".to_string(),
                format!(r"{roaming}\RetroArch\retroarch.exe"),
                format!(r"{prog}\RetroArch\retroarch.exe"),
            ],
        ),
    ];

    let mut found_list = Vec::new();
    let root_emu_dir = if !extra_root.is_empty() {
        Some(Path::new(extra_root).join("emulators"))
    } else {
        None
    };

    for (sys, name, args, exe_names, cands) in specs {
        let mut hit = root_emu_dir
            .as_deref()
            .and_then(|d| find_exe_in_tree(d, exe_names, 0));
        if hit.is_none() && !extra_root.is_empty() {
            hit = find_exe_in_tree(Path::new(extra_root), exe_names, 0);
        }
        if hit.is_none() {
            for c in cands {
                if Path::new(c).is_file() {
                    hit = Some(c.clone());
                    break;
                }
            }
        }
        if let Some(exe_path) = hit {
            found_list.push(serde_json::json!({
                "system": sys,
                "name": name,
                "args": args,
                "exe": exe_path
            }));
        }
    }

    let steam_default = format!(r"{prog_x86}\Steam");
    let steam_path = if Path::new(&steam_default).is_dir() {
        steam_default
    } else {
        String::new()
    };

    serde_json::json!({
        "emulators": found_list,
        "steamPath": steam_path
    })
}

fn fnv1a_id(input: &str) -> String {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in input.as_bytes() {
        h ^= *b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    format!("st_{h:016x}")
}

fn collect_folder_games_rs(
    system: &str,
    dir: &Path,
    exts: &HashSet<String>,
    depth: usize,
    out: &mut Vec<serde_json::Value>,
) {
    if depth > 3 || !dir.is_dir() || out.len() >= 1200 {
        return;
    }
    let Ok(rd) = fs::read_dir(dir) else {
        return;
    };
    let mut files = Vec::new();
    let mut subdirs = Vec::new();
    let mut has_cue_or_m3u = false;

    for ent in rd.flatten() {
        let p = ent.path();
        if p.is_file() {
            if let Some(ext) = p.extension().and_then(|s| s.to_str()) {
                let le = format!(".{}", ext.to_lowercase());
                if le == ".cue" || le == ".m3u" || le == ".chd" {
                    has_cue_or_m3u = true;
                }
            }
            files.push(p);
        } else if p.is_dir() {
            subdirs.push(p);
        }
    }

    for f in files {
        if out.len() >= 1200 {
            return;
        }
        let fname = f.file_name().and_then(|s| s.to_str()).unwrap_or("");
        let ext = f
            .extension()
            .and_then(|s| s.to_str())
            .map(|s| format!(".{}", s.to_lowercase()))
            .unwrap_or_default();
        let path_str = f.to_string_lossy().to_string();
        let size = fs::metadata(&f).map(|m| m.len()).unwrap_or(0);

        if system == "ps3" && fname.eq_ignore_ascii_case("EBOOT.BIN") {
            let title = f
                .parent()
                .and_then(|p| p.parent())
                .and_then(|p| p.parent())
                .and_then(|p| p.file_name())
                .and_then(|s| s.to_str())
                .unwrap_or("PS3 Game")
                .to_string();
            out.push(serde_json::json!({
                "id": fnv1a_id(&format!("{system}|{}", path_str.to_lowercase())),
                "title": title,
                "system": system,
                "path": path_str,
                "size": size,
                "coverPath": "",
                "steamAppId": ""
            }));
            continue;
        }

        if !exts.contains(&ext) {
            continue;
        }
        if ext == ".bin" && has_cue_or_m3u {
            continue;
        }
        let title = f
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or(fname)
            .to_string();
        out.push(serde_json::json!({
            "id": fnv1a_id(&format!("{system}|{}", path_str.to_lowercase())),
            "title": title,
            "system": system,
            "path": path_str,
            "size": size,
            "coverPath": "",
            "steamAppId": ""
        }));
    }

    if depth < 3 {
        for sd in subdirs {
            let dn = sd
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_lowercase();
            if matches!(
                dn.as_str(),
                "images" | "covers" | "media" | "videos" | "boxart" | "marquees"
            ) {
                continue;
            }
            collect_folder_games_rs(system, &sd, exts, depth + 1, out);
        }
    }
}

fn collect_steam_games_rs(out: &mut Vec<serde_json::Value>) {
    let prog_x86 =
        std::env::var("ProgramFiles(x86)").unwrap_or_else(|_| r"C:\Program Files (x86)".to_string());
    let steam_root = PathBuf::from(format!(r"{prog_x86}\Steam"));
    if !steam_root.is_dir() {
        return;
    }
    let mut libs = vec![steam_root.clone()];
    let vdf = steam_root.join("steamapps").join("libraryfolders.vdf");
    if let Ok(txt) = fs::read_to_string(&vdf) {
        for line in txt.lines() {
            if line.contains("\"path\"") {
                let parts: Vec<&str> = line.split('"').collect();
                if parts.len() >= 4 {
                    let lp = parts[3].replace("\\\\", "\\");
                    let p = PathBuf::from(lp);
                    if p.is_dir() && !libs.contains(&p) {
                        libs.push(p);
                    }
                }
            }
        }
    }
    let mut seen = HashSet::new();
    for lib in libs {
        let apps_dir = lib.join("steamapps");
        let Ok(rd) = fs::read_dir(&apps_dir) else {
            continue;
        };
        for ent in rd.flatten() {
            if out.len() >= 1200 {
                return;
            }
            let p = ent.path();
            let name = p.file_name().and_then(|s| s.to_str()).unwrap_or("");
            if !name.starts_with("appmanifest_") || !name.ends_with(".acf") {
                continue;
            }
            let Ok(txt) = fs::read_to_string(&p) else {
                continue;
            };
            let mut app_id = String::new();
            let mut title = String::new();
            let mut size: u64 = 0;
            for line in txt.lines() {
                let parts: Vec<&str> = line.split('"').collect();
                if parts.len() >= 4 {
                    match parts[1] {
                        "appid" => app_id = parts[3].to_string(),
                        "name" => title = parts[3].to_string(),
                        "SizeOnDisk" => size = parts[3].parse().unwrap_or(0),
                        _ => {}
                    }
                }
            }
            if app_id.is_empty()
                || title.is_empty()
                || app_id == "228980"
                || title.contains("Proton ")
                || title.contains("Steam Linux Runtime")
            {
                continue;
            }
            if !seen.insert(app_id.clone()) {
                continue;
            }
            out.push(serde_json::json!({
                "id": format!("steam_{app_id}"),
                "title": title,
                "system": "pc",
                "path": format!("steam://rungameid/{app_id}"),
                "size": size,
                "coverPath": "",
                "steamAppId": app_id
            }));
        }
    }
}

#[cfg(windows)]
#[repr(C)]
struct XInputGamepadRaw {
    w_buttons: u16,
    b_left_trigger: u8,
    b_right_trigger: u8,
    s_thumb_lx: i16,
    s_thumb_ly: i16,
    s_thumb_rx: i16,
    s_thumb_ry: i16,
}

#[cfg(windows)]
#[repr(C)]
struct XInputStateRaw {
    dw_packet_number: u32,
    gamepad: XInputGamepadRaw,
}

#[cfg(windows)]
#[repr(C)]
struct JoyInfoExRaw {
    dw_size: u32,
    dw_flags: u32,
    dw_xpos: u32,
    dw_ypos: u32,
    dw_zpos: u32,
    dw_rpos: u32,
    dw_upos: u32,
    dw_vpos: u32,
    dw_buttons: u32,
    dw_button_number: u32,
    dw_pov: u32,
    dw_reserved1: u32,
    dw_reserved2: u32,
}

#[cfg(windows)]
#[repr(C)]
struct JoyCapsWRaw {
    w_mid: u16,
    w_pid: u16,
    sz_pname: [u16; 32],
    w_xmin: u32,
    w_xmax: u32,
    w_ymin: u32,
    w_ymax: u32,
    w_zmin: u32,
    w_zmax: u32,
    w_num_buttons: u32,
    w_period_min: u32,
    w_period_max: u32,
    w_rmin: u32,
    w_rmax: u32,
    w_umin: u32,
    w_umax: u32,
    w_vmin: u32,
    w_vmax: u32,
    w_caps: u32,
    w_max_axes: u32,
    w_num_axes: u32,
    w_max_buttons: u32,
    sz_reg_key: [u16; 32],
    sz_oem_vxd: [u16; 260],
}

#[cfg(windows)]
#[link(name = "winmm")]
extern "system" {
    fn joyGetPosEx(u_joy_id: u32, pji: *mut JoyInfoExRaw) -> u32;
    fn joyGetDevCapsW(u_joy_id: usize, pjc: *mut JoyCapsWRaw, cbjc: u32) -> u32;
}

#[cfg(windows)]
#[link(name = "xinput1_4")]
extern "system" {
    fn XInputGetState(dw_user_index: u32, p_state: *mut XInputStateRaw) -> u32;
}

fn norm_u16_axis(val: u32, min: u32, max: u32) -> f32 {
    let span = if max > min { (max - min) as f32 } else { 65535.0 };
    let v = ((val as f32 - min as f32) / span) * 2.0 - 1.0;
    v.clamp(-1.0, 1.0)
}

fn decode_pov_deg(pov: u32) -> (bool, bool, bool, bool) {
    if pov >= 65535 || pov > 36000 {
        return (false, false, false, false);
    }
    let up = pov <= 4500 || pov >= 31500;
    let right = (4500..=13500).contains(&pov);
    let down = (13500..=22500).contains(&pov);
    let left = (22500..=31500).contains(&pov);
    (up, down, left, right)
}

#[tauri::command]
fn poll_native_gamepads() -> serde_json::Value {
    #[cfg(windows)]
    {
        let mut pads: Vec<serde_json::Value> = Vec::new();
        let mut xinput_count = 0usize;

        // 1. XInput (Xbox Bluetooth/USB & virtual XInput adapters)
        for slot in 0u32..4 {
            let mut st = XInputStateRaw {
                dw_packet_number: 0,
                gamepad: XInputGamepadRaw {
                    w_buttons: 0,
                    b_left_trigger: 0,
                    b_right_trigger: 0,
                    s_thumb_lx: 0,
                    s_thumb_ly: 0,
                    s_thumb_rx: 0,
                    s_thumb_ry: 0,
                },
            };
            let rc = unsafe { XInputGetState(slot, &mut st) };
            if rc == 0 {
                xinput_count += 1;
                let wb = st.gamepad.w_buttons;
                let b = |mask: u16| -> f32 { if (wb & mask) != 0 { 1.0 } else { 0.0 } };
                let lt = (st.gamepad.b_left_trigger as f32) / 255.0;
                let rt = (st.gamepad.b_right_trigger as f32) / 255.0;
                let buttons = vec![
                    b(0x1000), // 0: A
                    b(0x2000), // 1: B
                    b(0x4000), // 2: X
                    b(0x8000), // 3: Y
                    b(0x0100), // 4: LB
                    b(0x0200), // 5: RB
                    lt,        // 6: LT
                    rt,        // 7: RT
                    b(0x0020), // 8: Back
                    b(0x0010), // 9: Start
                    b(0x0040), // 10: L3
                    b(0x0080), // 11: R3
                    b(0x0001), // 12: Up
                    b(0x0002), // 13: Down
                    b(0x0004), // 14: Left
                    b(0x0008), // 15: Right
                    0.0,       // 16: Guide
                ];
                let axes = vec![
                    (st.gamepad.s_thumb_lx as f32 / 32768.0).clamp(-1.0, 1.0),
                    (-st.gamepad.s_thumb_ly as f32 / 32768.0).clamp(-1.0, 1.0),
                    (st.gamepad.s_thumb_rx as f32 / 32768.0).clamp(-1.0, 1.0),
                    (-st.gamepad.s_thumb_ry as f32 / 32768.0).clamp(-1.0, 1.0),
                ];
                pads.push(serde_json::json!({
                    "index": pads.len(),
                    "id": format!("XInput Controller #{} (Native Bluetooth/USB)", slot + 1),
                    "buttons": buttons,
                    "axes": axes
                }));
            }
        }

        // 2. WinMM HID / DirectInput Joysticks (PS5 DualSense BT, PS4 DualShock 4 BT, 8BitDo, Switch Pro, Generic BT)
        for joy_id in 0u32..16 {
            let mut info = JoyInfoExRaw {
                dw_size: std::mem::size_of::<JoyInfoExRaw>() as u32,
                dw_flags: 0x0000_00FF, // JOY_RETURNALL
                dw_xpos: 32767,
                dw_ypos: 32767,
                dw_zpos: 32767,
                dw_rpos: 32767,
                dw_upos: 0,
                dw_vpos: 0,
                dw_buttons: 0,
                dw_button_number: 0,
                dw_pov: 65535,
                dw_reserved1: 0,
                dw_reserved2: 0,
            };
            let rc = unsafe { joyGetPosEx(joy_id, &mut info) };
            if rc != 0 {
                continue;
            }
            let mut caps: JoyCapsWRaw = unsafe { std::mem::zeroed() };
            let caps_ok = unsafe {
                joyGetDevCapsW(joy_id as usize, &mut caps, std::mem::size_of::<JoyCapsWRaw>() as u32)
            } == 0;
            let vid = if caps_ok { caps.w_mid } else { 0 };
            let pid = if caps_ok { caps.w_pid } else { 0 };
            // Avoid duplicating Microsoft XInput controllers already captured above
            if xinput_count > 0 && vid == 0x045E {
                continue;
            }
            let raw_name = if caps_ok {
                let end = caps.sz_pname.iter().position(|&c| c == 0).unwrap_or(caps.sz_pname.len());
                String::from_utf16_lossy(&caps.sz_pname[..end]).trim().to_string()
            } else {
                String::new()
            };
            let is_sony = vid == 0x054C || raw_name.to_lowercase().contains("dualsense") || raw_name.to_lowercase().contains("wireless controller");
            let label = if vid == 0x054C && (pid == 0x0CE6 || pid == 0x0DF2) {
                "DualSense Wireless Controller (Bluetooth HID)".to_string()
            } else if vid == 0x054C && (pid == 0x05C4 || pid == 0x09CC) {
                "DualShock 4 Wireless Controller (Bluetooth HID)".to_string()
            } else if !raw_name.is_empty() && raw_name != "Microsoft PC-joystick driver" {
                format!("{raw_name} (Bluetooth/HID)")
            } else if is_sony {
                "PlayStation Wireless Controller (Bluetooth HID)".to_string()
            } else {
                format!("Bluetooth HID Controller #{}", joy_id + 1)
            };

            let bit = |idx: u32| -> f32 { if (info.dw_buttons & (1u32 << idx)) != 0 { 1.0 } else { 0.0 } };
            let (up, down, left, right) = decode_pov_deg(info.dw_pov);
            let bf = |v: bool| -> f32 { if v { 1.0 } else { 0.0 } };

            let lx = norm_u16_axis(info.dw_xpos, if caps_ok { caps.w_xmin } else { 0 }, if caps_ok { caps.w_xmax } else { 65535 });
            let ly = norm_u16_axis(info.dw_ypos, if caps_ok { caps.w_ymin } else { 0 }, if caps_ok { caps.w_ymax } else { 65535 });
            let rx = norm_u16_axis(info.dw_zpos, if caps_ok { caps.w_zmin } else { 0 }, if caps_ok { caps.w_zmax } else { 65535 });
            let ry = norm_u16_axis(info.dw_rpos, if caps_ok { caps.w_rmin } else { 0 }, if caps_ok { caps.w_rmax } else { 65535 });

            let buttons = if is_sony {
                let l2_val = ((info.dw_upos as f32) / 65535.0).clamp(0.0, 1.0).max(bit(6));
                let r2_val = ((info.dw_vpos as f32) / 65535.0).clamp(0.0, 1.0).max(bit(7));
                vec![
                    bit(1), // 0: Cross (A)
                    bit(2), // 1: Circle (B)
                    bit(0), // 2: Square (X)
                    bit(3), // 3: Triangle (Y)
                    bit(4), // 4: L1
                    bit(5), // 5: R1
                    l2_val, // 6: L2
                    r2_val, // 7: R2
                    bit(8), // 8: Create/Share
                    bit(9), // 9: Options
                    bit(10), // 10: L3
                    bit(11), // 11: R3
                    bf(up),
                    bf(down),
                    bf(left),
                    bf(right),
                    bit(12).max(bit(13)), // 16: PS / Touchpad
                ]
            } else {
                vec![
                    bit(0), bit(1), bit(2), bit(3),
                    bit(4), bit(5), bit(6), bit(7),
                    bit(8), bit(9), bit(10), bit(11),
                    bf(up), bf(down), bf(left), bf(right),
                    bit(12),
                ]
            };

            pads.push(serde_json::json!({
                "index": pads.len(),
                "id": label,
                "buttons": buttons,
                "axes": [lx, ly, rx, ry]
            }));
        }

        serde_json::json!({ "ok": true, "pads": pads })
    }
    #[cfg(not(windows))]
    {
        serde_json::json!({ "ok": true, "pads": [] })
    }
}

#[tauri::command]
fn get_runtime_info() -> serde_json::Value {
    serde_json::json!({
        "runtime": "rust-tauri",
        "version": env!("CARGO_PKG_VERSION"),
        "os": std::env::consts::OS,
        "arch": std::env::consts::ARCH,
        "discordAppId": DISCORD_APP_ID
    })
}

#[tauri::command]
fn load_prefs(app: tauri::AppHandle) -> Result<String, String> {
    let path = prefs_file_path(&app)?;
    if !path.exists() {
        return Ok("{}".to_string());
    }
    fs::read_to_string(path).map_err(|e| format!("read error: {e}"))
}

#[tauri::command]
fn save_prefs(app: tauri::AppHandle, json: String) -> Result<(), String> {
    let path = prefs_file_path(&app)?;
    fs::write(path, json).map_err(|e| format!("write error: {e}"))
}

#[tauri::command]
fn set_fullscreen(window: Window, enabled: bool) -> Result<(), String> {
    window
        .set_fullscreen(enabled)
        .map_err(|e| format!("fullscreen error: {e}"))
}

#[tauri::command]
fn set_discord_presence(
    rpc: tauri::State<'_, DiscordRpcState>,
    details: String,
    state: String,
    start_epoch: Option<u64>,
) {
    send_discord_activity(&rpc, &details, &state, start_epoch.unwrap_or(0));
}

#[tauri::command]
fn station_load_config() -> Result<String, String> {
    let p = station_config_path();
    if !p.exists() {
        return Ok("{}".to_string());
    }
    fs::read_to_string(p).map_err(|e| format!("station read error: {e}"))
}

#[tauri::command]
fn station_save_config(json: String) -> Result<(), String> {
    let p = station_config_path();
    fs::write(p, json).map_err(|e| format!("station save error: {e}"))
}

#[tauri::command]
fn load_media_cache() -> Result<String, String> {
    let p = media_cache_path();
    if !p.exists() {
        return Ok("{}".to_string());
    }
    fs::read_to_string(p).map_err(|e| format!("media cache read error: {e}"))
}

#[tauri::command]
fn save_media_cache(json: String) -> Result<(), String> {
    let p = media_cache_path();
    fs::write(p, json).map_err(|e| format!("media cache save error: {e}"))
}

#[tauri::command]
fn station_pick_folder(title: Option<String>) -> String {
    let safe_title = title
        .unwrap_or_else(|| "Select Folder".to_string())
        .replace('\'', "");
    let ps = format!(
        "Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description = '{safe_title}'; if ($d.ShowDialog() -eq 'OK') {{ Write-Output $d.SelectedPath }}"
    );
    Command::new("powershell")
        .args(["-NoProfile", "-STA", "-Command", &ps])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default()
}

#[tauri::command]
fn station_pick_file(title: Option<String>, kind: Option<String>) -> String {
    let safe_title = title
        .unwrap_or_else(|| "Select File".to_string())
        .replace('\'', "");
    let filter = match kind.as_deref() {
        Some("core") => "Emulator Cores (*.dll)|*.dll|All Files (*.*)|*.*",
        Some("img") => "Images (*.png;*.jpg;*.jpeg;*.webp)|*.png;*.jpg;*.jpeg;*.webp|All Files (*.*)|*.*",
        _ => "Executables (*.exe;*.bat;*.lnk)|*.exe;*.bat;*.lnk|All Files (*.*)|*.*",
    };
    let ps = format!(
        "Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.OpenFileDialog; $d.Title = '{safe_title}'; $d.Filter = '{filter}'; if ($d.ShowDialog() -eq 'OK') {{ Write-Output $d.FileName }}"
    );
    Command::new("powershell")
        .args(["-NoProfile", "-STA", "-Command", &ps])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default()
}

#[tauri::command]
fn station_init_root(root_folder: String, create_folders: bool) -> serde_json::Value {
    if root_folder.trim().is_empty() {
        return serde_json::json!({ "ok": false, "error": "Root folder path is empty." });
    }
    let root = PathBuf::from(root_folder.trim());
    if create_folders {
        if let Err(e) = fs::create_dir_all(&root) {
            return serde_json::json!({ "ok": false, "error": format!("{e}") });
        }
    }
    if !root.is_dir() {
        return serde_json::json!({ "ok": false, "error": "Root folder does not exist." });
    }
    let roms_cand = root.join("roms");
    let has_direct = root.join("ps2").is_dir()
        || root.join("psp").is_dir()
        || root.join("nes").is_dir()
        || root.join("gba").is_dir();
    let roms_base = if !roms_cand.is_dir() && has_direct {
        root.clone()
    } else {
        if create_folders {
            let _ = fs::create_dir_all(&roms_cand);
        }
        roms_cand
    };
    let emu_dir = root.join("emulators");
    if create_folders {
        let _ = fs::create_dir_all(&emu_dir);
    }
    let sys_ids = [
        "nes", "snes", "gba", "sega", "ps1", "flash", "ps2", "ps3", "ps1_ext", "psp", "gc", "wii",
        "wiiu", "switch", "x360", "pc",
    ];
    let mut folders = serde_json::Map::new();
    for sys in sys_ids {
        let sub = if sys == "ps1_ext" { "psx" } else { sys };
        let target = roms_base.join(sub);
        if create_folders {
            let _ = fs::create_dir_all(&target);
        }
        if target.is_dir() {
            folders.insert(
                sys.to_string(),
                serde_json::Value::String(target.to_string_lossy().to_string()),
            );
        }
    }
    serde_json::json!({
        "ok": true,
        "rootFolder": root.to_string_lossy(),
        "romsBase": roms_base.to_string_lossy(),
        "emulatorsDir": emu_dir.to_string_lossy(),
        "folders": folders,
        "detected": detect_emulators_value(root_folder.trim())
    })
}

#[tauri::command]
fn station_detect_emulators(root_folder: Option<String>) -> serde_json::Value {
    detect_emulators_value(root_folder.as_deref().unwrap_or(""))
}

#[tauri::command]
fn station_scan(payload: serde_json::Value) -> serde_json::Value {
    let mut games = Vec::new();
    let include_steam = payload
        .get("includeSteam")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    if let Some(arr) = payload.get("folders").and_then(|v| v.as_array()) {
        for item in arr {
            let sys = item.get("system").and_then(|v| v.as_str()).unwrap_or("");
            let folder = item.get("folder").and_then(|v| v.as_str()).unwrap_or("");
            let exts_raw = item.get("exts").and_then(|v| v.as_str()).unwrap_or("");
            if sys.is_empty() || folder.is_empty() {
                continue;
            }
            let exts: HashSet<String> = exts_raw
                .split(',')
                .map(|s| s.trim().to_lowercase())
                .filter(|s| !s.is_empty())
                .map(|s| if s.starts_with('.') { s } else { format!(".{s}") })
                .collect();
            collect_folder_games_rs(sys, Path::new(folder), &exts, 0, &mut games);
        }
    }
    if include_steam {
        collect_steam_games_rs(&mut games);
    }
    serde_json::json!({ "ok": true, "games": games })
}

#[tauri::command]
fn station_launch(
    st: tauri::State<'_, StationRuntimeState>,
    rpc: tauri::State<'_, DiscordRpcState>,
    payload: serde_json::Value,
) -> serde_json::Value {
    let game_id = payload.get("gameId").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let title = payload.get("title").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let system = payload.get("system").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let exe = payload.get("exe").and_then(|v| v.as_str()).unwrap_or("");
    let core = payload.get("core").and_then(|v| v.as_str()).unwrap_or("");
    let args_tpl = payload.get("args").and_then(|v| v.as_str()).unwrap_or("");
    let rom = payload.get("rom").and_then(|v| v.as_str()).unwrap_or("");
    let steam_id = payload.get("steamAppId").and_then(|v| v.as_str()).unwrap_or("");

    if !steam_id.is_empty() || rom.starts_with("steam://") {
        let uri = if !steam_id.is_empty() {
            format!("steam://rungameid/{steam_id}")
        } else {
            rom.to_string()
        };
        let _ = Command::new("cmd")
            .args(["/C", "start", "", &uri])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn();
        if !title.is_empty() {
            send_discord_activity(&rpc, &format!("Playing {title}"), "Steam · mrtcade Station", unix_now_secs());
        }
        return serde_json::json!({ "ok": true, "detached": true });
    }

    let child_res = if exe.is_empty() && !rom.is_empty() && Path::new(rom).is_file() {
        let mut cmd = Command::new(rom);
        if let Some(dir) = Path::new(rom).parent() {
            cmd.current_dir(dir);
        }
        cmd.spawn()
    } else {
        if exe.is_empty() || !Path::new(exe).is_file() {
            return serde_json::json!({ "ok": false, "error": "Emulator executable not found. Configure its path in Settings -> Station." });
        }
        let rom_dir = Path::new(rom)
            .parent()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default();
        let final_args = if args_tpl.trim().is_empty() {
            format!("\"{rom}\"")
        } else {
            args_tpl
                .replace("{rom}", rom)
                .replace("{romDir}", &rom_dir)
                .replace("{core}", core)
        };
        let mut cmd = Command::new(exe);
        cmd.raw_arg(&final_args);
        if let Some(dir) = Path::new(exe).parent() {
            cmd.current_dir(dir);
        }
        cmd.spawn()
    };

    match child_res {
        Ok(child) => {
            let now = unix_now_secs();
            if !title.is_empty() {
                send_discord_activity(
                    &rpc,
                    &format!("Playing {title}"),
                    &format!("{} · mrtcade Station", system.to_uppercase()),
                    now,
                );
            }
            if let Ok(mut g) = st.active.lock() {
                g.child = Some(child);
                g.game_id = game_id;
                g.title = title;
                g.system = system;
                g.start_epoch = now;
            }
            serde_json::json!({ "ok": true, "detached": false })
        }
        Err(e) => serde_json::json!({ "ok": false, "error": format!("{e}") }),
    }
}

#[tauri::command]
fn station_active(
    st: tauri::State<'_, StationRuntimeState>,
    rpc: tauri::State<'_, DiscordRpcState>,
) -> serde_json::Value {
    let Ok(mut g) = st.active.lock() else {
        return serde_json::json!({ "running": false });
    };
    let mut running = false;
    if let Some(child) = g.child.as_mut() {
        match child.try_wait() {
            Ok(None) => running = true,
            _ => {
                let now = unix_now_secs();
                g.last_finished_id = g.game_id.clone();
                g.last_finished_sec = now.saturating_sub(g.start_epoch);
                g.last_finished_at = now;
                g.child = None;
                send_discord_activity(&rpc, "Browsing Library", "mrtcade Station", 0);
            }
        }
    }
    let elapsed = if running {
        unix_now_secs().saturating_sub(g.start_epoch)
    } else {
        0
    };
    serde_json::json!({
        "running": running,
        "gameId": g.game_id,
        "title": g.title,
        "system": g.system,
        "elapsedSec": elapsed,
        "lastFinished": {
            "gameId": g.last_finished_id,
            "seconds": g.last_finished_sec,
            "finishedAt": g.last_finished_at
        }
    })
}

#[tauri::command]
fn station_kill(st: tauri::State<'_, StationRuntimeState>) -> bool {
    if let Ok(mut g) = st.active.lock() {
        if let Some(mut c) = g.child.take() {
            return c.kill().is_ok();
        }
    }
    false
}

const YT_CLEAN_INIT_SCRIPT: &str = r#"
(function(){
  try {
    if (!/(^|\.)youtube(?:-nocookie)?\.com$/i.test(location.hostname)) return;
    var css = [
      'body > :not(#player),#player-controls,#player-control-overlay,.ytPlayerControlsContainerHost,',
      '.player-controls-middle,.player-control-play-pause-icon,player-middle-controls,',
      '.html5-video-player > :not(.html5-video-container),',
      '.ytp-chrome-top,.ytp-chrome-bottom,.ytp-gradient-top,.ytp-gradient-bottom,',
      '.ytp-pause-overlay,.ytp-pause-overlay-container,.ytp-bezel,.ytp-bezel-icon,',
      '.ytp-bezel-text-hide,.ytp-bezel-text-wrapper,.ytp-spinner,.ytp-spinner-container,',
      '.ytp-cued-thumbnail-overlay,.ytp-large-play-button,.ytp-watermark,.ytp-title,',
      '.ytp-title-channel,.ytp-show-cards-title,.ytp-ce-element,.ytp-cards-teaser,',
      '.ytp-suggested-action,.ytp-button,.ytp-play-button,.ytp-center-overlay,',
      '.ytp-mobile-play-overlay,.ytp-touch-mode .ytp-chrome-controls,',
      '.ytp-iv-video-content,.ytp-paid-content-overlay,.ytp-impression-link,',
      '[class*="ytp-bezel"],[class*="ytp-spinner"],[class*="ytp-pause-overlay"],',
      '[class*="ytp-large-play"],[class*="ytp-cued-thumbnail"],',
      '.ytp-player-content,.ytp-overlays-container,.ytp-chrome-controls',
      '{display:none!important;opacity:0!important;visibility:hidden!important;pointer-events:none!important;}',
      'html,body,.html5-video-player{background:#000!important;}'
    ].join('');
    function inject(){
      if (!document.documentElement) return;
      if (document.getElementById('mrtcade-yt-clean')) return;
      var s = document.createElement('style');
      s.id = 'mrtcade-yt-clean';
      s.textContent = css;
      (document.head || document.documentElement).appendChild(s);
    }
    inject();
    document.addEventListener('DOMContentLoaded', inject, true);
    var attach = function(){
      inject();
      if (document.documentElement) {
        new MutationObserver(inject).observe(document.documentElement, { childList: true, subtree: true });
      }
    };
    if (document.documentElement) attach();
    else window.addEventListener('DOMContentLoaded', attach, true);
  } catch (e) {}
})();
"#;

fn main() {
    let rpc_state = DiscordRpcState {
        pipe: Mutex::new(None),
        session_start: unix_now_secs(),
    };
    let station_state = StationRuntimeState {
        active: Mutex::new(ActiveExternalProc {
            child: None,
            game_id: String::new(),
            title: String::new(),
            system: String::new(),
            start_epoch: 0,
            last_finished_id: String::new(),
            last_finished_sec: 0,
            last_finished_at: 0,
        }),
    };
    send_discord_activity(&rpc_state, "Browsing Library", "mrtcade · Native Rust", 0);

    tauri::Builder::default()
        .manage(rpc_state)
        .manage(station_state)
        .setup(|app| {
            if let Some(win_cfg) = app.config().app.windows.first().cloned() {
                let _ = tauri::WebviewWindowBuilder::from_config(app.handle(), &win_cfg)?
                    .initialization_script_for_all_frames(YT_CLEAN_INIT_SCRIPT)
                    .build()?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_runtime_info,
            poll_native_gamepads,
            load_prefs,
            save_prefs,
            set_fullscreen,
            set_discord_presence,
            station_load_config,
            station_save_config,
            load_media_cache,
            save_media_cache,
            station_pick_folder,
            station_pick_file,
            station_init_root,
            station_detect_emulators,
            station_scan,
            station_launch,
            station_active,
            station_kill
        ])
        .run(tauri::generate_context!())
        .expect("mrtcade Rust masaüstü uygulaması başlatılamadı");
}
