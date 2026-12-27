#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::collections::HashSet;
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
#[cfg(windows)]
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{Manager, Window};

mod lrps2_host;
mod ppsspp_host;
mod swanstation_host;
mod vlan_switch;

const DISCORD_APP_ID: &str = "1581706896971145269";
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;
#[cfg(windows)]
const CURL_BIN: &str = "curl.exe";
#[cfg(not(windows))]
const CURL_BIN: &str = "curl";

trait CmdNoWindow {
    fn no_window(&mut self) -> &mut Self;
}

impl CmdNoWindow for Command {
    fn no_window(&mut self) -> &mut Self {
        #[cfg(windows)]
        {
            self.creation_flags(CREATE_NO_WINDOW);
        }
        self
    }
}

struct DiscordRpcState {
    pipe: Mutex<Option<File>>,
    session_start: u64,
}

struct ActiveExternalProc {
    child: Option<Child>,
    game_id: String,
    title: String,
    system: String,
    exe_dir: String,
    steam_app_id: String,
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
    #[cfg(windows)]
    {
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
    }
    #[cfg(not(windows))]
    {
        let base = std::env::var("XDG_RUNTIME_DIR").unwrap_or_else(|_| "/tmp".to_string());
        for i in 0..10 {
            let pipe_path = format!("{base}/discord-ipc-{i}");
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

fn highscores_file_path() -> PathBuf {
    let base = std::env::var("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| std::env::temp_dir());
    let dir = base.join("mrtcade");
    let _ = fs::create_dir_all(&dir);
    dir.join("highscores.json")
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

fn is_blacklisted_folder_rs(name_low: &str) -> bool {
    matches!(
        name_low,
        "_commonredist"
            | "commonredist"
            | "redist"
            | "redistributables"
            | "directx"
            | "dxredist"
            | "vcredist"
            | "dotnet"
            | "physx"
            | "openal"
            | "drivers"
            | "driver"
            | "support"
            | "installers"
            | "installer"
            | "setup"
            | "prerequisites"
            | "prereq"
            | "extras"
            | "bonus"
            | "soundtrack"
            | "ost"
            | "artbook"
            | "manuals"
            | "modtools"
            | "sdk"
            | "tools"
            | "crashreport"
            | "crashhandler"
            | "easyanticheat"
            | "battleye"
            | "anticheat"
            | "socialclub"
            | "social club"
            | "rockstar games launcher"
            | "windows"
            | "programdata"
            | "$recycle.bin"
            | "system volume information"
            | "node_modules"
            | ".git"
            | "emulators"
            | "pcsx2"
            | "rpcs3"
            | "xenia"
            | "dolphin"
            | "retroarch"
            | "cemu"
            | "ppsspp"
            | "duckstation"
            | "yuzu"
            | "ryujinx"
            | "citra"
            | "images"
            | "covers"
            | "media"
            | "videos"
            | "boxart"
            | "marquees"
    )
}

fn is_blacklisted_exe_rs(stem_low: &str) -> bool {
    const BAD: &[&str] = &[
        "unins",
        "uninstall",
        "setup",
        "install",
        "redist",
        "vcredist",
        "vc_redist",
        "dxsetup",
        "dxweb",
        "dotnet",
        "ndp",
        "driver",
        "physx",
        "openal",
        "oalinst",
        "crash",
        "bugreport",
        "report",
        "message",
        "helper",
        "handler",
        "subprocess",
        "cefprocess",
        "webhelper",
        "updater",
        "update",
        "patch",
        "config",
        "settings",
        "language",
        "lang",
        "benchmark",
        "editor",
        "modmanager",
        "dedicated",
        "anticheat",
        "eac_",
        "beservice",
        "beclient",
        "socialclub",
        "prereq",
        "quicksfv",
        "sfv",
        "md5",
        "checksum",
        "verify",
        "regedit",
        "7z",
        "winrar",
        "ffmpeg",
        "adb",
        "node",
        "python",
        "java",
    ];
    BAD.iter().any(|b| stem_low.contains(b)) || stem_low == "server" || stem_low == "rar"
}

fn clean_pc_game_title_rs(folder_name: &str, exe_stem: &str) -> String {
    let mut s = folder_name.trim().to_string();
    // Strip bracketed/parenthesized repack/version tags like [FitGirl], [DODI], (v1.0.4)
    for (open, close) in [('[', ']'), ('(', ')')] {
        while let (Some(i), Some(j)) = (s.find(open), s.find(close)) {
            if j > i {
                let inner = s[i + 1..j].to_lowercase();
                if inner.contains("fitgirl")
                    || inner.contains("dodi")
                    || inner.contains("portable")
                    || inner.contains("repack")
                    || inner.contains("build")
                    || inner.starts_with('v')
                    || inner.contains("x64")
                    || inner.contains("pc")
                {
                    s.replace_range(i..=j, " ");
                } else {
                    break;
                }
            } else {
                break;
            }
        }
    }
    let trimmed = s
        .replace("_x64", "")
        .replace("PC-Rip", "")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    let low = trimmed.to_lowercase();
    let stem_low = exe_stem.to_lowercase();
    if low == "rdr" || low == "rdr1" || (low.is_empty() && stem_low == "rdr") {
        return "Red Dead Redemption".to_string();
    }
    if low == "rdr2" || (low.is_empty() && stem_low == "rdr2") {
        return "Red Dead Redemption 2".to_string();
    }
    if low == "gtav" || low == "gta5" || low == "gta 5" {
        return "Grand Theft Auto V".to_string();
    }
    if low == "gtaiv" || low == "gta4" || low == "gta 4" {
        return "Grand Theft Auto IV".to_string();
    }
    if !trimmed.is_empty() {
        trimmed
    } else {
        exe_stem.to_string()
    }
}

fn gather_exe_candidates_rs(dir: &Path, depth: usize, out: &mut Vec<(PathBuf, u64, usize)>) {
    if depth > 4 || !dir.is_dir() {
        return;
    }
    let Ok(rd) = fs::read_dir(dir) else {
        return;
    };
    for ent in rd.flatten() {
        let p = ent.path();
        if p.is_dir() {
            let dn = p.file_name().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
            if is_blacklisted_folder_rs(&dn) {
                continue;
            }
            gather_exe_candidates_rs(&p, depth + 1, out);
        } else if p.is_file() {
            let ext = p
                .extension()
                .and_then(|s| s.to_str())
                .map(|s| s.to_lowercase())
                .unwrap_or_default();
            if ext != "exe" {
                continue;
            }
            let stem_low = p
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_lowercase();
            if is_blacklisted_exe_rs(&stem_low) {
                continue;
            }
            let size = fs::metadata(&p).map(|m| m.len()).unwrap_or(0);
            out.push((p, size, depth));
        }
    }
}

fn collect_pc_games_strict_rs(dir: &Path, out: &mut Vec<serde_json::Value>) {
    if !dir.is_dir() || out.len() >= 1200 {
        return;
    }
    let Ok(rd) = fs::read_dir(dir) else {
        return;
    };
    for ent in rd.flatten() {
        if out.len() >= 1200 {
            return;
        }
        let p = ent.path();
        if p.is_file() {
            let ext = p.extension().and_then(|s| s.to_str()).map(|s| s.to_lowercase()).unwrap_or_default();
            if ext == "lnk" || ext == "url" {
                let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("PC Game");
                let stem_low = stem.to_lowercase();
                if is_blacklisted_exe_rs(&stem_low) {
                    continue;
                }
                let path_str = p.to_string_lossy().to_string();
                let size = fs::metadata(&p).map(|m| m.len()).unwrap_or(0);
                out.push(serde_json::json!({
                    "id": fnv1a_id(&format!("pc|{}", path_str.to_lowercase())),
                    "title": clean_pc_game_title_rs(stem, stem),
                    "system": "pc",
                    "path": path_str,
                    "size": size,
                    "coverPath": "",
                    "steamAppId": ""
                }));
            }
            continue;
        }
        if !p.is_dir() {
            continue;
        }
        let folder_name = p.file_name().and_then(|s| s.to_str()).unwrap_or("").to_string();
        let folder_low = folder_name.to_lowercase();
        if is_blacklisted_folder_rs(&folder_low) {
            continue;
        }
        let mut cands: Vec<(PathBuf, u64, usize)> = Vec::new();
        gather_exe_candidates_rs(&p, 0, &mut cands);
        if cands.is_empty() {
            continue;
        }
        let has_real_large = cands.iter().any(|(_, sz, _)| *sz >= 1_500_000);
        let folder_alnum: String = folder_low.chars().filter(|c| c.is_alphanumeric()).collect();
        let mut best: Option<(i64, PathBuf, u64)> = None;
        for (exe_path, sz, depth) in cands {
            let stem_low = exe_path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_lowercase();
            let is_stub = stem_low.starts_with("play") || stem_low.contains("launcher") || sz < 1_500_000;
            if has_real_large && is_stub {
                continue;
            }
            let stem_alnum: String = stem_low.chars().filter(|c| c.is_alphanumeric()).collect();
            let mut score: i64 = (sz.min(80_000_000) / 100_000) as i64;
            score -= (depth as i64) * 30;
            if !is_stub {
                score += 200;
            }
            if stem_low.contains("win64-shipping") || stem_low.contains("shipping") {
                score += 180;
            }
            if !folder_alnum.is_empty()
                && !stem_alnum.is_empty()
                && (folder_alnum.contains(&stem_alnum) || stem_alnum.contains(&folder_alnum))
            {
                score += 120;
            }
            if best.as_ref().map(|b| score > b.0).unwrap_or(true) {
                best = Some((score, exe_path, sz));
            }
        }
        if let Some((_, best_exe, sz)) = best {
            // Skip tiny utility-only folders with no substantial binary (< 500 KB)
            if sz < 500_000 {
                continue;
            }
            let stem = best_exe.file_stem().and_then(|s| s.to_str()).unwrap_or(&folder_name);
            let title = clean_pc_game_title_rs(&folder_name, stem);
            let path_str = best_exe.to_string_lossy().to_string();
            out.push(serde_json::json!({
                "id": fnv1a_id(&format!("pc|{}", path_str.to_lowercase())),
                "title": title,
                "system": "pc",
                "path": path_str,
                "size": sz,
                "coverPath": "",
                "steamAppId": ""
            }));
        }
    }
}

fn collect_folder_games_rs(
    system: &str,
    dir: &Path,
    exts: &HashSet<String>,
    depth: usize,
    out: &mut Vec<serde_json::Value>,
) {
    if system == "pc" && depth == 0 {
        collect_pc_games_strict_rs(dir, out);
        return;
    }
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

        if system == "x360" && fname.eq_ignore_ascii_case("default.xex") {
            let mut cur = f.parent();
            let mut title = String::from("Xbox 360 Game");
            while let Some(p) = cur {
                if let Some(dn) = p.file_name().and_then(|s| s.to_str()) {
                    let low = dn.to_lowercase();
                    if !matches!(low.as_str(), "game" | "content" | "disc1" | "disc 1" | "dvd1" | "xbox360" | "x360") {
                        title = dn.to_string();
                        break;
                    }
                }
                cur = p.parent();
            }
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
            if is_blacklisted_folder_rs(&dn) {
                continue;
            }
            collect_folder_games_rs(system, &sd, exts, depth + 1, out);
        }
    }
}

fn find_active_steam_localconfig(steam_root: &Path) -> Option<PathBuf> {
    let userdata = steam_root.join("userdata");
    if !userdata.is_dir() {
        return None;
    }
    // Try loginusers.vdf to match active/most-recent Steam account
    let login_vdf = steam_root.join("config").join("loginusers.vdf");
    if let Ok(txt) = fs::read_to_string(&login_vdf) {
        let mut best_id: Option<u64> = None;
        let mut best_score: (u8, u64) = (0, 0);
        let mut cur_id: Option<u64> = None;
        let mut cur_recent = false;
        let mut cur_ts: u64 = 0;
        let mut depth: i32 = 0;
        for raw_line in txt.lines() {
            let line = raw_line.trim();
            if line == "{" {
                depth += 1;
                continue;
            }
            if line == "}" {
                if depth == 2 {
                    if let Some(sid) = cur_id.take() {
                        let score = (if cur_recent { 1 } else { 0 }, cur_ts);
                        if score > best_score {
                            best_score = score;
                            best_id = Some(sid);
                        }
                    }
                    cur_recent = false;
                    cur_ts = 0;
                }
                depth = (depth - 1).max(0);
                continue;
            }
            let parts: Vec<&str> = line.split('"').collect();
            if depth == 1 && parts.len() >= 2 && parts[1].len() >= 15 {
                if let Ok(sid) = parts[1].parse::<u64>() {
                    cur_id = Some(sid);
                    cur_recent = false;
                    cur_ts = 0;
                }
            } else if depth == 2 && parts.len() >= 4 {
                let k = parts[1].to_lowercase();
                let v = parts[3];
                if (k == "mostrecent" || k == "autologin") && v == "1" {
                    cur_recent = true;
                } else if k == "timestamp" {
                    cur_ts = v.parse::<u64>().unwrap_or(0);
                }
            }
        }
        if let Some(sid) = best_id {
            if sid > 76561197960265728 {
                let acc32 = sid - 76561197960265728;
                let cand = userdata.join(acc32.to_string()).join("config").join("localconfig.vdf");
                if cand.is_file() {
                    return Some(cand);
                }
            }
        }
    }
    // Fallback: pick most recently modified userdata/*/config/localconfig.vdf
    let mut best_path: Option<PathBuf> = None;
    let mut best_mtime = std::time::SystemTime::UNIX_EPOCH;
    if let Ok(rd) = fs::read_dir(&userdata) {
        for ent in rd.flatten() {
            let cand = ent.path().join("config").join("localconfig.vdf");
            if let Ok(meta) = fs::metadata(&cand) {
                if meta.is_file() {
                    let mt = meta.modified().unwrap_or(std::time::SystemTime::UNIX_EPOCH);
                    if mt >= best_mtime {
                        best_mtime = mt;
                        best_path = Some(cand);
                    }
                }
            }
        }
    }
    best_path
}

fn read_steam_playtime_map(steam_root: &Path) -> std::collections::HashMap<String, (u64, u64)> {
    let mut map: std::collections::HashMap<String, (u64, u64)> = std::collections::HashMap::new();
    let Some(lc_path) = find_active_steam_localconfig(steam_root) else {
        return map;
    };
    let Ok(txt) = fs::read_to_string(&lc_path) else {
        return map;
    };
    let mut stack: Vec<String> = Vec::new();
    let mut pending_key: Option<String> = None;
    for raw_line in txt.lines() {
        let line = raw_line.trim();
        if line == "{" {
            let k = pending_key.take().unwrap_or_default();
            stack.push(k);
            continue;
        }
        if line == "}" {
            stack.pop();
            pending_key = None;
            continue;
        }
        let parts: Vec<&str> = line.split('"').collect();
        if parts.len() == 3 {
            // Single quoted section header key before '{'
            pending_key = Some(parts[1].to_string());
        } else if parts.len() >= 4 {
            pending_key = None;
            // Inside ... -> "apps" -> "<appId>"
            if stack.len() >= 2 && stack[stack.len() - 2].eq_ignore_ascii_case("apps") {
                let app_id = &stack[stack.len() - 1];
                if !app_id.is_empty() && app_id.chars().all(|c| c.is_ascii_digit()) {
                    let key = parts[1];
                    if key.eq_ignore_ascii_case("Playtime") {
                        if let Ok(mins) = parts[3].parse::<u64>() {
                            let entry = map.entry(app_id.clone()).or_insert((0, 0));
                            entry.0 = mins.saturating_mul(60);
                        }
                    } else if key.eq_ignore_ascii_case("LastPlayed") {
                        if let Ok(ts) = parts[3].parse::<u64>() {
                            let entry = map.entry(app_id.clone()).or_insert((0, 0));
                            entry.1 = ts.saturating_mul(1000);
                        }
                    }
                }
            }
        }
    }
    map
}

fn collect_steam_games_rs(out: &mut Vec<serde_json::Value>) {
    let prog_x86 =
        std::env::var("ProgramFiles(x86)").unwrap_or_else(|_| r"C:\Program Files (x86)".to_string());
    let steam_root = PathBuf::from(format!(r"{prog_x86}\Steam"));
    if !steam_root.is_dir() {
        return;
    }
    let playtime_map = read_steam_playtime_map(&steam_root);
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
            let (steam_pt_sec, steam_last_ms) = playtime_map.get(&app_id).copied().unwrap_or((0, 0));
            out.push(serde_json::json!({
                "id": format!("steam_{app_id}"),
                "title": title,
                "system": "pc",
                "path": format!("steam://rungameid/{app_id}"),
                "size": size,
                "coverPath": "",
                "steamAppId": app_id,
                "steamPlaytimeSec": steam_pt_sec,
                "steamLastPlayedAt": steam_last_ms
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
type XInputGetStateFn = unsafe extern "system" fn(u32, *mut XInputStateRaw) -> u32;

#[cfg(windows)]
fn resolve_xinput_get_state() -> Option<XInputGetStateFn> {
    static FN: std::sync::OnceLock<Option<usize>> = std::sync::OnceLock::new();
    let addr = *FN.get_or_init(|| unsafe {
        let mut dll = LoadLibraryA(b"xinput1_4.dll\0".as_ptr());
        if dll.is_null() {
            dll = LoadLibraryA(b"xinput9_1_0.dll\0".as_ptr());
        }
        if dll.is_null() {
            return None;
        }
        let proc = GetProcAddress(dll, b"XInputGetState\0".as_ptr() as *const std::os::raw::c_char);
        if proc.is_null() {
            None
        } else {
            Some(proc as usize)
        }
    });
    addr.map(|p| unsafe { std::mem::transmute::<usize, XInputGetStateFn>(p) })
}

#[cfg(windows)]
#[repr(C)]
#[derive(Clone, Copy)]
struct WinGuid {
    data1: u32,
    data2: u16,
    data3: u16,
    data4: [u8; 8],
}

#[cfg(windows)]
#[repr(C)]
struct SpDeviceInterfaceData {
    cb_size: u32,
    interface_class_guid: WinGuid,
    flags: u32,
    reserved: usize,
}

#[cfg(windows)]
#[repr(C)]
struct HidAttributes {
    size: u32,
    vendor_id: u16,
    product_id: u16,
    version_number: u16,
}

#[cfg(windows)]
#[repr(C)]
struct HidpCaps {
    usage: u16,
    usage_page: u16,
    input_report_byte_length: u16,
    output_report_byte_length: u16,
    feature_report_byte_length: u16,
    reserved: [u16; 17],
    number_link_collection_nodes: u16,
    number_input_button_caps: u16,
    number_input_value_caps: u16,
    number_input_data_indices: u16,
    number_output_button_caps: u16,
    number_output_value_caps: u16,
    number_output_data_indices: u16,
    number_feature_button_caps: u16,
    number_feature_value_caps: u16,
    number_feature_data_indices: u16,
}

#[cfg(windows)]
#[repr(C)]
struct WinOverlapped {
    internal: usize,
    internal_high: usize,
    offset: u32,
    offset_high: u32,
    h_event: *mut std::ffi::c_void,
}

#[cfg(windows)]
#[link(name = "hid")]
extern "system" {
    fn HidD_GetHidGuid(hid_guid: *mut WinGuid);
    fn HidD_GetAttributes(hid_device_object: *mut std::ffi::c_void, attributes: *mut HidAttributes) -> u8;
    fn HidD_GetPreparsedData(hid_device_object: *mut std::ffi::c_void, preparsed_data: *mut *mut std::ffi::c_void) -> u8;
    fn HidD_FreePreparsedData(preparsed_data: *mut std::ffi::c_void) -> u8;
    fn HidP_GetCaps(preparsed_data: *mut std::ffi::c_void, capabilities: *mut HidpCaps) -> i32;
}

#[cfg(windows)]
#[link(name = "setupapi")]
extern "system" {
    fn SetupDiGetClassDevsW(class_guid: *const WinGuid, enumerator: *const u16, hwnd_parent: *mut std::ffi::c_void, flags: u32) -> *mut std::ffi::c_void;
    fn SetupDiEnumDeviceInterfaces(device_info_set: *mut std::ffi::c_void, device_info_data: *mut std::ffi::c_void, interface_class_guid: *const WinGuid, member_index: u32, device_interface_data: *mut SpDeviceInterfaceData) -> i32;
    fn SetupDiGetDeviceInterfaceDetailW(device_info_set: *mut std::ffi::c_void, device_interface_data: *mut SpDeviceInterfaceData, device_interface_detail_data: *mut u8, device_interface_detail_data_size: u32, required_size: *mut u32, device_info_data: *mut std::ffi::c_void) -> i32;
    fn SetupDiDestroyDeviceInfoList(device_info_set: *mut std::ffi::c_void) -> i32;
}

#[cfg(windows)]
#[link(name = "kernel32")]
extern "system" {
    fn CreateFileW(file_name: *const u16, desired_access: u32, share_mode: u32, security_attributes: *mut std::ffi::c_void, creation_disposition: u32, flags_and_attributes: u32, template_file: *mut std::ffi::c_void) -> *mut std::ffi::c_void;
    fn ReadFile(file: *mut std::ffi::c_void, buffer: *mut u8, number_of_bytes_to_read: u32, number_of_bytes_read: *mut u32, overlapped: *mut WinOverlapped) -> i32;
    fn CloseHandle(object: *mut std::ffi::c_void) -> i32;
    fn CreateEventW(security_attributes: *mut std::ffi::c_void, manual_reset: i32, initial_state: i32, name: *const u16) -> *mut std::ffi::c_void;
    fn WaitForSingleObject(handle: *mut std::ffi::c_void, dw_milliseconds: u32) -> u32;
    fn GetOverlappedResult(file: *mut std::ffi::c_void, overlapped: *mut WinOverlapped, number_of_bytes_transferred: *mut u32, wait: i32) -> i32;
    fn CancelIo(file: *mut std::ffi::c_void) -> i32;
    fn GetLastError() -> u32;
}

#[cfg(windows)]
#[derive(Clone)]
struct SonyHidPadSnapshot {
    id: String,
    buttons: Vec<f32>,
    axes: Vec<f32>,
    battery_level: Option<f32>,
    charging: bool,
    wireless: bool,
}

#[cfg(windows)]
static SONY_HID_PAD: std::sync::OnceLock<Mutex<Option<SonyHidPadSnapshot>>> = std::sync::OnceLock::new();

#[cfg(windows)]
static SONY_HID_THREAD_STARTED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[cfg(windows)]
fn decode_hat_nibble(n: u8) -> (bool, bool, bool, bool) {
    match n & 0x0F {
        0 => (true, false, false, false),
        1 => (true, false, false, true),
        2 => (false, false, false, true),
        3 => (false, true, false, true),
        4 => (false, true, false, false),
        5 => (false, true, true, false),
        6 => (false, false, true, false),
        7 => (true, false, true, false),
        _ => (false, false, false, false),
    }
}

#[cfg(windows)]
fn u8_to_axis(v: u8) -> f32 {
    let f = (v as f32 / 127.5) - 1.0;
    if f.abs() < 0.04 { 0.0 } else { f.clamp(-1.0, 1.0) }
}

#[cfg(windows)]
fn decode_sony_hid_report(pid: u16, input_len: usize, buf: &[u8], n: usize) -> Option<SonyHidPadSnapshot> {
    if n < 10 { return None; }
    let is_ds5 = pid == 0x0CE6 || pid == 0x0DF2;
    let is_bt = input_len >= 78 || buf[0] == 0x31 || buf[0] == 0x11;
    let rep = buf[0];

    let (lx, ly, rx, ry, b0, b1, b2, l2_a, r2_a, bat_byte): (f32, f32, f32, f32, u8, u8, u8, f32, f32, Option<u8>) = if is_ds5 {
        if rep == 0x31 && n >= 12 {
            (
                u8_to_axis(buf[2]), u8_to_axis(buf[3]), u8_to_axis(buf[4]), u8_to_axis(buf[5]),
                buf[9], buf[10], buf[11], buf[6] as f32 / 255.0, buf[7] as f32 / 255.0,
                if n >= 55 { Some(buf[54]) } else { None },
            )
        } else if rep == 0x01 && !is_bt && n >= 11 {
            (
                u8_to_axis(buf[1]), u8_to_axis(buf[2]), u8_to_axis(buf[3]), u8_to_axis(buf[4]),
                buf[8], buf[9], buf[10], buf[5] as f32 / 255.0, buf[6] as f32 / 255.0,
                if n >= 54 { Some(buf[53]) } else { None },
            )
        } else if rep == 0x01 && n >= 10 {
            // DualSense Bluetooth Basic Report 0x01
            (
                u8_to_axis(buf[1]), u8_to_axis(buf[2]), u8_to_axis(buf[3]), u8_to_axis(buf[4]),
                buf[5], buf[6], buf[7], buf[8] as f32 / 255.0, buf[9] as f32 / 255.0,
                None,
            )
        } else {
            return None;
        }
    } else {
        // DualShock 4
        if rep == 0x11 && n >= 12 {
            (
                u8_to_axis(buf[3]), u8_to_axis(buf[4]), u8_to_axis(buf[5]), u8_to_axis(buf[6]),
                buf[7], buf[8], buf[9], buf[10] as f32 / 255.0, buf[11] as f32 / 255.0,
                if n >= 33 { Some(buf[32]) } else { None },
            )
        } else if rep == 0x01 && n >= 10 {
            (
                u8_to_axis(buf[1]), u8_to_axis(buf[2]), u8_to_axis(buf[3]), u8_to_axis(buf[4]),
                buf[5], buf[6], buf[7], buf[8] as f32 / 255.0, buf[9] as f32 / 255.0,
                if !is_bt && n >= 31 { Some(buf[30]) } else { None },
            )
        } else {
            return None;
        }
    };

    let (up, down, left, right) = decode_hat_nibble(b0 & 0x0F);
    let bf = |v: bool| -> f32 { if v { 1.0 } else { 0.0 } };
    let sq = (b0 & 0x10) != 0;
    let cr = (b0 & 0x20) != 0;
    let ci = (b0 & 0x40) != 0;
    let tr = (b0 & 0x80) != 0;
    let l1 = (b1 & 0x01) != 0;
    let r1 = (b1 & 0x02) != 0;
    let l2 = (b1 & 0x04) != 0;
    let r2 = (b1 & 0x08) != 0;
    let create = (b1 & 0x10) != 0;
    let options = (b1 & 0x20) != 0;
    let l3 = (b1 & 0x40) != 0;
    let r3 = (b1 & 0x80) != 0;
    let ps_btn = (b2 & 0x01) != 0 || (b2 & 0x02) != 0;

    let (battery_level, charging) = if let Some(raw) = bat_byte {
        let lvl = (((raw & 0x0F).min(9) + 1) as f32 / 10.0).clamp(0.05, 1.0);
        let chg = (raw & 0x10) != 0;
        (Some(lvl), chg)
    } else {
        (None, !is_bt)
    };

    let label = if is_ds5 {
        if is_bt { "DualSense Wireless Controller (Bluetooth HID)" } else { "DualSense Wireless Controller (USB HID)" }
    } else {
        if is_bt { "DualShock 4 Wireless Controller (Bluetooth HID)" } else { "DualShock 4 Wireless Controller (USB HID)" }
    };

    Some(SonyHidPadSnapshot {
        id: label.to_string(),
        buttons: vec![
            bf(cr), bf(ci), bf(sq), bf(tr),
            bf(l1), bf(r1), l2_a.max(bf(l2)), r2_a.max(bf(r2)),
            bf(create), bf(options), bf(l3), bf(r3),
            bf(up), bf(down), bf(left), bf(right),
            bf(ps_btn),
        ],
        axes: vec![lx, ly, rx, ry],
        battery_level,
        charging,
        wireless: is_bt,
    })
}

#[cfg(windows)]
fn open_first_sony_hid_device() -> Option<(*mut std::ffi::c_void, u16, usize)> {
    const DIGCF_PRESENT: u32 = 0x0000_0002;
    const DIGCF_DEVICEINTERFACE: u32 = 0x0000_0010;
    const GENERIC_READ: u32 = 0x8000_0000;
    const FILE_SHARE_RW: u32 = 0x0000_0001 | 0x0000_0002;
    const OPEN_EXISTING: u32 = 3;
    const FILE_FLAG_OVERLAPPED: u32 = 0x4000_0000;
    let invalid = (-1isize) as *mut std::ffi::c_void;

    unsafe {
        let mut guid = WinGuid { data1: 0, data2: 0, data3: 0, data4: [0; 8] };
        HidD_GetHidGuid(&mut guid);
        let dev_info = SetupDiGetClassDevsW(&guid, std::ptr::null(), std::ptr::null_mut(), DIGCF_PRESENT | DIGCF_DEVICEINTERFACE);
        if dev_info.is_null() || dev_info == invalid {
            return None;
        }
        let mut found = None;
        let mut idx = 0u32;
        loop {
            let mut iface = SpDeviceInterfaceData {
                cb_size: std::mem::size_of::<SpDeviceInterfaceData>() as u32,
                interface_class_guid: guid,
                flags: 0,
                reserved: 0,
            };
            if SetupDiEnumDeviceInterfaces(dev_info, std::ptr::null_mut(), &guid, idx, &mut iface) == 0 {
                break;
            }
            idx += 1;
            let mut req_size = 0u32;
            SetupDiGetDeviceInterfaceDetailW(dev_info, &mut iface, std::ptr::null_mut(), 0, &mut req_size, std::ptr::null_mut());
            if req_size < 8 || req_size > 4096 {
                continue;
            }
            let mut detail_buf = vec![0u8; req_size as usize];
            let cb_detail: u32 = if cfg!(target_pointer_width = "64") { 8 } else { 6 };
            detail_buf[0..4].copy_from_slice(&cb_detail.to_le_bytes());
            if SetupDiGetDeviceInterfaceDetailW(dev_info, &mut iface, detail_buf.as_mut_ptr(), req_size, std::ptr::null_mut(), std::ptr::null_mut()) == 0 {
                continue;
            }
            let path_u16: Vec<u16> = detail_buf[4..]
                .chunks_exact(2)
                .map(|c| u16::from_le_bytes([c[0], c[1]]))
                .take_while(|&ch| ch != 0)
                .chain(std::iter::once(0u16))
                .collect();
            let h = CreateFileW(path_u16.as_ptr(), GENERIC_READ, FILE_SHARE_RW, std::ptr::null_mut(), OPEN_EXISTING, FILE_FLAG_OVERLAPPED, std::ptr::null_mut());
            if h.is_null() || h == invalid {
                continue;
            }
            let mut attrs = HidAttributes { size: std::mem::size_of::<HidAttributes>() as u32, vendor_id: 0, product_id: 0, version_number: 0 };
            if HidD_GetAttributes(h, &mut attrs) != 0
                && attrs.vendor_id == 0x054C
                && matches!(attrs.product_id, 0x0CE6 | 0x0DF2 | 0x05C4 | 0x09CC)
            {
                let mut pp: *mut std::ffi::c_void = std::ptr::null_mut();
                let mut in_len = 78usize;
                let mut is_gamepad = true;
                if HidD_GetPreparsedData(h, &mut pp) != 0 && !pp.is_null() {
                    let mut caps: HidpCaps = std::mem::zeroed();
                    if HidP_GetCaps(pp, &mut caps) >= 0 {
                        is_gamepad = caps.usage_page == 0x01 && (caps.usage == 0x05 || caps.usage == 0x04);
                        if caps.input_report_byte_length >= 10 {
                            in_len = caps.input_report_byte_length as usize;
                        }
                    }
                    HidD_FreePreparsedData(pp);
                }
                if is_gamepad {
                    found = Some((h, attrs.product_id, in_len));
                    break;
                }
            }
            CloseHandle(h);
        }
        SetupDiDestroyDeviceInfoList(dev_info);
        found
    }
}

#[cfg(windows)]
fn ensure_sony_hid_reader_started() {
    let store = SONY_HID_PAD.get_or_init(|| Mutex::new(None));
    if SONY_HID_THREAD_STARTED.swap(true, std::sync::atomic::Ordering::SeqCst) {
        return;
    }
    let _ = std::thread::Builder::new().name("mrtcade-sony-hid".to_string()).spawn(move || {
        loop {
            let Some((handle, pid, input_len)) = open_first_sony_hid_device() else {
                if let Ok(mut g) = store.lock() { *g = None; }
                std::thread::sleep(std::time::Duration::from_millis(900));
                continue;
            };
            let evt = unsafe { CreateEventW(std::ptr::null_mut(), 1, 0, std::ptr::null()) };
            let mut buf = vec![0u8; input_len.max(78)];
            let mut consecutive_errs = 0u32;
            loop {
                let mut ov = WinOverlapped { internal: 0, internal_high: 0, offset: 0, offset_high: 0, h_event: evt };
                let mut read_bytes = 0u32;
                let ok = unsafe { ReadFile(handle, buf.as_mut_ptr(), buf.len() as u32, &mut read_bytes, &mut ov) };
                let got_data = if ok != 0 {
                    true
                } else {
                    let err = unsafe { GetLastError() };
                    if err == 997 {
                        // ERROR_IO_PENDING
                        let wr = unsafe { WaitForSingleObject(evt, 80) };
                        if wr == 0 {
                            unsafe { GetOverlappedResult(handle, &mut ov, &mut read_bytes, 0) != 0 }
                        } else {
                            unsafe { CancelIo(handle); }
                            continue;
                        }
                    } else {
                        false
                    }
                };
                if got_data && read_bytes >= 10 {
                    consecutive_errs = 0;
                    if let Some(snap) = decode_sony_hid_report(pid, input_len, &buf, read_bytes as usize) {
                        if let Ok(mut g) = store.lock() { *g = Some(snap); }
                    }
                } else {
                    consecutive_errs += 1;
                    if consecutive_errs >= 3 {
                        break;
                    }
                    std::thread::sleep(std::time::Duration::from_millis(20));
                }
            }
            unsafe {
                if !evt.is_null() { CloseHandle(evt); }
                CloseHandle(handle);
            }
            if let Ok(mut g) = store.lock() { *g = None; }
            std::thread::sleep(std::time::Duration::from_millis(600));
        }
    });
}

#[cfg(windows)]
fn norm_u16_axis(val: u32, min: u32, max: u32) -> f32 {
    let span = if max > min { (max - min) as f32 } else { 65535.0 };
    let v = ((val as f32 - min as f32) / span) * 2.0 - 1.0;
    v.clamp(-1.0, 1.0)
}

#[cfg(windows)]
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
        ensure_sony_hid_reader_started();
        let mut pads: Vec<serde_json::Value> = Vec::new();
        let mut xinput_count = 0usize;
        let mut sony_hid_active = false;

        // 0. Direct Windows HID Sony DualSense / DualShock 4 (Bluetooth + USB, zero drivers needed!)
        if let Some(store) = SONY_HID_PAD.get() {
            if let Ok(g) = store.lock() {
                if let Some(snap) = g.as_ref() {
                    sony_hid_active = true;
                    let bat_json = if let Some(lvl) = snap.battery_level {
                        serde_json::json!({ "level": lvl, "charging": snap.charging, "wireless": snap.wireless })
                    } else {
                        serde_json::json!({ "level": serde_json::Value::Null, "charging": snap.charging, "wireless": snap.wireless })
                    };
                    pads.push(serde_json::json!({
                        "index": pads.len(),
                        "id": snap.id,
                        "buttons": snap.buttons,
                        "axes": snap.axes,
                        "battery": bat_json
                    }));
                }
            }
        }

        // 1. XInput (Xbox Bluetooth/USB & virtual XInput adapters)
        let xinput_fn = resolve_xinput_get_state();
        for slot in 0u32..4 {
            let Some(xinput_get_state) = xinput_fn else { break };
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
            let rc = unsafe { xinput_get_state(slot, &mut st) };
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
            if sony_hid_active && is_sony {
                continue;
            }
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
fn load_highscores() -> Result<String, String> {
    let path = highscores_file_path();
    if !path.exists() {
        return Ok("{}".to_string());
    }
    fs::read_to_string(path).map_err(|e| format!("read error: {e}"))
}

#[tauri::command]
fn save_highscores(json: String) -> Result<(), String> {
    let path = highscores_file_path();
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
        "Add-Type -AssemblyName System.Windows.Forms; $top = New-Object System.Windows.Forms.Form; $top.TopMost = $true; $top.TopLevel = $true; $top.ShowInTaskbar = $false; $top.StartPosition = 'CenterScreen'; $top.Width = 1; $top.Height = 1; $top.Opacity = 0; $top.Show(); $top.Activate(); $d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description = '{safe_title}'; $res = $d.ShowDialog($top); $top.Dispose(); if ($res -eq 'OK') {{ Write-Output $d.SelectedPath }}"
    );
    Command::new("powershell")
        .args(["-NoProfile", "-STA", "-Command", &ps])
        .no_window()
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
        Some("game") => "All Games (*.exe;*.lnk;*.bat;*.iso;*.xiso;*.chd;*.cso;*.rvz;*.wbfs;*.gcm;*.nsp;*.xci;*.wua;*.wux;*.xex;*.bin;*.cue;*.pkg;*.nes;*.sfc;*.smc;*.gba;*.md;*.swf)|*.exe;*.lnk;*.bat;*.iso;*.xiso;*.chd;*.cso;*.rvz;*.wbfs;*.gcm;*.nsp;*.xci;*.wua;*.wux;*.xex;*.bin;*.cue;*.pkg;*.nes;*.sfc;*.smc;*.gba;*.md;*.swf|All Files (*.*)|*.*",
        _ => "Executables (*.exe;*.bat;*.lnk)|*.exe;*.bat;*.lnk|All Files (*.*)|*.*",
    };
    let ps = format!(
        "Add-Type -AssemblyName System.Windows.Forms; $top = New-Object System.Windows.Forms.Form; $top.TopMost = $true; $top.TopLevel = $true; $top.ShowInTaskbar = $false; $top.StartPosition = 'CenterScreen'; $top.Width = 1; $top.Height = 1; $top.Opacity = 0; $top.Show(); $top.Activate(); $d = New-Object System.Windows.Forms.OpenFileDialog; $d.Title = '{safe_title}'; $d.Filter = '{filter}'; $res = $d.ShowDialog($top); $top.Dispose(); if ($res -eq 'OK') {{ Write-Output $d.FileName }}"
    );
    Command::new("powershell")
        .args(["-NoProfile", "-STA", "-Command", &ps])
        .no_window()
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

fn walk_v42_vdf_common(
    buf: &[u8],
    mut pos: usize,
    end: usize,
    depth: usize,
    in_common: bool,
    strings: &[String],
    out_name: &mut String,
    out_type: &mut String,
) -> usize {
    while pos < end {
        let typ = buf[pos];
        pos += 1;
        if typ == 0x08 {
            return pos;
        }
        if pos + 4 > end {
            return end;
        }
        let k_idx = u32::from_le_bytes([buf[pos], buf[pos + 1], buf[pos + 2], buf[pos + 3]]) as usize;
        pos += 4;
        let key = strings.get(k_idx).map(|s| s.as_str()).unwrap_or("");
        match typ {
            0x00 => {
                let next_common = in_common || (depth == 1 && key.eq_ignore_ascii_case("common"));
                pos = walk_v42_vdf_common(
                    buf,
                    pos,
                    end,
                    depth + 1,
                    next_common,
                    strings,
                    out_name,
                    out_type,
                );
            }
            0x01 => {
                let Some(z_rel) = buf[pos..end].iter().position(|&b| b == 0) else {
                    return end;
                };
                if in_common && depth == 2 {
                    if let Ok(val) = std::str::from_utf8(&buf[pos..pos + z_rel]) {
                        if out_name.is_empty() && key.eq_ignore_ascii_case("name") {
                            *out_name = val.trim().to_string();
                        } else if out_type.is_empty() && key.eq_ignore_ascii_case("type") {
                            *out_type = val.trim().to_string();
                        }
                    }
                }
                pos += z_rel + 1;
            }
            0x02 | 0x03 | 0x04 | 0x05 => pos = (pos + 4).min(end),
            0x06 | 0x07 | 0x0a => pos = (pos + 8).min(end),
            _ => return end,
        }
    }
    pos
}

fn parse_v42_appinfo_shard(buf: &[u8], games: &mut std::collections::HashMap<u32, String>) -> bool {
    if buf.len() < 44 {
        return false;
    }
    let magic = u32::from_le_bytes([buf[0], buf[1], buf[2], buf[3]]);
    if magic != 0x0756442a {
        return false;
    }
    let app_count = u32::from_le_bytes([buf[16], buf[17], buf[18], buf[19]]) as usize;
    let dir_size = u32::from_le_bytes([buf[20], buf[21], buf[22], buf[23]]) as usize;
    let str_count = u32::from_le_bytes([buf[24], buf[25], buf[26], buf[27]]) as usize;
    let str_size = u32::from_le_bytes([buf[28], buf[29], buf[30], buf[31]]) as usize;
    let str_start = 44usize.saturating_add(dir_size);
    let data_start = str_start.saturating_add(str_size);
    if app_count == 0 || data_start > buf.len() || dir_size < app_count * 12 {
        return true;
    }
    let stride = dir_size / app_count;

    // Decode exact per-shard string table
    let mut strings: Vec<String> = Vec::with_capacity(str_count.min(65536));
    let mut sp = str_start;
    let str_end = str_start + str_size;
    for _ in 0..str_count {
        if sp >= str_end {
            break;
        }
        let Some(z_rel) = buf[sp..str_end].iter().position(|&b| b == 0) else {
            break;
        };
        let s = String::from_utf8_lossy(&buf[sp..sp + z_rel]).to_string();
        strings.push(s);
        sp += z_rel + 1;
    }

    for i in 0..app_count {
        let eo = 44 + i * stride;
        if eo + 12 > str_start {
            break;
        }
        let app_id = u32::from_le_bytes([buf[eo], buf[eo + 1], buf[eo + 2], buf[eo + 3]]);
        let vdf_off = u32::from_le_bytes([buf[eo + 4], buf[eo + 5], buf[eo + 6], buf[eo + 7]]) as usize;
        let vdf_len = u32::from_le_bytes([buf[eo + 8], buf[eo + 9], buf[eo + 10], buf[eo + 11]]) as usize;
        if app_id == 0 || vdf_len <= 20 {
            continue;
        }
        let start = data_start.saturating_add(vdf_off).saturating_add(20);
        let end = data_start.saturating_add(vdf_off).saturating_add(vdf_len).min(buf.len());
        if start >= end {
            continue;
        }
        let mut name = String::new();
        let mut app_type = String::new();
        walk_v42_vdf_common(buf, start, end, 0, false, &strings, &mut name, &mut app_type);
        if !name.is_empty() && app_type.eq_ignore_ascii_case("game") {
            games.entry(app_id).or_insert(name);
        }
    }
    true
}

fn scan_appinfo_bytes_for_games(
    buf: &[u8],
    games: &mut std::collections::HashMap<u32, String>,
) {
    // Primary lossless parser for Steam V42 sharded appinfo_XX.vdf (100% accurate, zero missed games)
    if parse_v42_appinfo_shard(buf, games) {
        return;
    }
    // Legacy single-file appinfo.vdf fallback (magic 0x07564429 with string table at end)
    if buf.len() >= 16 {
        let magic = u32::from_le_bytes([buf[0], buf[1], buf[2], buf[3]]);
        if magic == 0x07564429 {
            let st_off = u64::from_le_bytes([
                buf[8], buf[9], buf[10], buf[11], buf[12], buf[13], buf[14], buf[15],
            ]) as usize;
            if st_off > 16 && st_off + 4 < buf.len() {
                let st_cnt = u32::from_le_bytes([buf[st_off], buf[st_off + 1], buf[st_off + 2], buf[st_off + 3]]) as usize;
                let mut strings: Vec<String> = Vec::with_capacity(st_cnt.min(65536));
                let mut sp = st_off + 4;
                for _ in 0..st_cnt {
                    if sp >= buf.len() { break; }
                    let Some(z_rel) = buf[sp..].iter().position(|&b| b == 0) else { break; };
                    strings.push(String::from_utf8_lossy(&buf[sp..sp + z_rel]).to_string());
                    sp += z_rel + 1;
                }
                let mut off = 16usize;
                while off + 68 < st_off {
                    let app_id = u32::from_le_bytes([buf[off], buf[off + 1], buf[off + 2], buf[off + 3]]);
                    if app_id == 0 { break; }
                    let size = u32::from_le_bytes([buf[off + 4], buf[off + 5], buf[off + 6], buf[off + 7]]) as usize;
                    let rec_end = (off + 8 + size).min(st_off);
                    if off + 68 < rec_end {
                        let mut name = String::new();
                        let mut app_type = String::new();
                        walk_v42_vdf_common(buf, off + 68, rec_end, 0, false, &strings, &mut name, &mut app_type);
                        if !name.is_empty() && app_type.eq_ignore_ascii_case("game") {
                            games.entry(app_id).or_insert(name);
                        }
                    }
                    off = rec_end;
                }
                return;
            }
        }
    }
}

fn read_steam_owned_library_rs() -> Vec<serde_json::Value> {
    let prog_x86 =
        std::env::var("ProgramFiles(x86)").unwrap_or_else(|_| r"C:\Program Files (x86)".to_string());
    let steam_root = PathBuf::from(format!(r"{prog_x86}\Steam"));
    if !steam_root.is_dir() {
        return Vec::new();
    }

    let playtime_map = read_steam_playtime_map(&steam_root);

    // 1. Collect installed apps from all library folders
    let mut installed_map: std::collections::HashMap<u32, (String, u64)> =
        std::collections::HashMap::new();
    let mut libs = vec![steam_root.clone()];
    let vdf = steam_root.join("steamapps").join("libraryfolders.vdf");
    if let Ok(txt) = fs::read_to_string(&vdf) {
        for line in txt.lines() {
            if line.contains("\"path\"") {
                let parts: Vec<&str> = line.split('"').collect();
                if parts.len() >= 4 {
                    let p = PathBuf::from(parts[3].replace("\\\\", "\\"));
                    if p.is_dir() && !libs.contains(&p) {
                        libs.push(p);
                    }
                }
            }
        }
    }
    for lib in libs {
        let Ok(rd) = fs::read_dir(lib.join("steamapps")) else {
            continue;
        };
        for ent in rd.flatten() {
            let p = ent.path();
            let fname = p.file_name().and_then(|s| s.to_str()).unwrap_or("");
            if !fname.starts_with("appmanifest_") || !fname.ends_with(".acf") {
                continue;
            }
            let Ok(txt) = fs::read_to_string(&p) else {
                continue;
            };
            let mut app_id: u32 = 0;
            let mut title = String::new();
            let mut size: u64 = 0;
            for line in txt.lines() {
                let parts: Vec<&str> = line.split('"').collect();
                if parts.len() >= 4 {
                    match parts[1] {
                        "appid" => app_id = parts[3].parse().unwrap_or(0),
                        "name" => title = parts[3].to_string(),
                        "SizeOnDisk" => size = parts[3].parse().unwrap_or(0),
                        _ => {}
                    }
                }
            }
            if app_id > 0 && !title.is_empty() {
                installed_map.insert(app_id, (title, size));
            }
        }
    }

    // 2. Scan Steam local appinfo shards (appcache/appinfo/appinfo_*.vdf) or legacy appinfo.vdf
    let mut games: std::collections::HashMap<u32, String> = std::collections::HashMap::new();
    let shards_dir = steam_root.join("appcache").join("appinfo");
    if shards_dir.is_dir() {
        if let Ok(rd) = fs::read_dir(&shards_dir) {
            for ent in rd.flatten() {
                let p = ent.path();
                if p.extension().and_then(|s| s.to_str()).map(|s| s.eq_ignore_ascii_case("vdf")).unwrap_or(false) {
                    if let Ok(buf) = fs::read(&p) {
                        scan_appinfo_bytes_for_games(&buf, &mut games);
                    }
                }
            }
        }
    } else {
        let single = steam_root.join("appcache").join("appinfo.vdf");
        if let Ok(buf) = fs::read(&single) {
            scan_appinfo_bytes_for_games(&buf, &mut games);
        }
    }

    // Ensure every installed game is present
    for (aid, (t, _)) in &installed_map {
        games.entry(*aid).or_insert_with(|| t.clone());
    }

    let mut list: Vec<(String, u32, String, bool, u64, u64, u64)> = Vec::new();
    for (aid, title) in games {
        if aid == 228980
            || title.contains("Proton ")
            || title.contains("Steam Linux Runtime")
            || title.contains("Steamworks Common")
        {
            continue;
        }
        let aid_str = aid.to_string();
        let (pt_sec, last_ms) = playtime_map.get(&aid_str).copied().unwrap_or((0, 0));
        let (installed, size) = match installed_map.get(&aid) {
            Some((_, sz)) => (true, *sz),
            None => (false, 0),
        };
        list.push((title.to_lowercase(), aid, title, installed, pt_sec, last_ms, size));
    }
    list.sort_by(|a, b| a.0.cmp(&b.0));

    list.into_iter()
        .map(|(_, aid, title, installed, pt_sec, last_ms, size)| {
            serde_json::json!({
                "appId": aid.to_string(),
                "title": title,
                "installed": installed,
                "playtimeSec": pt_sec,
                "lastPlayedAt": last_ms,
                "size": size
            })
        })
        .collect()
}

fn describe_steam_state_flags(flags: u32) -> &'static str {
    if flags == 4 {
        return "installed";
    }
    if (flags & 512) != 0 {
        return "paused";
    }
    if (flags & 1024) != 0 {
        return "downloading";
    }
    if (flags & 2048) != 0 {
        return "staging";
    }
    if (flags & 65536) != 0 {
        return "preallocating";
    }
    if (flags & 131072) != 0 {
        return "validating";
    }
    if (flags & 256) != 0 {
        return "committing";
    }
    if (flags & 2) != 0 {
        return "queued";
    }
    "updating"
}

#[tauri::command]
fn station_steam_downloads(watch_app_ids: Option<Vec<String>>) -> serde_json::Value {
    let prog_x86 =
        std::env::var("ProgramFiles(x86)").unwrap_or_else(|_| r"C:\Program Files (x86)".to_string());
    let steam_root = PathBuf::from(format!(r"{prog_x86}\Steam"));
    if !steam_root.is_dir() {
        return serde_json::json!({ "ok": true, "items": [] });
    }
    let watch_set: HashSet<String> = watch_app_ids.unwrap_or_default().into_iter().collect();

    let mut libs = vec![steam_root.clone()];
    let vdf = steam_root.join("steamapps").join("libraryfolders.vdf");
    if let Ok(txt) = fs::read_to_string(&vdf) {
        for line in txt.lines() {
            if line.contains("\"path\"") {
                let parts: Vec<&str> = line.split('"').collect();
                if parts.len() >= 4 {
                    let p = PathBuf::from(parts[3].replace("\\\\", "\\"));
                    if p.is_dir() && !libs.contains(&p) {
                        libs.push(p);
                    }
                }
            }
        }
    }

    let mut items = Vec::new();
    for lib in libs {
        let Ok(rd) = fs::read_dir(lib.join("steamapps")) else {
            continue;
        };
        for ent in rd.flatten() {
            let p = ent.path();
            let fname = p.file_name().and_then(|s| s.to_str()).unwrap_or("");
            if !fname.starts_with("appmanifest_") || !fname.ends_with(".acf") {
                continue;
            }
            let Ok(txt) = fs::read_to_string(&p) else {
                continue;
            };
            let mut app_id = String::new();
            let mut title = String::new();
            let mut state_flags: u32 = 4;
            let mut bytes_to_dl: u64 = 0;
            let mut bytes_dl: u64 = 0;
            let mut bytes_to_stage: u64 = 0;
            let mut bytes_staged: u64 = 0;
            let mut size_on_disk: u64 = 0;
            for line in txt.lines() {
                let parts: Vec<&str> = line.split('"').collect();
                if parts.len() >= 4 {
                    match parts[1] {
                        "appid" => app_id = parts[3].to_string(),
                        "name" => title = parts[3].to_string(),
                        "StateFlags" => state_flags = parts[3].parse().unwrap_or(4),
                        "BytesToDownload" => bytes_to_dl = parts[3].parse().unwrap_or(0),
                        "BytesDownloaded" => bytes_dl = parts[3].parse().unwrap_or(0),
                        "BytesToStage" => bytes_to_stage = parts[3].parse().unwrap_or(0),
                        "BytesStaged" => bytes_staged = parts[3].parse().unwrap_or(0),
                        "SizeOnDisk" => size_on_disk = parts[3].parse().unwrap_or(0),
                        _ => {}
                    }
                }
            }
            if app_id.is_empty() || title.is_empty() {
                continue;
            }
            let is_active = state_flags != 4;
            let is_watched = watch_set.contains(&app_id);
            if !is_active && !is_watched {
                continue;
            }
            items.push(serde_json::json!({
                "appId": app_id,
                "title": title,
                "stateFlags": state_flags,
                "state": describe_steam_state_flags(state_flags),
                "installed": state_flags == 4,
                "bytesDownloaded": bytes_dl,
                "bytesToDownload": bytes_to_dl,
                "bytesStaged": bytes_staged,
                "bytesToStage": bytes_to_stage,
                "sizeOnDisk": size_on_disk
            }));
        }
    }
    serde_json::json!({ "ok": true, "items": items })
}

#[tauri::command]
fn station_steam_library() -> serde_json::Value {
    let games = read_steam_owned_library_rs();
    serde_json::json!({ "ok": true, "games": games })
}

#[tauri::command]
fn station_steam_playtime() -> serde_json::Value {
    let prog_x86 =
        std::env::var("ProgramFiles(x86)").unwrap_or_else(|_| r"C:\Program Files (x86)".to_string());
    let steam_root = PathBuf::from(format!(r"{prog_x86}\Steam"));
    let map = read_steam_playtime_map(&steam_root);
    let mut obj = serde_json::Map::new();
    for (k, (sec, last_ms)) in map {
        if sec > 0 || last_ms > 0 {
            obj.insert(k, serde_json::json!({ "sec": sec, "lastPlayedMs": last_ms }));
        }
    }
    serde_json::json!({ "ok": true, "playtime": obj })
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
    let mut steam_games = Vec::new();
    let mut steam_dirs: HashSet<String> = HashSet::new();
    if include_steam {
        collect_steam_games_rs(&mut steam_games);
        for g in &steam_games {
            if let Some(p) = g.get("path").and_then(|v| v.as_str()) {
                steam_dirs.insert(p.to_lowercase());
            }
            if let Some(t) = g.get("title").and_then(|v| v.as_str()) {
                steam_dirs.insert(format!("title:{}", t.to_lowercase()));
            }
        }
    }
    if include_steam {
        games.retain(|g| {
            let sys = g.get("system").and_then(|v| v.as_str()).unwrap_or("");
            if sys != "pc" {
                return true;
            }
            let title_low = g.get("title").and_then(|v| v.as_str()).unwrap_or("").to_lowercase();
            !steam_dirs.contains(&format!("title:{title_low}"))
        });
        games.extend(steam_games);
    }
    serde_json::json!({ "ok": true, "games": games })
}

fn resolve_ps2_rom_path_rs(raw: &str) -> String {
    if raw.trim().is_empty() {
        return String::new();
    }
    let mut cur = raw.to_string();
    if !Path::new(&cur).is_file() {
        for ext in ["chd", "iso", "cso", "bin", "gz"] {
            let cand = Path::new(&cur).with_extension(ext);
            if cand.is_file() {
                cur = cand.to_string_lossy().to_string();
                break;
            }
        }
    }
    if Path::new(&cur).is_file() {
        let is_chd_magic = {
            if let Ok(mut f) = fs::File::open(&cur) {
                let mut magic = [0u8; 8];
                std::io::Read::read(&mut f, &mut magic).unwrap_or(0) >= 8 && &magic == b"MComprHD"
            } else {
                false
            }
        };
        if is_chd_magic {
            let p = Path::new(&cur);
            if p.extension().and_then(|e| e.to_str()).map(|s| !s.eq_ignore_ascii_case("chd")).unwrap_or(true) {
                let fixed = p.with_extension("chd");
                if fixed.is_file() {
                    cur = fixed.to_string_lossy().to_string();
                } else if fs::rename(p, &fixed).is_ok() {
                    cur = fixed.to_string_lossy().to_string();
                }
            }
        }
    }
    cur
}

#[cfg(not(windows))]
fn split_cmdline_args(input: &str) -> Vec<String> {
    let mut args = Vec::new();
    let mut cur = String::new();
    let mut quote: Option<char> = None;
    let mut chars = input.chars().peekable();
    while let Some(ch) = chars.next() {
        match quote {
            Some(q) if ch == q => quote = None,
            Some(_) => cur.push(ch),
            None if ch == '"' || ch == '\'' => quote = Some(ch),
            None if ch.is_whitespace() => {
                if !cur.is_empty() {
                    args.push(std::mem::take(&mut cur));
                }
            }
            None => cur.push(ch),
        }
    }
    if !cur.is_empty() {
        args.push(cur);
    }
    args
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
    let mut exe = payload.get("exe").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let core = payload.get("core").and_then(|v| v.as_str()).unwrap_or("");
    let mut args_tpl = payload.get("args").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let mut rom = payload.get("rom").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let steam_id = payload.get("steamAppId").and_then(|v| v.as_str()).unwrap_or("");

    // Resolve stale .iso -> .chd sibling paths & fix misnamed PS2 CHD files (PCSX2 drops to BIOS browser if ext != .chd!)
    if system.eq_ignore_ascii_case("ps2") && !rom.is_empty() {
        rom = resolve_ps2_rom_path_rs(&rom);
        if !Path::new(&rom).is_file() {
            return serde_json::json!({ "ok": false, "error": format!("PS2 game file not found on disk: {rom}") });
        }
    }

    // Auto-resolve managed PC-only cores (PCSX2 / Xemu) if exe is empty
    if exe.is_empty() && system.eq_ignore_ascii_case("ps2") {
        let root = pc_cores_root_rs();
        let pcsx2_dir = root.join("pcsx2");
        let found = find_file_by_ext_rs(&pcsx2_dir, &[".exe"], &["pcsx2"], 0);
        if !found.is_empty() && Path::new(&found).is_file() {
            let exe_parent = Path::new(&found).parent().unwrap_or(&pcsx2_dir);
            ensure_pcsx2_ini_rs(exe_parent, &pcsx2_dir.join("bios"), false);
            exe = found;
            if args_tpl.is_empty() || args_tpl.contains("-bigpicture") || !args_tpl.contains("-fastboot") {
                args_tpl = "-batch -fastboot -fullscreen -- \"{rom}\"".to_string();
            }
        }
    } else if system.eq_ignore_ascii_case("ps2") && !exe.is_empty() {
        if args_tpl.is_empty() || args_tpl.contains("-bigpicture") || !args_tpl.contains("-fastboot") {
            args_tpl = "-batch -fastboot -fullscreen -- \"{rom}\"".to_string();
        }
    } else if exe.is_empty() && system.eq_ignore_ascii_case("xbox") {
        let root = pc_cores_root_rs();
        let xemu_dir = root.join("xemu");
        let found = find_file_by_ext_rs(&xemu_dir, &[".exe"], &["xemu"], 0);
        if !found.is_empty() && Path::new(&found).is_file() {
            let bios_dir = xemu_dir.join("bios");
            let mcpx = find_file_by_ext_rs(&bios_dir, &[".bin"], &["mcpx", "bootrom"], 0);
            let flash = find_file_by_ext_rs(&bios_dir, &[".bin"], &["complex", "flash", "4627", "bios"], 0);
            ensure_xemu_toml_rs(&xemu_dir, &mcpx, &flash);
            let toml = xemu_dir.join("xemu.toml");
            exe = found;
            if args_tpl.is_empty() {
                args_tpl = format!("-config_path \"{}\" -full-screen -dvd_path \"{{rom}}\"", toml.to_string_lossy());
            }
        }
    }

    if !steam_id.is_empty() || rom.starts_with("steam://") {
        let mut uri = if rom.starts_with("steam://") {
            rom.to_string()
        } else {
            format!("steam://rungameid/{steam_id}")
        };
        // Extract numeric appId from steam://install/<id> or steam://rungameid/<id> when steamAppId wasn't passed
        let resolved_steam_id: String = if !steam_id.is_empty() {
            steam_id.to_string()
        } else {
            uri.split('/')
                .last()
                .unwrap_or("")
                .chars()
                .take_while(|c| c.is_ascii_digit())
                .collect()
        };
        let is_install_uri = uri.to_lowercase().starts_with("steam://install/");
        let mut already_queued = false;
        let mut needs_confirm = is_install_uri;

        #[cfg(windows)]
        let steam_root = {
            let prog_x86 =
                std::env::var("ProgramFiles(x86)").unwrap_or_else(|_| r"C:\Program Files (x86)".to_string());
            PathBuf::from(format!(r"{prog_x86}\Steam"))
        };
        #[cfg(not(windows))]
        let steam_root = {
            let home = std::env::var("HOME").unwrap_or_default();
            let p1 = PathBuf::from(&home).join(".local/share/Steam");
            if p1.is_dir() { p1 } else { PathBuf::from(&home).join(".steam/steam") }
        };

        // Check ALL Steam library folders from libraryfolders.vdf (C:, D:, E:, etc.)!
        if is_install_uri && !resolved_steam_id.is_empty() {
            let mut libs = vec![steam_root.clone()];
            if let Ok(vdf) = fs::read_to_string(steam_root.join("steamapps").join("libraryfolders.vdf")) {
                for line in vdf.lines() {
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
            for lib in libs {
                let acf = lib.join("steamapps").join(format!("appmanifest_{resolved_steam_id}.acf"));
                if let Ok(raw) = fs::read_to_string(&acf) {
                    if raw.contains("\"StateFlags\"\t\t\"4\"") || raw.contains("\"StateFlags\" \"4\"") {
                        // Already fully installed on this drive -> launch directly with zero install dialog!
                        uri = format!("steam://rungameid/{resolved_steam_id}");
                        needs_confirm = false;
                        break;
                    } else {
                        // Already downloading/queued/staging in Steam -> avoid popping a duplicate install prompt!
                        already_queued = true;
                        needs_confirm = false;
                        break;
                    }
                }
            }
        }
        if let Ok(mut g) = st.active.lock() {
            g.game_id = game_id.clone();
            g.title = title.clone();
            g.system = system.clone();
            g.exe_dir = String::new();
            g.steam_app_id = resolved_steam_id.clone();
            g.start_epoch = unix_now_secs();
        }
        if !already_queued {
            #[cfg(windows)]
            {
                let steam_exe = steam_root.join("steam.exe");
                if steam_exe.is_file() {
                    let mut cmd = Command::new(&steam_exe);
                    if uri.to_lowercase().starts_with("steam://install/") {
                        cmd.arg("-silent");
                    }
                    let _ = cmd.arg(&uri).no_window().spawn();
                } else {
                    let _ = Command::new("cmd")
                        .args(["/C", "start", "", &uri])
                        .no_window()
                        .spawn();
                }
            }
            #[cfg(not(windows))]
            {
                let launched = Command::new("steam").arg(&uri).spawn().is_ok();
                if !launched {
                    let _ = Command::new("xdg-open").arg(&uri).spawn();
                }
            }
        }
        if !title.is_empty() {
            send_discord_activity(&rpc, &format!("Playing {title}"), "Steam · mrtcade Station", unix_now_secs());
        }
        return serde_json::json!({
            "ok": true,
            "detached": true,
            "alreadyQueued": already_queued,
            "needsSteamConfirm": needs_confirm,
            "steamAppId": resolved_steam_id,
        });
    }

    let rom = rom.as_str();
    let rom_low = rom.to_lowercase();
    let rom_is_exec = system.eq_ignore_ascii_case("pc")
        || rom_low.ends_with(".exe")
        || rom_low.ends_with(".bat")
        || rom_low.ends_with(".cmd");

    let child_res = if exe.is_empty() && rom_is_exec && !rom.is_empty() && Path::new(rom).is_file() {
        let mut cmd = Command::new(rom);
        if let Some(dir) = Path::new(rom).parent() {
            cmd.current_dir(dir);
        }
        cmd.spawn()
    } else {
        if exe.is_empty() || !Path::new(&exe).is_file() {
            return serde_json::json!({ "ok": false, "error": "Emulator executable not found. Install PCSX2/Xemu in Settings -> Station -> PC-Only Netplay Cores or configure its path." });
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
        let mut cmd = Command::new(&exe);
        #[cfg(windows)]
        {
            cmd.raw_arg(&final_args);
        }
        #[cfg(not(windows))]
        {
            for arg in split_cmdline_args(&final_args) {
                cmd.arg(arg);
            }
        }
        if let Some(dir) = Path::new(&exe).parent() {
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
                g.exe_dir = if !rom.is_empty() && Path::new(rom).is_file() {
                    Path::new(rom).parent().map(|p| p.to_string_lossy().to_string()).unwrap_or_default()
                } else if !exe.is_empty() {
                    Path::new(&exe).parent().map(|p| p.to_string_lossy().to_string()).unwrap_or_default()
                } else {
                    String::new()
                };
                g.steam_app_id = steam_id.to_string();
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
    let (mut child_opt, exe_dir, steam_id) = if let Ok(mut g) = st.active.lock() {
        (g.child.take(), g.exe_dir.clone(), g.steam_app_id.clone())
    } else {
        (None, String::new(), String::new())
    };
    let mut killed = false;
    if let Some(mut c) = child_opt.take() {
        #[cfg(windows)]
        {
            let pid = c.id();
            let _ = Command::new("taskkill")
                .args(["/T", "/F", "/PID", &pid.to_string()])
                .no_window()
                .output();
        }
        if c.kill().is_ok() {
            killed = true;
        }
    }
    #[cfg(not(windows))]
    let _ = (&exe_dir, &steam_id);
    #[cfg(windows)]
    {
        let mut target_dirs: Vec<String> = Vec::new();
        if !exe_dir.is_empty() {
            target_dirs.push(exe_dir);
        }
        if !steam_id.is_empty() {
            let prog_x86 = std::env::var("ProgramFiles(x86)").unwrap_or_else(|_| r"C:\Program Files (x86)".to_string());
            let steam_root = PathBuf::from(format!(r"{prog_x86}\Steam"));
            let mut libs = vec![steam_root.clone()];
            if let Ok(vdf) = fs::read_to_string(steam_root.join("steamapps").join("libraryfolders.vdf")) {
                for line in vdf.lines() {
                    let t = line.trim();
                    if t.starts_with("\"path\"") {
                        let parts: Vec<&str> = t.split('"').collect();
                        if parts.len() >= 4 {
                            libs.push(PathBuf::from(parts[3].replace("\\\\", "\\")));
                        }
                    }
                }
            }
            for lib in libs {
                let acf = lib.join("steamapps").join(format!("appmanifest_{steam_id}.acf"));
                if let Ok(txt) = fs::read_to_string(&acf) {
                    for line in txt.lines() {
                        let t = line.trim();
                        if t.starts_with("\"installdir\"") {
                            let parts: Vec<&str> = t.split('"').collect();
                            if parts.len() >= 4 {
                                let full = lib.join("steamapps").join("common").join(parts[3]);
                                if full.is_dir() {
                                    target_dirs.push(full.to_string_lossy().to_string());
                                }
                            }
                        }
                    }
                }
            }
        }
        for dir in target_dirs {
            let safe_dir = dir.replace('\'', "''").trim_end_matches('\\').to_string();
            if safe_dir.len() < 4 { continue; }
            let ps = format!(
                "$p = '{safe_dir}\\'; Get-Process | Where-Object {{ $_.Path -and $_.Path.StartsWith($p, [System.StringComparison]::OrdinalIgnoreCase) }} | ForEach-Object {{ Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue; Write-Output $_.Id }}"
            );
            if let Ok(out) = Command::new("powershell")
                .args(["-NoProfile", "-Command", &ps])
                .no_window()
                .output()
            {
                if !String::from_utf8_lossy(&out.stdout).trim().is_empty() {
                    killed = true;
                }
            }
        }
        // Safe fallback: close active non-system foreground window (e.g. manually launched game)
        if !killed {
            let ps = r#"
Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class FgKill { [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid); [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr w, IntPtr l); }'
$h = [FgKill]::GetForegroundWindow()
$pidOut = 0
[FgKill]::GetWindowThreadProcessId($h, [ref]$pidOut) | Out-Null
if ($pidOut -gt 0) {
  $proc = Get-Process -Id $pidOut -ErrorAction SilentlyContinue
  $n = if ($proc) { $proc.ProcessName.ToLower() } else { '' }
  $skip = @('explorer','msedge','chrome','firefox','svchost','dwm','searchhost','mrtcade','mrtcade-desktop','mrtcade-beta','mrtcade-rust')
  if ($n -and -not ($skip -contains $n) -and -not $n.StartsWith('mrtcade')) {
    [FgKill]::PostMessage($h, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null
    Start-Sleep -Milliseconds 250
    if ($proc -and -not $proc.HasExited) { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue }
    Write-Output 'KILLED'
  }
}
"#;
            if let Ok(out) = Command::new("powershell")
                .args(["-NoProfile", "-Command", ps])
                .no_window()
                .output()
            {
                if String::from_utf8_lossy(&out.stdout).contains("KILLED") {
                    killed = true;
                }
            }
        }
    }
    killed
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

#[cfg(windows)]
#[link(name = "user32")]
extern "system" {
    fn SetCursorPos(x: i32, y: i32) -> i32;
    fn GetSystemMetrics(n_index: i32) -> i32;
    fn MapVirtualKeyW(u_code: u32, u_map_type: u32) -> u32;
    fn GetDC(hwnd: *mut std::ffi::c_void) -> *mut std::ffi::c_void;
    fn ReleaseDC(hwnd: *mut std::ffi::c_void, hdc: *mut std::ffi::c_void) -> i32;
    fn SendInput(c_inputs: u32, p_inputs: *const WinInputRaw, cb_size: i32) -> u32;
}

#[cfg(windows)]
#[link(name = "gdi32")]
extern "system" {
    fn GetDeviceCaps(hdc: *mut std::ffi::c_void, index: i32) -> i32;
    fn CreateCompatibleDC(hdc: *mut std::ffi::c_void) -> *mut std::ffi::c_void;
    fn CreateCompatibleBitmap(hdc: *mut std::ffi::c_void, cx: i32, cy: i32) -> *mut std::ffi::c_void;
    fn SelectObject(hdc: *mut std::ffi::c_void, h: *mut std::ffi::c_void) -> *mut std::ffi::c_void;
    fn SetStretchBltMode(hdc: *mut std::ffi::c_void, mode: i32) -> i32;
    fn StretchBlt(
        hdc_dest: *mut std::ffi::c_void,
        x_dest: i32,
        y_dest: i32,
        w_dest: i32,
        h_dest: i32,
        hdc_src: *mut std::ffi::c_void,
        x_src: i32,
        y_src: i32,
        w_src: i32,
        h_src: i32,
        rop: u32,
    ) -> i32;
    fn DeleteObject(ho: *mut std::ffi::c_void) -> i32;
    fn DeleteDC(hdc: *mut std::ffi::c_void) -> i32;
}

#[cfg(windows)]
#[link(name = "gdiplus")]
extern "system" {
    fn GdiplusStartup(token: *mut usize, input: *const GdiplusStartupInput, output: *mut std::ffi::c_void) -> i32;
    fn GdipCreateBitmapFromHBITMAP(hbm: *mut std::ffi::c_void, hpal: *mut std::ffi::c_void, bitmap: *mut *mut std::ffi::c_void) -> i32;
    fn GdipCreateBitmapFromScan0(
        width: i32,
        height: i32,
        stride: i32,
        format: i32,
        scan0: *mut u8,
        bitmap: *mut *mut std::ffi::c_void,
    ) -> i32;
    fn GdipSaveImageToStream(
        image: *mut std::ffi::c_void,
        stream: *mut std::ffi::c_void,
        clsid_encoder: *const ComGuid,
        encoder_params: *const GdipEncoderParameters,
    ) -> i32;
    fn GdipDisposeImage(image: *mut std::ffi::c_void) -> i32;
}

#[cfg(windows)]
#[link(name = "ole32")]
extern "system" {
    fn CoInitializeEx(pv_reserved: *mut std::ffi::c_void, dw_co_init: u32) -> i32;
    fn CoCreateInstance(
        rclsid: *const ComGuid,
        p_unk_outer: *mut std::ffi::c_void,
        dw_cls_context: u32,
        riid: *const ComGuid,
        ppv: *mut *mut std::ffi::c_void,
    ) -> i32;
    fn CoTaskMemFree(pv: *mut std::ffi::c_void);
    fn CreateStreamOnHGlobal(hglobal: *mut std::ffi::c_void, f_delete_on_release: i32, ppstm: *mut *mut std::ffi::c_void) -> i32;
    fn GetHGlobalFromStream(pstm: *mut std::ffi::c_void, phglobal: *mut *mut std::ffi::c_void) -> i32;
}

#[cfg(windows)]
#[link(name = "kernel32")]
extern "system" {
    fn GlobalLock(hmem: *mut std::ffi::c_void) -> *mut u8;
    fn GlobalUnlock(hmem: *mut std::ffi::c_void) -> i32;
    fn GlobalSize(hmem: *mut std::ffi::c_void) -> usize;
    fn LoadLibraryA(lp_lib_file_name: *const u8) -> *mut std::ffi::c_void;
    fn GetProcAddress(h_module: *mut std::ffi::c_void, lp_proc_name: *const std::os::raw::c_char) -> *mut std::ffi::c_void;
    fn DeviceIoControl(
        h_device: *mut std::ffi::c_void,
        dw_io_control_code: u32,
        lp_in_buffer: *const u8,
        n_in_buffer_size: u32,
        lp_out_buffer: *mut u8,
        n_out_buffer_size: u32,
        lp_bytes_returned: *mut u32,
        lp_overlapped: *mut std::ffi::c_void,
    ) -> i32;
}

#[cfg(windows)]
struct VigemStateRs {
    handle: usize,
    serial: u32,
    target_type: u32, // 0 = Xbox360Wired, 2 = DualShock4Wired
}

#[cfg(windows)]
static VIGEM_STATE: std::sync::OnceLock<Mutex<VigemStateRs>> = std::sync::OnceLock::new();

#[cfg(windows)]
fn vigem_lock() -> &'static Mutex<VigemStateRs> {
    VIGEM_STATE.get_or_init(|| Mutex::new(VigemStateRs { handle: 0, serial: 0, target_type: 99 }))
}

#[cfg(windows)]
fn find_vigem_device_path_rs() -> Option<Vec<u16>> {
    unsafe {
        let guid = WinGuid {
            data1: 0x96E42B22,
            data2: 0xF5E9,
            data3: 0x42F8,
            data4: [0xB0, 0x43, 0xED, 0x0F, 0x93, 0x2F, 0x01, 0x4F],
        };
        let dev_info = SetupDiGetClassDevsW(&guid, std::ptr::null(), std::ptr::null_mut(), 0x12);
        if dev_info.is_null() || dev_info == (-1isize as *mut std::ffi::c_void) {
            return None;
        }
        let mut if_data = SpDeviceInterfaceData {
            cb_size: std::mem::size_of::<SpDeviceInterfaceData>() as u32,
            interface_class_guid: WinGuid { data1: 0, data2: 0, data3: 0, data4: [0; 8] },
            flags: 0,
            reserved: 0,
        };
        let mut out_path: Option<Vec<u16>> = None;
        if SetupDiEnumDeviceInterfaces(dev_info, std::ptr::null_mut(), &guid, 0, &mut if_data) != 0 {
            let mut req_size: u32 = 0;
            SetupDiGetDeviceInterfaceDetailW(dev_info, &mut if_data, std::ptr::null_mut(), 0, &mut req_size, std::ptr::null_mut());
            if req_size > 8 && req_size < 4096 {
                let mut buf = vec![0u8; req_size as usize];
                let cb: u32 = if std::mem::size_of::<usize>() == 8 { 8 } else { 6 };
                buf[0..4].copy_from_slice(&cb.to_le_bytes());
                let mut dummy: u32 = 0;
                if SetupDiGetDeviceInterfaceDetailW(dev_info, &mut if_data, buf.as_mut_ptr(), req_size, &mut dummy, std::ptr::null_mut()) != 0 {
                    let u16_slice = std::slice::from_raw_parts(buf.as_ptr().add(4) as *const u16, (req_size as usize - 4) / 2);
                    let end = u16_slice.iter().position(|&c| c == 0).unwrap_or(u16_slice.len());
                    let mut p = u16_slice[..end].to_vec();
                    p.push(0);
                    out_path = Some(p);
                }
            }
        }
        SetupDiDestroyDeviceInfoList(dev_info);
        out_path
    }
}

#[cfg(windows)]
fn vigem_ensure_plugged_rs(target_type: u32) -> bool {
    let Ok(mut g) = vigem_lock().lock() else { return false; };
    if g.handle != 0 && g.serial != 0 {
        if g.target_type == target_type { return true; }
        unsafe {
            let h = g.handle as *mut std::ffi::c_void;
            let mut unplug = [0u8; 8];
            unplug[0..4].copy_from_slice(&8u32.to_le_bytes());
            unplug[4..8].copy_from_slice(&g.serial.to_le_bytes());
            let mut ret: u32 = 0;
            let _ = DeviceIoControl(h, 0x002AA008, unplug.as_ptr(), 8, std::ptr::null_mut(), 0, &mut ret, std::ptr::null_mut());
            CloseHandle(h);
        }
        g.handle = 0;
        g.serial = 0;
        g.target_type = 99;
    }
    let Some(path_u16) = find_vigem_device_path_rs() else { return false; };
    unsafe {
        let h = CreateFileW(path_u16.as_ptr(), 0xC0000000, 3, std::ptr::null_mut(), 3, 0x80, std::ptr::null_mut());
        if h.is_null() || h == (-1isize as *mut std::ffi::c_void) { return false; }
        let mut ret: u32 = 0;
        let mut ver = [0u8; 8];
        ver[0..4].copy_from_slice(&8u32.to_le_bytes());
        ver[4..8].copy_from_slice(&1u32.to_le_bytes());
        if DeviceIoControl(h, 0x002AA00C, ver.as_ptr(), 8, std::ptr::null_mut(), 0, &mut ret, std::ptr::null_mut()) == 0 {
            CloseHandle(h);
            return false;
        }
        let vid: u16 = if target_type == 2 { 0x054C } else { 0x045E };
        let pid: u16 = if target_type == 2 { 0x05C4 } else { 0x028E };
        for serial in 1u32..=4 {
            let mut plug = [0u8; 16];
            plug[0..4].copy_from_slice(&16u32.to_le_bytes());
            plug[4..8].copy_from_slice(&serial.to_le_bytes());
            plug[8..12].copy_from_slice(&target_type.to_le_bytes());
            plug[12..14].copy_from_slice(&vid.to_le_bytes());
            plug[14..16].copy_from_slice(&pid.to_le_bytes());
            if DeviceIoControl(h, 0x002AA004, plug.as_ptr(), 16, std::ptr::null_mut(), 0, &mut ret, std::ptr::null_mut()) != 0 {
                let mut wait = [0u8; 8];
                wait[0..4].copy_from_slice(&8u32.to_le_bytes());
                wait[4..8].copy_from_slice(&serial.to_le_bytes());
                let _ = DeviceIoControl(h, 0x002AA010, wait.as_ptr(), 8, std::ptr::null_mut(), 0, &mut ret, std::ptr::null_mut());
                g.handle = h as usize;
                g.serial = serial;
                g.target_type = target_type;
                return true;
            }
        }
        CloseHandle(h);
        false
    }
}

#[cfg(windows)]
fn vigem_submit_x360_rs(buttons: u16, lt: u8, rt: u8, lx: i16, ly: i16, rx: i16, ry: i16) -> bool {
    if !vigem_ensure_plugged_rs(0) { return false; }
    let Ok(g) = vigem_lock().lock() else { return false; };
    if g.handle == 0 || g.serial == 0 { return false; }
    unsafe {
        let mut rep = [0u8; 20];
        rep[0..4].copy_from_slice(&20u32.to_le_bytes());
        rep[4..8].copy_from_slice(&g.serial.to_le_bytes());
        rep[8..10].copy_from_slice(&buttons.to_le_bytes());
        rep[10] = lt;
        rep[11] = rt;
        rep[12..14].copy_from_slice(&lx.to_le_bytes());
        rep[14..16].copy_from_slice(&ly.to_le_bytes());
        rep[16..18].copy_from_slice(&rx.to_le_bytes());
        rep[18..20].copy_from_slice(&ry.to_le_bytes());
        let mut ret: u32 = 0;
        DeviceIoControl(g.handle as *mut std::ffi::c_void, 0x002AA808, rep.as_ptr(), 20, std::ptr::null_mut(), 0, &mut ret, std::ptr::null_mut()) != 0
    }
}

#[cfg(windows)]
fn vigem_submit_ds4_rs(xbtns: u16, lt: u8, rt: u8, lx: i16, ly: i16, rx: i16, ry: i16) -> bool {
    if !vigem_ensure_plugged_rs(2) { return false; }
    let Ok(g) = vigem_lock().lock() else { return false; };
    if g.handle == 0 || g.serial == 0 { return false; }
    let up = (xbtns & 0x0001) != 0;
    let down = (xbtns & 0x0002) != 0;
    let left = (xbtns & 0x0004) != 0;
    let right = (xbtns & 0x0008) != 0;
    let hat: u16 = match (up, right, down, left) {
        (true, true, _, _) => 1,
        (true, _, _, true) => 7,
        (_, true, true, _) => 3,
        (_, _, true, true) => 5,
        (true, _, _, _) => 0,
        (_, true, _, _) => 2,
        (_, _, true, _) => 4,
        (_, _, _, true) => 6,
        _ => 8,
    };
    let mut ds_btns: u16 = hat;
    if (xbtns & 0x4000) != 0 { ds_btns |= 1 << 4; } // Square (X)
    if (xbtns & 0x1000) != 0 { ds_btns |= 1 << 5; } // Cross (A)
    if (xbtns & 0x2000) != 0 { ds_btns |= 1 << 6; } // Circle (B)
    if (xbtns & 0x8000) != 0 { ds_btns |= 1 << 7; } // Triangle (Y)
    if (xbtns & 0x0100) != 0 { ds_btns |= 1 << 8; } // L1
    if (xbtns & 0x0200) != 0 { ds_btns |= 1 << 9; } // R1
    if lt > 64 { ds_btns |= 1 << 10; }              // L2 digital
    if rt > 64 { ds_btns |= 1 << 11; }              // R2 digital
    if (xbtns & 0x0020) != 0 { ds_btns |= 1 << 12; } // Share
    if (xbtns & 0x0010) != 0 { ds_btns |= 1 << 13; } // Options
    if (xbtns & 0x0040) != 0 { ds_btns |= 1 << 14; } // L3
    if (xbtns & 0x0080) != 0 { ds_btns |= 1 << 15; } // R3
    let special: u8 = if (xbtns & 0x0400) != 0 { 1 } else { 0 };
    unsafe {
        let mut rep = [0u8; 28];
        rep[0..4].copy_from_slice(&28u32.to_le_bytes());
        rep[4..8].copy_from_slice(&g.serial.to_le_bytes());
        rep[8] = ((lx as i32 + 32768) >> 8) as u8;
        rep[9] = ((32767 - ly as i32) >> 8) as u8;
        rep[10] = ((rx as i32 + 32768) >> 8) as u8;
        rep[11] = ((32767 - ry as i32) >> 8) as u8;
        rep[12..14].copy_from_slice(&ds_btns.to_le_bytes());
        rep[14] = special;
        rep[15] = lt;
        rep[16] = rt;
        let mut ret: u32 = 0;
        DeviceIoControl(g.handle as *mut std::ffi::c_void, 0x002AA80C, rep.as_ptr(), 28, std::ptr::null_mut(), 0, &mut ret, std::ptr::null_mut()) != 0
    }
}

#[cfg(windows)]
fn vigem_unplug_x360_rs() {
    let Ok(mut g) = vigem_lock().lock() else { return; };
    if g.handle != 0 {
        unsafe {
            let h = g.handle as *mut std::ffi::c_void;
            if g.serial != 0 {
                let mut unplug = [0u8; 8];
                unplug[0..4].copy_from_slice(&8u32.to_le_bytes());
                unplug[4..8].copy_from_slice(&g.serial.to_le_bytes());
                let mut ret: u32 = 0;
                let _ = DeviceIoControl(h, 0x002AA008, unplug.as_ptr(), 8, std::ptr::null_mut(), 0, &mut ret, std::ptr::null_mut());
            }
            CloseHandle(h);
        }
        g.handle = 0;
        g.serial = 0;
        g.target_type = 99;
    }
}

#[tauri::command]
fn remote_pad_status() -> serde_json::Value {
    #[cfg(windows)]
    {
        let inst = find_vigem_device_path_rs().is_some();
        let plugged = vigem_lock().lock().map(|g| g.handle != 0 && g.serial != 0).unwrap_or(false);
        return serde_json::json!({ "vigemInstalled": inst, "plugged": plugged });
    }
    #[cfg(not(windows))]
    {
        serde_json::json!({ "vigemInstalled": false, "plugged": false })
    }
}

#[cfg(windows)]
#[repr(C)]
#[derive(Copy, Clone)]
struct ComGuid {
    d1: u32,
    d2: u16,
    d3: u16,
    d4: [u8; 8],
}

#[cfg(windows)]
#[repr(C)]
struct GdiplusStartupInput {
    gdiplus_version: u32,
    debug_event_callback: usize,
    suppress_background_thread: i32,
    suppress_external_codecs: i32,
}

#[cfg(windows)]
#[repr(C)]
struct GdipEncoderParameter {
    guid: ComGuid,
    number_of_values: u32,
    value_type: u32,
    value: *const u32,
}

#[cfg(windows)]
#[repr(C)]
struct GdipEncoderParameters {
    count: u32,
    parameter: [GdipEncoderParameter; 1],
}

#[cfg(windows)]
#[repr(C)]
#[derive(Copy, Clone)]
struct WinMouseInputRaw {
    dx: i32,
    dy: i32,
    mouse_data: u32,
    dw_flags: u32,
    time: u32,
    dw_extra_info: usize,
}

#[cfg(windows)]
#[repr(C)]
#[derive(Copy, Clone)]
struct WinKeybdInputRaw {
    w_vk: u16,
    w_scan: u16,
    dw_flags: u32,
    time: u32,
    dw_extra_info: usize,
}

#[cfg(windows)]
#[repr(C)]
union WinInputUnionRaw {
    mi: WinMouseInputRaw,
    ki: WinKeybdInputRaw,
}

#[cfg(windows)]
#[repr(C)]
struct WinInputRaw {
    input_type: u32,
    u: WinInputUnionRaw,
}

#[cfg(windows)]
fn is_extended_vk_rs(vk: u8) -> bool {
    matches!(vk, 0x21..=0x28 | 0x2D | 0x2E | 0xA3 | 0xA5 | 0x5B | 0x5C)
}

#[cfg(windows)]
unsafe fn send_hw_key_rs(vk: u8, down: bool) {
    let scan = MapVirtualKeyW(vk as u32, 0) as u16;
    let mut flags = 0x0008u32; // KEYEVENTF_SCANCODE (DirectInput / RawInput / Steam games)
    if is_extended_vk_rs(vk) { flags |= 0x0001; }
    if !down { flags |= 0x0002; }
    let inp = WinInputRaw {
        input_type: 1,
        u: WinInputUnionRaw {
            ki: WinKeybdInputRaw {
                w_vk: vk as u16,
                w_scan: scan,
                dw_flags: flags,
                time: 0,
                dw_extra_info: 0,
            },
        },
    };
    SendInput(1, &inp, std::mem::size_of::<WinInputRaw>() as i32);
}

#[cfg(windows)]
unsafe fn send_hw_mouse_rs(flags: u32, dx: i32, dy: i32, data: u32) {
    let inp = WinInputRaw {
        input_type: 0,
        u: WinInputUnionRaw {
            mi: WinMouseInputRaw {
                dx,
                dy,
                mouse_data: data,
                dw_flags: flags,
                time: 0,
                dw_extra_info: 0,
            },
        },
    };
    SendInput(1, &inp, std::mem::size_of::<WinInputRaw>() as i32);
}

#[cfg(windows)]
unsafe fn physical_screen_size() -> (i32, i32) {
    let hdc = GetDC(std::ptr::null_mut());
    let mut w = 0;
    let mut h = 0;
    if !hdc.is_null() {
        w = GetDeviceCaps(hdc, 118); // DESKTOPHORZRES
        h = GetDeviceCaps(hdc, 117); // DESKTOPVERTRES
        ReleaseDC(std::ptr::null_mut(), hdc);
    }
    if w <= 0 { w = GetSystemMetrics(0); }
    if h <= 0 { h = GetSystemMetrics(1); }
    (w.max(1), h.max(1))
}

#[cfg(windows)]
static GDIPLUS_INIT: std::sync::Once = std::sync::Once::new();

#[cfg(windows)]
fn ensure_gdiplus() {
    GDIPLUS_INIT.call_once(|| unsafe {
        let mut token: usize = 0;
        let inp = GdiplusStartupInput {
            gdiplus_version: 1,
            debug_event_callback: 0,
            suppress_background_thread: 0,
            suppress_external_codecs: 0,
        };
        let _ = GdiplusStartup(&mut token, &inp, std::ptr::null_mut());
    });
}

#[cfg(windows)]
unsafe fn com_release(ptr: *mut std::ffi::c_void) {
    if ptr.is_null() { return; }
    let vtbl = *(ptr as *const *const usize);
    let release_fn: extern "system" fn(*mut std::ffi::c_void) -> u32 = std::mem::transmute(*vtbl.add(2));
    let _ = release_fn(ptr);
}

#[cfg(windows)]
fn capture_desktop_jpeg_rs(tw: i32, th: i32, quality: u32) -> Vec<u8> {
    ensure_gdiplus();
    unsafe {
        let screen_dc = GetDC(std::ptr::null_mut());
        if screen_dc.is_null() { return Vec::new(); }
        let (mut sw, mut sh) = (GetDeviceCaps(screen_dc, 118), GetDeviceCaps(screen_dc, 117));
        if sw <= 0 { sw = GetSystemMetrics(0); }
        if sh <= 0 { sh = GetSystemMetrics(1); }
        if sw <= 0 || sh <= 0 {
            ReleaseDC(std::ptr::null_mut(), screen_dc);
            return Vec::new();
        }
        let mem_dc = CreateCompatibleDC(screen_dc);
        let hbm = CreateCompatibleBitmap(screen_dc, tw, th);
        if mem_dc.is_null() || hbm.is_null() {
            if !hbm.is_null() { DeleteObject(hbm); }
            if !mem_dc.is_null() { DeleteDC(mem_dc); }
            ReleaseDC(std::ptr::null_mut(), screen_dc);
            return Vec::new();
        }
        let old = SelectObject(mem_dc, hbm);
        SetStretchBltMode(mem_dc, 3); // COLORONCOLOR
        StretchBlt(mem_dc, 0, 0, tw, th, screen_dc, 0, 0, sw, sh, 0x00CC0020);
        SelectObject(mem_dc, old);
        DeleteDC(mem_dc);
        ReleaseDC(std::ptr::null_mut(), screen_dc);

        let mut gp_bmp: *mut std::ffi::c_void = std::ptr::null_mut();
        let mut out_bytes = Vec::new();
        if GdipCreateBitmapFromHBITMAP(hbm, std::ptr::null_mut(), &mut gp_bmp) == 0 && !gp_bmp.is_null() {
            let mut stm: *mut std::ffi::c_void = std::ptr::null_mut();
            if CreateStreamOnHGlobal(std::ptr::null_mut(), 1, &mut stm) == 0 && !stm.is_null() {
                // JPEG encoder CLSID {557CF401-1A04-11D3-9A73-0000F81EF32E}
                let clsid_jpeg = ComGuid { d1: 0x557CF401, d2: 0x1A04, d3: 0x11D3, d4: [0x9A, 0x73, 0x00, 0x00, 0xF8, 0x1E, 0xF3, 0x2E] };
                // EncoderQuality GUID {1D5BE4B5-FA4A-452D-9CDD-5DB35105E7EB}
                let guid_qual = ComGuid { d1: 0x1D5BE4B5, d2: 0xFA4A, d3: 0x452D, d4: [0x9C, 0xDD, 0x5D, 0xB3, 0x51, 0x05, 0xE7, 0xEB] };
                let q_val: u32 = quality.clamp(40, 92);
                let params = GdipEncoderParameters {
                    count: 1,
                    parameter: [GdipEncoderParameter {
                        guid: guid_qual,
                        number_of_values: 1,
                        value_type: 4, // EncoderParameterValueTypeLong
                        value: &q_val,
                    }],
                };
                if GdipSaveImageToStream(gp_bmp, stm, &clsid_jpeg, &params) == 0 {
                    let mut hglob: *mut std::ffi::c_void = std::ptr::null_mut();
                    if GetHGlobalFromStream(stm, &mut hglob) == 0 && !hglob.is_null() {
                        let sz = GlobalSize(hglob);
                        let ptr = GlobalLock(hglob);
                        if !ptr.is_null() && sz > 0 && sz < 8_000_000 {
                            out_bytes = std::slice::from_raw_parts(ptr, sz).to_vec();
                        }
                        if !ptr.is_null() { GlobalUnlock(hglob); }
                    }
                }
                com_release(stm);
            }
            GdipDisposeImage(gp_bmp);
        }
        DeleteObject(hbm);
        out_bytes
    }
}

#[cfg(windows)]
struct BgVideoState {
    latest_jpeg: Vec<u8>,
    w: i32,
    h: i32,
    q: u32,
    last_req_ms: u64,
    running: bool,
}

#[cfg(windows)]
static BG_VIDEO: std::sync::OnceLock<Mutex<BgVideoState>> = std::sync::OnceLock::new();

#[cfg(windows)]
fn now_ms_rs() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

#[cfg(windows)]
fn bg_video_lock() -> &'static Mutex<BgVideoState> {
    BG_VIDEO.get_or_init(|| Mutex::new(BgVideoState {
        latest_jpeg: Vec::new(),
        w: 1280,
        h: 720,
        q: 78,
        last_req_ms: 0,
        running: false,
    }))
}

#[cfg(windows)]
#[repr(C)]
#[derive(Clone, Copy)]
struct D3d11Texture2dDesc {
    width: u32,
    height: u32,
    mip_levels: u32,
    array_size: u32,
    format: u32,
    sample_count: u32,
    sample_quality: u32,
    usage: u32,
    bind_flags: u32,
    cpu_access_flags: u32,
    misc_flags: u32,
}

#[cfg(windows)]
#[repr(C)]
struct D3d11MappedSubresource {
    p_data: *mut u8,
    row_pitch: u32,
    depth_pitch: u32,
}

#[cfg(windows)]
#[repr(C)]
struct DxgiOutduplFrameInfo {
    last_present_time: i64,
    last_mouse_update_time: i64,
    accumulated_frames: u32,
    rects_coalesced: i32,
    protected_content_masked_out: i32,
    pointer_x: i32,
    pointer_y: i32,
    pointer_visible: i32,
    total_metadata_buffer_size: u32,
    pointer_shape_buffer_size: u32,
}

#[cfg(windows)]
struct DxgiCapturerRs {
    device: *mut std::ffi::c_void,
    context: *mut std::ffi::c_void,
    dupl: *mut std::ffi::c_void,
    staging: *mut std::ffi::c_void,
    src_w: u32,
    src_h: u32,
    scaled_buf: Vec<u8>,
}

#[cfg(windows)]
impl Drop for DxgiCapturerRs {
    fn drop(&mut self) {
        unsafe {
            com_release(self.staging);
            com_release(self.dupl);
            com_release(self.context);
            com_release(self.device);
        }
    }
}

#[cfg(windows)]
impl DxgiCapturerRs {
    unsafe fn init() -> Option<Self> {
        let dll = LoadLibraryA(b"d3d11.dll\0".as_ptr());
        if dll.is_null() { return None; }
        let proc = GetProcAddress(dll, b"D3D11CreateDevice\0".as_ptr() as *const std::os::raw::c_char);
        if proc.is_null() { return None; }
        type D3d11CreateDeviceFn = extern "system" fn(
            *mut std::ffi::c_void, u32, *mut std::ffi::c_void, u32,
            *const u32, u32, u32, *mut *mut std::ffi::c_void, *mut u32, *mut *mut std::ffi::c_void
        ) -> i32;
        let create_dev: D3d11CreateDeviceFn = std::mem::transmute(proc);
        let levels = [0xb100u32, 0xb000u32, 0xa100u32]; // 11_1, 11_0, 10_1
        let mut device: *mut std::ffi::c_void = std::ptr::null_mut();
        let mut context: *mut std::ffi::c_void = std::ptr::null_mut();
        let mut feat: u32 = 0;
        let hr = create_dev(
            std::ptr::null_mut(), 1, std::ptr::null_mut(), 0x20, // D3D_DRIVER_TYPE_HARDWARE, BGRA_SUPPORT
            levels.as_ptr(), levels.len() as u32, 7, &mut device, &mut feat, &mut context,
        );
        if hr < 0 || device.is_null() || context.is_null() {
            com_release(context);
            com_release(device);
            return None;
        }
        // QI IDXGIDevice {54EC77FA-1377-44E6-8C32-88FD5F44C84C}
        let iid_dxgi_dev = ComGuid { d1: 0x54EC77FA, d2: 0x1377, d3: 0x44E6, d4: [0x8C, 0x32, 0x88, 0xFD, 0x5F, 0x44, 0xC8, 0x4C] };
        let mut dxgi_dev: *mut std::ffi::c_void = std::ptr::null_mut();
        let dev_vtbl = *(device as *const *const usize);
        let qi_fn: extern "system" fn(*mut std::ffi::c_void, *const ComGuid, *mut *mut std::ffi::c_void) -> i32 = std::mem::transmute(*dev_vtbl.add(0));
        if qi_fn(device, &iid_dxgi_dev, &mut dxgi_dev) < 0 || dxgi_dev.is_null() {
            com_release(context); com_release(device); return None;
        }
        // IDXGIDevice::GetAdapter (vtable[7])
        let mut adapter: *mut std::ffi::c_void = std::ptr::null_mut();
        let dd_vtbl = *(dxgi_dev as *const *const usize);
        let get_adapter: extern "system" fn(*mut std::ffi::c_void, *mut *mut std::ffi::c_void) -> i32 = std::mem::transmute(*dd_vtbl.add(7));
        let hr_a = get_adapter(dxgi_dev, &mut adapter);
        com_release(dxgi_dev);
        if hr_a < 0 || adapter.is_null() {
            com_release(context); com_release(device); return None;
        }
        // IDXGIAdapter::EnumOutputs(0) (vtable[7])
        let mut output: *mut std::ffi::c_void = std::ptr::null_mut();
        let ad_vtbl = *(adapter as *const *const usize);
        let enum_out: extern "system" fn(*mut std::ffi::c_void, u32, *mut *mut std::ffi::c_void) -> i32 = std::mem::transmute(*ad_vtbl.add(7));
        let hr_o = enum_out(adapter, 0, &mut output);
        com_release(adapter);
        if hr_o < 0 || output.is_null() {
            com_release(context); com_release(device); return None;
        }
        // QI IDXGIOutput1 {00CDDEA8-939B-4B83-A340-A685226666CC}
        let iid_out1 = ComGuid { d1: 0x00CDDEA8, d2: 0x939B, d3: 0x4B83, d4: [0xA3, 0x40, 0xA6, 0x85, 0x22, 0x66, 0x66, 0xCC] };
        let mut out1: *mut std::ffi::c_void = std::ptr::null_mut();
        let o_vtbl = *(output as *const *const usize);
        let o_qi: extern "system" fn(*mut std::ffi::c_void, *const ComGuid, *mut *mut std::ffi::c_void) -> i32 = std::mem::transmute(*o_vtbl.add(0));
        let hr_o1 = o_qi(output, &iid_out1, &mut out1);
        com_release(output);
        if hr_o1 < 0 || out1.is_null() {
            com_release(context); com_release(device); return None;
        }
        // IDXGIOutput1::DuplicateOutput (vtable[22])
        let mut dupl: *mut std::ffi::c_void = std::ptr::null_mut();
        let o1_vtbl = *(out1 as *const *const usize);
        let dup_fn: extern "system" fn(*mut std::ffi::c_void, *mut std::ffi::c_void, *mut *mut std::ffi::c_void) -> i32 = std::mem::transmute(*o1_vtbl.add(22));
        let hr_d = dup_fn(out1, device, &mut dupl);
        com_release(out1);
        if hr_d < 0 || dupl.is_null() {
            com_release(context); com_release(device); return None;
        }
        Some(Self { device, context, dupl, staging: std::ptr::null_mut(), src_w: 0, src_h: 0, scaled_buf: Vec::new() })
    }

    /// Returns Ok(Some(jpeg)) on new frame, Ok(None) on timeout (screen unchanged), Err(()) if DXGI lost.
    unsafe fn capture_jpeg(&mut self, tw: i32, th: i32, quality: u32) -> Result<Option<Vec<u8>>, ()> {
        let dupl_vtbl = *(self.dupl as *const *const usize);
        let acq_fn: extern "system" fn(*mut std::ffi::c_void, u32, *mut DxgiOutduplFrameInfo, *mut *mut std::ffi::c_void) -> i32 = std::mem::transmute(*dupl_vtbl.add(8));
        let rel_fn: extern "system" fn(*mut std::ffi::c_void) -> i32 = std::mem::transmute(*dupl_vtbl.add(14));

        let mut info: DxgiOutduplFrameInfo = std::mem::zeroed();
        let mut res: *mut std::ffi::c_void = std::ptr::null_mut();
        let hr = acq_fn(self.dupl, 16, &mut info, &mut res);
        if hr == 0x887A0027u32 as i32 {
            return Ok(None); // DXGI_ERROR_WAIT_TIMEOUT: no visual change
        }
        if hr < 0 || res.is_null() {
            return Err(());
        }

        // QI ID3D11Texture2D {6F15AAF2-D208-4E89-9AB4-489535D34F9C}
        let iid_tex2d = ComGuid { d1: 0x6F15AAF2, d2: 0xD208, d3: 0x4E89, d4: [0x9A, 0xB4, 0x48, 0x95, 0x35, 0xD3, 0x4F, 0x9C] };
        let mut tex: *mut std::ffi::c_void = std::ptr::null_mut();
        let r_vtbl = *(res as *const *const usize);
        let r_qi: extern "system" fn(*mut std::ffi::c_void, *const ComGuid, *mut *mut std::ffi::c_void) -> i32 = std::mem::transmute(*r_vtbl.add(0));
        let hr_t = r_qi(res, &iid_tex2d, &mut tex);
        com_release(res);
        if hr_t < 0 || tex.is_null() {
            let _ = rel_fn(self.dupl);
            return Err(());
        }

        let t_vtbl = *(tex as *const *const usize);
        let get_desc: extern "system" fn(*mut std::ffi::c_void, *mut D3d11Texture2dDesc) = std::mem::transmute(*t_vtbl.add(10));
        let mut desc: D3d11Texture2dDesc = std::mem::zeroed();
        get_desc(tex, &mut desc);

        if self.staging.is_null() || self.src_w != desc.width || self.src_h != desc.height {
            com_release(self.staging);
            self.staging = std::ptr::null_mut();
            let mut st_desc = desc;
            st_desc.usage = 3; // D3D11_USAGE_STAGING
            st_desc.bind_flags = 0;
            st_desc.cpu_access_flags = 0x20000; // D3D11_CPU_ACCESS_READ
            st_desc.misc_flags = 0;
            let d_vtbl = *(self.device as *const *const usize);
            let create_tex: extern "system" fn(*mut std::ffi::c_void, *const D3d11Texture2dDesc, *const std::ffi::c_void, *mut *mut std::ffi::c_void) -> i32 = std::mem::transmute(*d_vtbl.add(5));
            if create_tex(self.device, &st_desc, std::ptr::null(), &mut self.staging) < 0 || self.staging.is_null() {
                com_release(tex);
                let _ = rel_fn(self.dupl);
                return Err(());
            }
            self.src_w = desc.width;
            self.src_h = desc.height;
        }

        let ctx_vtbl = *(self.context as *const *const usize);
        let copy_res: extern "system" fn(*mut std::ffi::c_void, *mut std::ffi::c_void, *mut std::ffi::c_void) = std::mem::transmute(*ctx_vtbl.add(47));
        let map_fn: extern "system" fn(*mut std::ffi::c_void, *mut std::ffi::c_void, u32, u32, u32, *mut D3d11MappedSubresource) -> i32 = std::mem::transmute(*ctx_vtbl.add(14));
        let unmap_fn: extern "system" fn(*mut std::ffi::c_void, *mut std::ffi::c_void, u32) = std::mem::transmute(*ctx_vtbl.add(15));

        copy_res(self.context, self.staging, tex);
        com_release(tex);
        let _ = rel_fn(self.dupl);

        let mut mapped: D3d11MappedSubresource = std::mem::zeroed();
        if map_fn(self.context, self.staging, 0, 1, 0, &mut mapped) < 0 || mapped.p_data.is_null() {
            return Err(());
        }

        let dst_w = tw.max(16) as usize;
        let dst_h = th.max(16) as usize;
        let needed = dst_w * dst_h * 4;
        if self.scaled_buf.len() != needed {
            self.scaled_buf.resize(needed, 255);
        }
        let sw = self.src_w as usize;
        let sh = self.src_h as usize;
        let pitch = mapped.row_pitch as usize;
        for y in 0..dst_h {
            let sy = (y * sh) / dst_h;
            let src_row = mapped.p_data.add(sy * pitch);
            let dst_row = self.scaled_buf.as_mut_ptr().add(y * dst_w * 4);
            for x in 0..dst_w {
                let sx = (x * sw) / dst_w;
                let px = *(src_row.add(sx * 4) as *const u32);
                *(dst_row.add(x * 4) as *mut u32) = px | 0xFF000000;
            }
        }
        unmap_fn(self.context, self.staging, 0);

        ensure_gdiplus();
        let mut gp_bmp: *mut std::ffi::c_void = std::ptr::null_mut();
        let mut out_bytes = Vec::new();
        if GdipCreateBitmapFromScan0(dst_w as i32, dst_h as i32, (dst_w * 4) as i32, 0x0026200A, self.scaled_buf.as_mut_ptr(), &mut gp_bmp) == 0 && !gp_bmp.is_null() {
            let mut stm: *mut std::ffi::c_void = std::ptr::null_mut();
            if CreateStreamOnHGlobal(std::ptr::null_mut(), 1, &mut stm) == 0 && !stm.is_null() {
                let clsid_jpeg = ComGuid { d1: 0x557CF401, d2: 0x1A04, d3: 0x11D3, d4: [0x9A, 0x73, 0x00, 0x00, 0xF8, 0x1E, 0xF3, 0x2E] };
                let guid_qual = ComGuid { d1: 0x1D5BE4B5, d2: 0xFA4A, d3: 0x452D, d4: [0x9C, 0xDD, 0x5D, 0xB3, 0x51, 0x05, 0xE7, 0xEB] };
                let q_val: u32 = quality.clamp(40, 92);
                let params = GdipEncoderParameters {
                    count: 1,
                    parameter: [GdipEncoderParameter {
                        guid: guid_qual,
                        number_of_values: 1,
                        value_type: 4,
                        value: &q_val,
                    }],
                };
                if GdipSaveImageToStream(gp_bmp, stm, &clsid_jpeg, &params) == 0 {
                    let mut hglob: *mut std::ffi::c_void = std::ptr::null_mut();
                    if GetHGlobalFromStream(stm, &mut hglob) == 0 && !hglob.is_null() {
                        let sz = GlobalSize(hglob);
                        let ptr = GlobalLock(hglob);
                        if !ptr.is_null() && sz > 0 && sz < 8_000_000 {
                            out_bytes = std::slice::from_raw_parts(ptr, sz).to_vec();
                        }
                        if !ptr.is_null() { GlobalUnlock(hglob); }
                    }
                }
                com_release(stm);
            }
            GdipDisposeImage(gp_bmp);
        }
        Ok(Some(out_bytes))
    }
}

#[cfg(windows)]
fn ensure_bg_video_rs(w: i32, h: i32, q: u32) {
    let st = bg_video_lock();
    let should_spawn = if let Ok(mut g) = st.lock() {
        g.w = w;
        g.h = h;
        g.q = q;
        g.last_req_ms = now_ms_rs();
        if !g.running {
            g.running = true;
            true
        } else {
            false
        }
    } else {
        false
    };
    if should_spawn {
        std::thread::spawn(|| {
            let mut dxgi = unsafe { DxgiCapturerRs::init() };
            let mut dxgi_retry_after: u64 = 0;
            loop {
                let (tw, th, tq, last_ms) = if let Ok(g) = bg_video_lock().lock() {
                    (g.w, g.h, g.q, g.last_req_ms)
                } else {
                    break;
                };
                if now_ms_rs().saturating_sub(last_ms) > 3500 {
                    if let Ok(mut g) = bg_video_lock().lock() { g.running = false; }
                    break;
                }
                let t0 = std::time::Instant::now();
                if dxgi.is_none() && now_ms_rs() > dxgi_retry_after {
                    dxgi = unsafe { DxgiCapturerRs::init() };
                    if dxgi.is_none() {
                        dxgi_retry_after = now_ms_rs() + 8000;
                    }
                }
                let mut jpg_opt: Option<Vec<u8>> = None;
                let mut used_dxgi = false;
                if let Some(ref mut cap) = dxgi {
                    match unsafe { cap.capture_jpeg(tw, th, tq) } {
                        Ok(Some(jpg)) => { jpg_opt = Some(jpg); used_dxgi = true; }
                        Ok(None) => { used_dxgi = true; } // screen unchanged — zero CPU!
                        Err(()) => {
                            dxgi = None;
                            dxgi_retry_after = now_ms_rs() + 4000;
                        }
                    }
                }
                if !used_dxgi {
                    let jpg = capture_desktop_jpeg_rs(tw, th, tq);
                    if !jpg.is_empty() { jpg_opt = Some(jpg); }
                }
                if let Some(jpg) = jpg_opt {
                    if !jpg.is_empty() {
                        if let Ok(mut g) = bg_video_lock().lock() {
                            g.latest_jpeg = jpg;
                        }
                    }
                }
                let elapsed = t0.elapsed().as_millis() as u64;
                if elapsed < 14 {
                    std::thread::sleep(std::time::Duration::from_millis(14 - elapsed));
                }
            }
        });
    }
}

#[cfg(windows)]
struct BgAudioState {
    pcm: Vec<u8>,
    sample_rate: u32,
    last_req_ms: u64,
    running: bool,
}

#[cfg(windows)]
static BG_AUDIO: std::sync::OnceLock<Mutex<BgAudioState>> = std::sync::OnceLock::new();

#[cfg(windows)]
fn bg_audio_lock() -> &'static Mutex<BgAudioState> {
    BG_AUDIO.get_or_init(|| Mutex::new(BgAudioState {
        pcm: Vec::with_capacity(65536),
        sample_rate: 48000,
        last_req_ms: 0,
        running: false,
    }))
}

#[cfg(windows)]
fn ensure_bg_audio_rs() {
    let should_spawn = if let Ok(mut g) = bg_audio_lock().lock() {
        g.last_req_ms = now_ms_rs();
        if !g.running {
            g.running = true;
            true
        } else {
            false
        }
    } else {
        false
    };
    if !should_spawn { return; }
    std::thread::spawn(|| {
        unsafe {
            let _ = CoInitializeEx(std::ptr::null_mut(), 0); // COINIT_MULTITHREADED
            let clsid_enum = ComGuid { d1: 0xBCDE0395, d2: 0xE52F, d3: 0x467C, d4: [0x8E, 0x3D, 0xC4, 0x57, 0x92, 0x91, 0x69, 0x2E] };
            let iid_enum = ComGuid { d1: 0xA95664D2, d2: 0x9614, d3: 0x4F35, d4: [0xA7, 0x46, 0xDE, 0x8D, 0xB6, 0x36, 0x17, 0xE6] };
            let iid_client = ComGuid { d1: 0x1CB9AD4C, d2: 0xDBFA, d3: 0x4C32, d4: [0xB1, 0x78, 0xC2, 0xF5, 0x68, 0xA7, 0x03, 0xB2] };
            let iid_cap = ComGuid { d1: 0xC8ADBD64, d2: 0xE71E, d3: 0x48A0, d4: [0xA4, 0xDE, 0x18, 0x5C, 0x39, 0x5C, 0xD3, 0x17] };

            let mut p_enum: *mut std::ffi::c_void = std::ptr::null_mut();
            if CoCreateInstance(&clsid_enum, std::ptr::null_mut(), 23, &iid_enum, &mut p_enum) == 0 && !p_enum.is_null() {
                let mut p_dev: *mut std::ffi::c_void = std::ptr::null_mut();
                let enum_vtbl = *(p_enum as *const *const usize);
                let get_def: extern "system" fn(*mut std::ffi::c_void, u32, u32, *mut *mut std::ffi::c_void) -> i32 = std::mem::transmute(*enum_vtbl.add(4));
                if get_def(p_enum, 0, 0, &mut p_dev) == 0 && !p_dev.is_null() {
                    let mut p_cli: *mut std::ffi::c_void = std::ptr::null_mut();
                    let dev_vtbl = *(p_dev as *const *const usize);
                    let activate: extern "system" fn(*mut std::ffi::c_void, *const ComGuid, u32, *mut std::ffi::c_void, *mut *mut std::ffi::c_void) -> i32 = std::mem::transmute(*dev_vtbl.add(3));
                    if activate(p_dev, &iid_client, 23, std::ptr::null_mut(), &mut p_cli) == 0 && !p_cli.is_null() {
                        let cli_vtbl = *(p_cli as *const *const usize);
                        let get_fmt: extern "system" fn(*mut std::ffi::c_void, *mut *mut u8) -> i32 = std::mem::transmute(*cli_vtbl.add(8));
                        let mut fmt_ptr: *mut u8 = std::ptr::null_mut();
                        if get_fmt(p_cli, &mut fmt_ptr) == 0 && !fmt_ptr.is_null() {
                            let w_tag = *(fmt_ptr as *const u16);
                            let n_ch = *(fmt_ptr.add(2) as *const u16);
                            let sr = *(fmt_ptr.add(4) as *const u32);
                            let bps = *(fmt_ptr.add(14) as *const u16);
                            let is_float = w_tag == 3 || (w_tag == 0xFFFE && *(fmt_ptr.add(24) as *const u32) == 3);
                            let safe_sr = if (8000..=192000).contains(&sr) { sr } else { 48000 };
                            let safe_ch = (n_ch as usize).max(1);
                            let bytes_per_sample = ((bps / 8) as usize).max(1);
                            if let Ok(mut g) = bg_audio_lock().lock() { g.sample_rate = safe_sr; }

                            let init_fn: extern "system" fn(*mut std::ffi::c_void, u32, u32, i64, i64, *const u8, *const ComGuid) -> i32 = std::mem::transmute(*cli_vtbl.add(3));
                            if init_fn(p_cli, 0, 0x00020000, 1_000_000, 0, fmt_ptr, std::ptr::null()) == 0 {
                                let get_svc: extern "system" fn(*mut std::ffi::c_void, *const ComGuid, *mut *mut std::ffi::c_void) -> i32 = std::mem::transmute(*cli_vtbl.add(14));
                                let mut p_cap: *mut std::ffi::c_void = std::ptr::null_mut();
                                if get_svc(p_cli, &iid_cap, &mut p_cap) == 0 && !p_cap.is_null() {
                                    let start_fn: extern "system" fn(*mut std::ffi::c_void) -> i32 = std::mem::transmute(*cli_vtbl.add(10));
                                    let stop_fn: extern "system" fn(*mut std::ffi::c_void) -> i32 = std::mem::transmute(*cli_vtbl.add(11));
                                    let cap_vtbl = *(p_cap as *const *const usize);
                                    let get_buf: extern "system" fn(*mut std::ffi::c_void, *mut *const u8, *mut u32, *mut u32, *mut u64, *mut u64) -> i32 = std::mem::transmute(*cap_vtbl.add(3));
                                    let rel_buf: extern "system" fn(*mut std::ffi::c_void, u32) -> i32 = std::mem::transmute(*cap_vtbl.add(4));
                                    let next_pkt: extern "system" fn(*mut std::ffi::c_void, *mut u32) -> i32 = std::mem::transmute(*cap_vtbl.add(5));

                                    if start_fn(p_cli) == 0 {
                                        let mut tmp_pcm: Vec<u8> = Vec::with_capacity(16384);
                                        loop {
                                            let last_ms = bg_audio_lock().lock().map(|g| g.last_req_ms).unwrap_or(0);
                                            if now_ms_rs().saturating_sub(last_ms) > 4000 { break; }
                                            let mut pkt_frames: u32 = 0;
                                            let _ = next_pkt(p_cap, &mut pkt_frames);
                                            if pkt_frames == 0 {
                                                std::thread::sleep(std::time::Duration::from_millis(8));
                                                continue;
                                            }
                                            while pkt_frames > 0 {
                                                let mut data_ptr: *const u8 = std::ptr::null();
                                                let mut frames: u32 = 0;
                                                let mut flags: u32 = 0;
                                                let mut dpos: u64 = 0;
                                                let mut qpos: u64 = 0;
                                                if get_buf(p_cap, &mut data_ptr, &mut frames, &mut flags, &mut dpos, &mut qpos) != 0 { break; }
                                                tmp_pcm.clear();
                                                let f_cnt = frames as usize;
                                                tmp_pcm.reserve(f_cnt * 4);
                                                if (flags & 2) != 0 || data_ptr.is_null() {
                                                    tmp_pcm.resize(f_cnt * 4, 0);
                                                } else {
                                                    let stride = safe_ch * bytes_per_sample;
                                                    for f in 0..f_cnt {
                                                        let base = data_ptr.add(f * stride);
                                                        let (sl, sr_s): (i16, i16) = if is_float && bytes_per_sample == 4 {
                                                            let fl = (*(base as *const f32)).clamp(-1.0, 1.0);
                                                            let fr = if safe_ch >= 2 { (*(base.add(4) as *const f32)).clamp(-1.0, 1.0) } else { fl };
                                                            ((fl * 32767.0) as i16, (fr * 32767.0) as i16)
                                                        } else if bytes_per_sample == 2 {
                                                            let l = *(base as *const i16);
                                                            let r = if safe_ch >= 2 { *(base.add(2) as *const i16) } else { l };
                                                            (l, r)
                                                        } else {
                                                            (0, 0)
                                                        };
                                                        tmp_pcm.extend_from_slice(&sl.to_le_bytes());
                                                        tmp_pcm.extend_from_slice(&sr_s.to_le_bytes());
                                                    }
                                                }
                                                let _ = rel_buf(p_cap, frames);
                                                if let Ok(mut g) = bg_audio_lock().lock() {
                                                    if g.pcm.len() > 192_000 { g.pcm.clear(); }
                                                    g.pcm.extend_from_slice(&tmp_pcm);
                                                }
                                                pkt_frames = 0;
                                                let _ = next_pkt(p_cap, &mut pkt_frames);
                                            }
                                        }
                                        let _ = stop_fn(p_cli);
                                    }
                                    com_release(p_cap);
                                }
                            }
                            CoTaskMemFree(fmt_ptr as *mut std::ffi::c_void);
                        }
                        com_release(p_cli);
                    }
                    com_release(p_dev);
                }
                com_release(p_enum);
            }
        }
        if let Ok(mut g) = bg_audio_lock().lock() { g.running = false; }
    });
}

#[tauri::command]
fn remote_capture_frame(w: Option<u32>, h: Option<u32>, q: Option<u32>) -> tauri::ipc::Response {
    #[cfg(windows)]
    {
        let tw = w.unwrap_or(1280).clamp(320, 1920) as i32;
        let th = h.unwrap_or(720).clamp(180, 1080) as i32;
        let tq = q.unwrap_or(78).clamp(40, 92);
        ensure_bg_video_rs(tw, th, tq);
        let cached = bg_video_lock().lock().ok().map(|g| g.latest_jpeg.clone()).unwrap_or_default();
        if !cached.is_empty() {
            return tauri::ipc::Response::new(cached);
        }
        return tauri::ipc::Response::new(capture_desktop_jpeg_rs(tw, th, tq));
    }
    #[cfg(not(windows))]
    {
        let tw = w.unwrap_or(1280).clamp(320, 1920);
        let th = h.unwrap_or(720).clamp(180, 1080);
        let _ = q;
        // Linux Wayland/X11 capture fallback via grim (Wayland) or import/ImageMagick (X11)
        let tmp = format!("/tmp/mrtcade-cap-{}.jpg", std::process::id());
        let ok = Command::new("grim").args(["-t", "jpeg", "-q", "72", &tmp]).status().map(|s| s.success()).unwrap_or(false)
            || Command::new("import").args(["-window", "root", "-resize", &format!("{tw}x{th}!"), &tmp]).status().map(|s| s.success()).unwrap_or(false);
        if ok {
            if let Ok(bytes) = fs::read(&tmp) {
                let _ = fs::remove_file(&tmp);
                return tauri::ipc::Response::new(bytes);
            }
        }
        tauri::ipc::Response::new(Vec::new())
    }
}

#[tauri::command]
fn remote_capture_audio() -> tauri::ipc::Response {
    #[cfg(windows)]
    {
        ensure_bg_audio_rs();
        let (sr, pcm) = if let Ok(mut g) = bg_audio_lock().lock() {
            let sr = g.sample_rate;
            let data = std::mem::take(&mut g.pcm);
            (sr, data)
        } else {
            (48000, Vec::new())
        };
        let mut out = Vec::with_capacity(8 + pcm.len());
        out.extend_from_slice(&sr.to_le_bytes());
        out.extend_from_slice(&2u32.to_le_bytes());
        out.extend_from_slice(&pcm);
        return tauri::ipc::Response::new(out);
    }
    #[cfg(not(windows))]
    {
        tauri::ipc::Response::new(Vec::new())
    }
}

#[tauri::command]
fn remote_inject_input(
    kind: String,
    pad_type: Option<String>,
    vk: Option<u8>,
    down: Option<bool>,
    action: Option<String>,
    nx: Option<f64>,
    ny: Option<f64>,
    dx: Option<i32>,
    dy: Option<i32>,
    btn: Option<u8>,
    delta: Option<i32>,
    buttons: Option<u16>,
    lt: Option<u8>,
    rt: Option<u8>,
    lx: Option<i16>,
    ly: Option<i16>,
    rx: Option<i16>,
    ry: Option<i16>,
) -> bool {
    #[cfg(windows)]
    {
        unsafe {
            match kind.as_str() {
                "pad" => {
                    let pt = pad_type.as_deref().unwrap_or("xbox");
                    if pt == "ds4" || pt == "dualsense" {
                        return vigem_submit_ds4_rs(
                            buttons.unwrap_or(0),
                            lt.unwrap_or(0),
                            rt.unwrap_or(0),
                            lx.unwrap_or(0),
                            ly.unwrap_or(0),
                            rx.unwrap_or(0),
                            ry.unwrap_or(0),
                        );
                    }
                    return vigem_submit_x360_rs(
                        buttons.unwrap_or(0),
                        lt.unwrap_or(0),
                        rt.unwrap_or(0),
                        lx.unwrap_or(0),
                        ly.unwrap_or(0),
                        rx.unwrap_or(0),
                        ry.unwrap_or(0),
                    );
                }
                "pad_unplug" => {
                    vigem_unplug_x360_rs();
                    return true;
                }
                "key" => {
                    if let Some(code) = vk {
                        if code > 0 && code < 255 {
                            send_hw_key_rs(code, down.unwrap_or(false));
                            return true;
                        }
                    }
                }
                "mouse" => {
                    if action.as_deref() == Some("delta") {
                        let rx = dx.unwrap_or(0);
                        let ry = dy.unwrap_or(0);
                        if rx != 0 || ry != 0 {
                            send_hw_mouse_rs(0x0001, rx, ry, 0);
                        }
                        return true;
                    }
                    if let (Some(rx), Some(ry)) = (nx, ny) {
                        let cx = rx.clamp(0.0, 1.0);
                        let cy = ry.clamp(0.0, 1.0);
                        let (w, h) = physical_screen_size();
                        if w > 0 && h > 0 {
                            SetCursorPos((cx * (w - 1) as f64).round() as i32, (cy * (h - 1) as f64).round() as i32);
                        }
                    }
                    if let Some(act) = action {
                        if act == "down" || act == "up" {
                            let b = btn.unwrap_or(0);
                            let flag = match (b, act.as_str()) {
                                (2, "down") => 0x0008,
                                (2, "up") => 0x0010,
                                (1, "down") => 0x0020,
                                (1, "up") => 0x0040,
                                (_, "down") => 0x0002,
                                _ => 0x0004,
                            };
                            send_hw_mouse_rs(flag, 0, 0, 0);
                        }
                    }
                    return true;
                }
                "scroll" => {
                    if let Some(d) = delta {
                        send_hw_mouse_rs(0x0800, 0, 0, d as u32);
                        return true;
                    }
                }
                _ => {}
            }
        }
        return false;
    }
    #[cfg(not(windows))]
    {
        let _ = (kind, pad_type, vk, down, action, nx, ny, dx, dy, btn, delta, buttons, lt, rt, lx, ly, rx, ry);
        false
    }
}

// ---- PC-Only Managed Cores: PCSX2 (PS2) & Xemu (Xbox) ----

fn pc_cores_root_rs() -> PathBuf {
    let base = std::env::var("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| std::env::temp_dir());
    let dir = base.join("mrtcade").join("cores");
    let _ = fs::create_dir_all(&dir);
    dir
}

fn find_file_by_ext_rs(dir: &Path, exts: &[&str], name_contains: &[&str], depth: usize) -> String {
    if depth > 3 || !dir.is_dir() { return String::new(); }
    let Ok(entries) = fs::read_dir(dir) else { return String::new(); };
    let mut subdirs = Vec::new();
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_dir() {
            subdirs.push(p);
            continue;
        }
        let fname = p.file_name().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
        let ext_ok = exts.is_empty() || exts.iter().any(|e| fname.ends_with(e));
        let name_ok = name_contains.is_empty() || name_contains.iter().any(|k| fname.contains(k));
        if ext_ok && name_ok {
            return p.to_string_lossy().to_string();
        }
    }
    for sub in subdirs {
        let hit = find_file_by_ext_rs(&sub, exts, name_contains, depth + 1);
        if !hit.is_empty() { return hit; }
    }
    String::new()
}

pub(crate) fn b64_encode_rs(input: &[u8]) -> String {
    const LUT: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((input.len() + 2) / 3 * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as usize;
        let b1 = if chunk.len() > 1 { chunk[1] as usize } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as usize } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(LUT[(n >> 18) & 63] as char);
        out.push(LUT[(n >> 12) & 63] as char);
        out.push(if chunk.len() > 1 { LUT[(n >> 6) & 63] as char } else { '=' });
        out.push(if chunk.len() > 2 { LUT[n & 63] as char } else { '=' });
    }
    out
}

#[cfg(windows)]
fn b64_decode_rs(input: &str) -> Vec<u8> {
    let val = |c: u8| -> Option<u32> {
        match c {
            b'A'..=b'Z' => Some((c - b'A') as u32),
            b'a'..=b'z' => Some((c - b'a' + 26) as u32),
            b'0'..=b'9' => Some((c - b'0' + 52) as u32),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    };
    let mut out = Vec::with_capacity(input.len() * 3 / 4);
    let mut buf: u32 = 0;
    let mut bits: u32 = 0;
    for b in input.bytes() {
        if b == b'=' { break; }
        if let Some(v) = val(b) {
            buf = (buf << 6) | v;
            bits += 6;
            if bits >= 8 {
                bits -= 8;
                out.push(((buf >> bits) & 0xFF) as u8);
            }
        }
    }
    out
}

fn ensure_pcsx2_ini_rs(pcsx2_dir: &Path, bios_dir: &Path, embedded: bool) {
    let ini_dir = pcsx2_dir.join("inis");
    let ss_dir = pcsx2_dir.join("sstates");
    let _ = fs::create_dir_all(&ini_dir);
    let _ = fs::create_dir_all(bios_dir);
    let _ = fs::create_dir_all(&ss_dir);
    // Ensure PCSX2 Qt runs in portable mode so it ALWAYS reads our managed inis/PCSX2.ini & BIOS folder!
    let portable_flag = pcsx2_dir.join("portable.txt");
    if !portable_flag.exists() {
        let _ = fs::write(&portable_flag, "");
    }
    let portable_ini = pcsx2_dir.join("portable.ini");
    if !portable_ini.exists() {
        let _ = fs::write(&portable_ini, "");
    }
    let ini_path = ini_dir.join("PCSX2.ini");
    if ini_path.exists() {
        patch_pcsx2_ini_rs(&ini_path, bios_dir, embedded);
        return;
    }
    let body = format!(
        "[Folders]\nBios = {}\nSavestates = {}\n\n[EmuCore]\nEnableFastBoot = true\n\n[EmuCore/GS]\nFrameLimitEnable = true\nVsyncEnable = 1\n\n[Pad1]\nType = DualShock2\nUp = Keyboard/Up\nDown = Keyboard/Down\nLeft = Keyboard/Left\nRight = Keyboard/Right\nCross = Keyboard/Z\nCircle = Keyboard/X\nSquare = Keyboard/A\nTriangle = Keyboard/S\nL1 = Keyboard/Q\nR1 = Keyboard/E\nL2 = Keyboard/1\nR2 = Keyboard/2\nSelect = Keyboard/Shift\nStart = Keyboard/Return\n\n[Pad2]\nType = DualShock2\nUp = Keyboard/I\nDown = Keyboard/K\nLeft = Keyboard/J\nRight = Keyboard/L\nCross = Keyboard/N\nCircle = Keyboard/M\nSquare = Keyboard/H\nTriangle = Keyboard/U\nL1 = Keyboard/Y\nR1 = Keyboard/O\nL2 = Keyboard/7\nR2 = Keyboard/8\nSelect = Keyboard/Backspace\nStart = Keyboard/Space\n",
        bios_dir.to_string_lossy(),
        ss_dir.to_string_lossy()
    );
    let _ = fs::write(&ini_path, body);
    patch_pcsx2_ini_rs(&ini_path, bios_dir, embedded);
}

/// Set `key = value` inside `[section]` (create section/key if missing) — keeps all other lines intact.
fn ini_set_key_rs(content: &str, section: &str, key: &str, value: &str) -> String {
    let header = format!("[{section}]");
    let mut lines: Vec<String> = content.lines().map(|l| l.to_string()).collect();
    let mut sec_start: Option<usize> = None;
    for (i, l) in lines.iter().enumerate() {
        if l.trim().eq_ignore_ascii_case(&header) { sec_start = Some(i); break; }
    }
    let new_line = format!("{key} = {value}");
    match sec_start {
        Some(s) => {
            let mut end = lines.len();
            for j in (s + 1)..lines.len() {
                if lines[j].trim().starts_with('[') { end = j; break; }
            }
            for j in (s + 1)..end {
                let t = lines[j].trim();
                let k = t.split('=').next().unwrap_or("").trim();
                if k.eq_ignore_ascii_case(key) && t.contains('=') {
                    lines[j] = new_line;
                    return lines.join("\r\n") + "\r\n";
                }
            }
            lines.insert(s + 1, new_line);
        }
        None => {
            if !lines.is_empty() && !lines.last().map(|l| l.trim().is_empty()).unwrap_or(true) {
                lines.push(String::new());
            }
            lines.push(header);
            lines.push(new_line);
        }
    }
    lines.join("\r\n") + "\r\n"
}

/// Force PCSX2 Qt to skip the first-run Setup Wizard and use our managed BIOS so games boot directly.
fn patch_pcsx2_ini_rs(ini_path: &Path, bios_dir: &Path, embedded: bool) {
    let Ok(mut cur) = fs::read_to_string(ini_path) else { return; };
    let bios_file = find_file_by_ext_rs(bios_dir, &[".bin", ".rom"], &[], 0);
    let bios_name = Path::new(&bios_file).file_name().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    cur = ini_set_key_rs(&cur, "UI", "SettingsVersion", "1");
    cur = ini_set_key_rs(&cur, "UI", "SetupWizardIncomplete", "false");
    cur = ini_set_key_rs(&cur, "UI", "ConfirmShutdown", "false");
    cur = ini_set_key_rs(&cur, "UI", "StartPaused", "false");
    cur = ini_set_key_rs(&cur, "UI", "PauseOnFocusLoss", "false");
    cur = ini_set_key_rs(&cur, "UI", "StartFullscreen", if embedded { "false" } else { "true" });
    cur = ini_set_key_rs(&cur, "UI", "RenderToSeparateWindow", "false");
    cur = ini_set_key_rs(&cur, "UI", "HideMainWindowWhenRunning", "false");
    cur = ini_set_key_rs(&cur, "AutoUpdater", "CheckAtStartup", "false");
    cur = ini_set_key_rs(&cur, "EmuCore", "EnableFastBoot", "true");
    // Crisp 2x Native hardware rendering + automatic deinterlacing (fixes pixelated/combed PS2 video)
    cur = ini_set_key_rs(&cur, "EmuCore/GS", "Renderer", "-1");
    cur = ini_set_key_rs(&cur, "EmuCore/GS", "upscale_multiplier", "2");
    cur = ini_set_key_rs(&cur, "EmuCore/GS", "Filter", "2");
    cur = ini_set_key_rs(&cur, "EmuCore/GS", "deinterlace_mode", "7");
    cur = ini_set_key_rs(&cur, "EmuCore/GS", "AspectRatio", "Auto 4:3/3:2");
    cur = ini_set_key_rs(&cur, "EmuCore/GS", "IntegerScaling", "false");
    cur = ini_set_key_rs(&cur, "EmuCore/GS", "OsdShowMessages", "false");
    cur = ini_set_key_rs(&cur, "Folders", "Bios", &bios_dir.to_string_lossy());
    if !bios_name.is_empty() {
        cur = ini_set_key_rs(&cur, "Filenames", "BIOS", &bios_name);
    }
    // Keep user's [Pad1] (e.g. DualSense SDL-0) untouched; ensure [Pad2] is DualShock2 for P2 netplay!
    cur = ini_set_key_rs(&cur, "Pad2", "Type", "DualShock2");
    cur = ini_set_key_rs(&cur, "Pad2", "Up", "Keyboard/I");
    cur = ini_set_key_rs(&cur, "Pad2", "Down", "Keyboard/K");
    cur = ini_set_key_rs(&cur, "Pad2", "Left", "Keyboard/J");
    cur = ini_set_key_rs(&cur, "Pad2", "Right", "Keyboard/L");
    cur = ini_set_key_rs(&cur, "Pad2", "Cross", "Keyboard/N");
    cur = ini_set_key_rs(&cur, "Pad2", "Circle", "Keyboard/M");
    cur = ini_set_key_rs(&cur, "Pad2", "Square", "Keyboard/H");
    cur = ini_set_key_rs(&cur, "Pad2", "Triangle", "Keyboard/U");
    cur = ini_set_key_rs(&cur, "Pad2", "L1", "Keyboard/Y");
    cur = ini_set_key_rs(&cur, "Pad2", "R1", "Keyboard/O");
    cur = ini_set_key_rs(&cur, "Pad2", "L2", "Keyboard/7");
    cur = ini_set_key_rs(&cur, "Pad2", "R2", "Keyboard/8");
    cur = ini_set_key_rs(&cur, "Pad2", "Select", "Keyboard/Backspace");
    cur = ini_set_key_rs(&cur, "Pad2", "Start", "Keyboard/Space");
    let _ = fs::write(ini_path, cur);
}

fn ensure_xemu_toml_rs(xemu_dir: &Path, mcpx: &str, flash: &str) {
    let _ = fs::create_dir_all(xemu_dir);
    let eeprom = xemu_dir.join("eeprom.bin");
    if !eeprom.exists() {
        let _ = fs::write(&eeprom, vec![0u8; 256]);
    }
    let hdd = xemu_dir.join("xbox_hdd.qcow2");
    let mut body = format!(
        "[sys.files]\nbootrom_path = '{}'\nflashrom_path = '{}'\neeprom_path = '{}'\n",
        mcpx.replace('\\', "/"),
        flash.replace('\\', "/"),
        eeprom.to_string_lossy().replace('\\', "/")
    );
    if hdd.exists() {
        body.push_str(&format!("hdd_path = '{}'\n", hdd.to_string_lossy().replace('\\', "/")));
    }
    body.push_str("\n[display.quality]\nsurface_scale = 1\n\n[input.bindings]\nport1 = 'keyboard'\n");
    let _ = fs::write(xemu_dir.join("xemu.toml"), body);
}

#[tauri::command]
fn gdrive_oauth_wait(port: u16) -> serde_json::Value {
    let listener = match std::net::TcpListener::bind(format!("127.0.0.1:{port}")) {
        Ok(l) => l,
        Err(e) => return serde_json::json!({ "ok": false, "error": format!("OAuth bind failed: {e}") }),
    };
    let _ = listener.set_nonblocking(false);
    let started = std::time::Instant::now();
    for stream in listener.incoming() {
        if started.elapsed() > std::time::Duration::from_secs(120) {
            break;
        }
        if let Ok(mut st) = stream {
            let mut buf = [0u8; 4096];
            let n = st.read(&mut buf).unwrap_or(0);
            let req = String::from_utf8_lossy(&buf[..n]);
            let first_line = req.lines().next().unwrap_or("");
            let path = first_line.split_whitespace().nth(1).unwrap_or("");
            let mut code = String::new();
            if let Some(q) = path.split('?').nth(1) {
                for pair in q.split('&') {
                    let mut kv = pair.splitn(2, '=');
                    if kv.next() == Some("code") {
                        code = kv.next().unwrap_or("").to_string();
                    }
                }
            }
            let body = if !code.is_empty() {
                "<html><body style='background:#121110;color:#efe9dc;font-family:sans-serif;padding:40px;text-align:center'><h2>Google Drive connected to mrtcade</h2><p>You can close this browser tab and return to mrtcade.</p></body></html>"
            } else {
                "<html><body style='background:#121110;color:#f87171;font-family:sans-serif;padding:40px;text-align:center'><h2>Sign-in cancelled</h2></body></html>"
            };
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            );
            let _ = st.write_all(resp.as_bytes());
            let _ = st.flush();
            if !code.is_empty() {
                return serde_json::json!({ "ok": true, "code": code });
            }
            break;
        }
    }
    serde_json::json!({ "ok": false, "error": "OAuth timed out." })
}

#[tauri::command]
fn pc_cores_apply_network(
    core: String,
    dns_preset: String,
    dns_primary: String,
    dns_secondary: String,
    lan_mode: Option<String>,
) -> serde_json::Value {
    let c = core.to_lowercase();
    let preset = dns_preset.trim().to_lowercase();
    let p_dns = dns_primary.trim();
    let s_dns = dns_secondary.trim();
    let lan = lan_mode.unwrap_or_else(|| "nat".to_string()).to_lowercase();
    let root = pc_cores_root_rs();

    if c == "pcsx2" {
        let pcsx2_dir = root.join("pcsx2");
        let bios_dir = pcsx2_dir.join("bios");
        let ini_path = pcsx2_dir.join("inis").join("PCSX2.ini");
        ensure_pcsx2_ini_rs(&pcsx2_dir, &bios_dir, false);
        let Ok(mut cur) = fs::read_to_string(&ini_path) else {
            return serde_json::json!({ "ok": false, "error": "Could not read PCSX2.ini." });
        };
        if preset == "off" && p_dns.is_empty() && lan != "udp-vlan" {
            cur = ini_set_key_rs(&cur, "DEV9/Eth", "EthEnable", "false");
        } else {
            cur = ini_set_key_rs(&cur, "DEV9/Eth", "EthEnable", "true");
            cur = ini_set_key_rs(&cur, "DEV9/Eth", "EthApi", "Sockets");
            cur = ini_set_key_rs(&cur, "DEV9/Eth", "InterceptDHCP", "true");
            cur = ini_set_key_rs(&cur, "DEV9/Eth", "AutoDNS1", if p_dns.is_empty() { "true" } else { "false" });
            cur = ini_set_key_rs(&cur, "DEV9/Eth", "DNS1", p_dns);
            cur = ini_set_key_rs(&cur, "DEV9/Eth", "AutoDNS2", if s_dns.is_empty() { "true" } else { "false" });
            cur = ini_set_key_rs(&cur, "DEV9/Eth", "DNS2", s_dns);
        }
        return match fs::write(&ini_path, cur) {
            Ok(_) => serde_json::json!({
                "ok": true,
                "detail": if preset == "off" && p_dns.is_empty() { "PS2 DEV9 disabled (Local mode)." } else { "PS2 DEV9 Sockets & DNS saved to PCSX2.ini." }
            }),
            Err(e) => serde_json::json!({ "ok": false, "error": format!("Failed writing PCSX2.ini: {e}") }),
        };
    }

    if c == "xemu" {
        let xemu_dir = root.join("xemu");
        let bios_dir = xemu_dir.join("bios");
        let _ = fs::create_dir_all(&xemu_dir);
        let mcpx = find_file_by_ext_rs(&bios_dir, &[".bin"], &["mcpx"], 0);
        let flash = find_file_by_ext_rs(&bios_dir, &[".bin"], &["complex", "flash", "4627", "bios"], 0);
        let toml_path = xemu_dir.join("xemu.toml");
        if !toml_path.exists() {
            ensure_xemu_toml_rs(&xemu_dir, &mcpx, &flash);
        }
        let existing = fs::read_to_string(&toml_path).unwrap_or_default();
        let backend = if lan == "udp-vlan" { "udp" } else { "user" };
        // Preserve everything outside [net] section and rewrite [net] cleanly
        let mut kept: Vec<String> = Vec::new();
        let mut in_net = false;
        for line in existing.lines() {
            let trimmed = line.trim();
            if trimmed.starts_with('[') && trimmed.ends_with(']') {
                in_net = trimmed.eq_ignore_ascii_case("[net]");
                if in_net { continue; }
            }
            if !in_net {
                kept.push(line.to_string());
            }
        }
        while kept.last().map(|l| l.trim().is_empty()).unwrap_or(false) {
            kept.pop();
        }
        kept.push(String::new());
        kept.push("[net]".to_string());
        kept.push("enable = true".to_string());
        kept.push(format!("backend = '{backend}'"));
        let toml_out = kept.join("\n") + "\n";
        let _ = fs::write(&toml_path, toml_out);
        let meta = serde_json::json!({
            "dnsPreset": preset,
            "dnsPrimary": p_dns,
            "dnsSecondary": s_dns,
            "lanMode": lan,
        });
        let _ = fs::write(xemu_dir.join("xemu-net.json"), meta.to_string());
        return serde_json::json!({
            "ok": true,
            "detail": format!("Xbox Xemu network saved (backend = {backend}).")
        });
    }

    serde_json::json!({ "ok": false, "error": "Unsupported core." })
}

#[tauri::command]
fn pc_cores_status() -> serde_json::Value {
    let root = pc_cores_root_rs();
    let pcsx2_dir = root.join("pcsx2");
    let pcsx2_bios = pcsx2_dir.join("bios");
    let xemu_dir = root.join("xemu");
    let xemu_bios = xemu_dir.join("bios");
    let _ = fs::create_dir_all(&pcsx2_bios);
    let _ = fs::create_dir_all(&xemu_bios);

    let pcsx2_exe = find_file_by_ext_rs(&pcsx2_dir, &["pcsx2-qt.exe", "pcsx2.exe"], &[], 0);
    let pcsx2_bios_file = find_file_by_ext_rs(&pcsx2_bios, &[".bin", ".rom"], &[], 0);
    let xemu_exe = find_file_by_ext_rs(&xemu_dir, &["xemu.exe"], &[], 0);
    let xemu_mcpx = find_file_by_ext_rs(&xemu_bios, &[".bin"], &["mcpx"], 0);
    let xemu_flash = find_file_by_ext_rs(&xemu_bios, &[".bin"], &["complex", "flash", "4627", "bios"], 0);
    let xemu_hdd = xemu_dir.join("xbox_hdd.qcow2").exists();

    serde_json::json!({
        "ok": true,
        "pcsx2Installed": !pcsx2_exe.is_empty(),
        "pcsx2Exe": pcsx2_exe,
        "pcsx2BiosReady": !pcsx2_bios_file.is_empty(),
        "pcsx2BiosPath": pcsx2_bios_file,
        "xemuInstalled": !xemu_exe.is_empty(),
        "xemuExe": xemu_exe,
        "xemuBiosReady": !xemu_mcpx.is_empty() && !xemu_flash.is_empty(),
        "xemuMcpxPath": xemu_mcpx,
        "xemuFlashPath": xemu_flash,
        "xemuHddReady": xemu_hdd
    })
}

#[tauri::command]
fn pc_cores_install(core: String) -> serde_json::Value {
    #[cfg(windows)]
    {
        let c = core.to_lowercase();
        let root = pc_cores_root_rs();
        let target_dir = if c == "xemu" { root.join("xemu") } else { root.join("pcsx2") };
        let _ = fs::create_dir_all(&target_dir);
        let safe_dst = target_dir.to_string_lossy().replace('\'', "''");
        let ps_cmd = if c == "xemu" {
            format!(
                "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $dst='{safe_dst}'; New-Item -ItemType Directory -Force -Path $dst | Out-Null; $rel = Invoke-RestMethod -Uri 'https://api.github.com/repos/xemu-project/xemu/releases/latest' -Headers @{{'User-Agent'='mrtcade'}}; $a = $rel.assets | Where-Object {{ $_.name -eq 'xemu-win-x86_64-release.zip' }} | Select-Object -First 1; if (-not $a) {{ $a = $rel.assets | Where-Object {{ $_.name -like '*windows-x86_64.zip' -and $_.name -notlike '*dbg*' -and $_.name -notlike '*pdb*' }} | Select-Object -First 1 }}; if (-not $a) {{ throw 'No Windows x86_64 Xemu archive found.' }}; $arc = Join-Path $env:TEMP 'mrtcade-xemu.zip'; if (Get-Command curl.exe -ErrorAction SilentlyContinue) {{ & curl.exe -fsSL -L -A 'mrtcade' $a.browser_download_url -o $arc }} else {{ Invoke-WebRequest -Uri $a.browser_download_url -OutFile $arc -UseBasicParsing }}; if (-not (Test-Path $arc) -or (Get-Item $arc).Length -lt 100000) {{ throw 'Xemu download incomplete.' }}; try {{ Expand-Archive -Path $arc -DestinationPath $dst -Force }} catch {{ & tar.exe -xf $arc -C $dst }}; Remove-Item $arc -Force -ErrorAction SilentlyContinue"
            )
        } else {
            format!(
                "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $dst='{safe_dst}'; New-Item -ItemType Directory -Force -Path $dst | Out-Null; $rel = Invoke-RestMethod -Uri 'https://api.github.com/repos/PCSX2/pcsx2/releases/latest' -Headers @{{'User-Agent'='mrtcade'}}; $a = $rel.assets | Where-Object {{ $_.name -like '*windows-x64-Qt.7z' -and $_.name -notlike '*symbols*' }} | Select-Object -First 1; if (-not $a) {{ $a = $rel.assets | Where-Object {{ $_.name -like '*windows-x64*.7z' -and $_.name -notlike '*symbols*' }} | Select-Object -First 1 }}; if (-not $a) {{ throw 'No Windows x64 PCSX2 archive found.' }}; $arc = Join-Path $env:TEMP 'mrtcade-pcsx2.7z'; if (Get-Command curl.exe -ErrorAction SilentlyContinue) {{ & curl.exe -fsSL -L -A 'mrtcade' $a.browser_download_url -o $arc }} else {{ Invoke-WebRequest -Uri $a.browser_download_url -OutFile $arc -UseBasicParsing }}; if (-not (Test-Path $arc) -or (Get-Item $arc).Length -lt 100000) {{ throw 'PCSX2 download incomplete.' }}; $ok = $false; try {{ & tar.exe -xf $arc -C $dst; if ($LASTEXITCODE -eq 0) {{ $ok = $true }} }} catch {{ }}; if (-not $ok -or -not (Get-ChildItem -Path $dst -Filter 'pcsx2*.exe' -Recurse -ErrorAction SilentlyContinue)) {{ $sz = Join-Path $env:TEMP '7zr.exe'; if (-not (Test-Path $sz)) {{ Invoke-WebRequest -Uri 'https://www.7-zip.org/a/7zr.exe' -OutFile $sz -UseBasicParsing }}; & $sz x $arc \"-o$dst\" -y | Out-Null }}; Remove-Item $arc -Force -ErrorAction SilentlyContinue"
            )
        };
        let res = Command::new("powershell.exe")
            .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &ps_cmd])
            .output();
        let exe_names: &[&str] = if c == "xemu" { &["xemu.exe"] } else { &["pcsx2-qt.exe", "pcsx2.exe"] };
        if c == "xemu" {
            let bios_dir = target_dir.join("bios");
            ensure_xemu_toml_rs(
                &target_dir,
                &find_file_by_ext_rs(&bios_dir, &[".bin"], &["mcpx"], 0),
                &find_file_by_ext_rs(&bios_dir, &[".bin"], &["complex", "flash", "4627", "bios"], 0),
            );
        } else {
            ensure_pcsx2_ini_rs(&target_dir, &target_dir.join("bios"), true);
        }
        let exe = find_file_by_ext_rs(&target_dir, exe_names, &[], 0);
        if !exe.is_empty() {
            return serde_json::json!({ "ok": true, "exe": exe });
        }
        let err = match res {
            Ok(o) => String::from_utf8_lossy(&o.stderr).to_string(),
            Err(e) => e.to_string(),
        };
        return serde_json::json!({ "ok": false, "error": err });
    }
    #[cfg(not(windows))]
    {
        let _ = core;
        serde_json::json!({ "ok": false, "error": "Windows PC build required." })
    }
}

#[tauri::command]
fn pc_cores_import_bios(core: String, path: String) -> serde_json::Value {
    let src = PathBuf::from(&path);
    if !src.is_file() {
        return serde_json::json!({ "ok": false, "error": "BIOS file not found." });
    }
    let root = pc_cores_root_rs();
    let dst_dir = if core.eq_ignore_ascii_case("xemu") {
        root.join("xemu").join("bios")
    } else {
        root.join("pcsx2").join("bios")
    };
    let _ = fs::create_dir_all(&dst_dir);
    let fname = src.file_name().unwrap_or_default();
    let dst = dst_dir.join(fname);
    match fs::copy(&src, &dst) {
        Ok(_) => serde_json::json!({ "ok": true, "dest": dst.to_string_lossy().to_string() }),
        Err(e) => serde_json::json!({ "ok": false, "error": e.to_string() }),
    }
}

#[cfg(windows)]
#[repr(C)]
struct WinEmbedRect {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
}

#[cfg(windows)]
#[repr(C)]
struct WinPoint {
    x: i32,
    y: i32,
}

#[cfg(windows)]
#[link(name = "user32")]
extern "system" {
    fn EnumWindows(cb: extern "system" fn(*mut std::ffi::c_void, isize) -> i32, lparam: isize) -> i32;
    fn GetWindowThreadProcessId(hwnd: *mut std::ffi::c_void, lpdw_process_id: *mut u32) -> u32;
    fn IsWindowVisible(hwnd: *mut std::ffi::c_void) -> i32;
    fn IsWindow(hwnd: *mut std::ffi::c_void) -> i32;
    fn IsIconic(hwnd: *mut std::ffi::c_void) -> i32;
    fn GetWindowRect(hwnd: *mut std::ffi::c_void, rect: *mut WinEmbedRect) -> i32;
    fn GetClientRect(hwnd: *mut std::ffi::c_void, rect: *mut WinEmbedRect) -> i32;
    fn ClientToScreen(hwnd: *mut std::ffi::c_void, lp_point: *mut WinPoint) -> i32;
    fn PrintWindow(hwnd: *mut std::ffi::c_void, hdc_blt: *mut std::ffi::c_void, n_flags: u32) -> i32;
    fn GetWindowLongPtrW(hwnd: *mut std::ffi::c_void, n_index: i32) -> isize;
    fn SetWindowLongPtrW(hwnd: *mut std::ffi::c_void, n_index: i32, dw_new_long: isize) -> isize;
    fn SetWindowPos(
        hwnd: *mut std::ffi::c_void,
        hwnd_insert_after: *mut std::ffi::c_void,
        x: i32,
        y: i32,
        cx: i32,
        cy: i32,
        u_flags: u32,
    ) -> i32;
    fn ShowWindow(hwnd: *mut std::ffi::c_void, n_cmd_show: i32) -> i32;
}

#[allow(dead_code)]
#[derive(Default, Clone)]
struct EmbeddedCoreState {
    pid: u32,
    child_hwnd: isize,
    parent_hwnd: isize,
    x: i32,
    y: i32,
    w: i32,
    h: i32,
    visible: bool,
    docked: bool,
}

static EMBEDDED_CORE: std::sync::OnceLock<Mutex<EmbeddedCoreState>> = std::sync::OnceLock::new();

fn embedded_core_lock() -> &'static Mutex<EmbeddedCoreState> {
    EMBEDDED_CORE.get_or_init(|| Mutex::new(EmbeddedCoreState::default()))
}

#[cfg(windows)]
#[link(name = "kernel32")]
extern "system" {
    fn OpenProcess(dw_desired_access: u32, b_inherit_handle: i32, dw_process_id: u32) -> *mut std::ffi::c_void;
    fn QueryFullProcessImageNameW(
        h_process: *mut std::ffi::c_void,
        dw_flags: u32,
        lp_exe_name: *mut u16,
        lpdw_size: *mut u32,
    ) -> i32;
}

#[cfg(windows)]
fn is_pc_core_proc_name_rs(pid: u32) -> bool {
    if pid == 0 { return false; }
    unsafe {
        // PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
        let hp = OpenProcess(0x1000, 0, pid);
        if hp.is_null() { return false; }
        let mut buf = [0u16; 512];
        let mut sz = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(hp, 0, buf.as_mut_ptr(), &mut sz) != 0;
        CloseHandle(hp);
        if !ok || sz == 0 { return false; }
        let path = String::from_utf16_lossy(&buf[..sz as usize]).to_lowercase();
        path.ends_with("pcsx2-qt.exe") || path.ends_with("pcsx2.exe") || path.ends_with("xemu.exe")
    }
}

#[cfg(windows)]
struct FindAnyCoreWindowCtx {
    found_hwnd: isize,
    best_area: i64,
}

#[cfg(windows)]
extern "system" fn enum_find_any_core_window(hwnd: *mut std::ffi::c_void, lparam: isize) -> i32 {
    unsafe {
        if IsWindowVisible(hwnd) == 0 { return 1; }
        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        if is_pc_core_proc_name_rs(pid) {
            let mut r = WinEmbedRect { left: 0, top: 0, right: 0, bottom: 0 };
            if GetWindowRect(hwnd, &mut r) != 0 {
                let w = (r.right - r.left) as i64;
                let h = (r.bottom - r.top) as i64;
                let area = w * h;
                let ctx = &mut *(lparam as *mut FindAnyCoreWindowCtx);
                if w >= 200 && h >= 150 && area > ctx.best_area {
                    ctx.best_area = area;
                    ctx.found_hwnd = hwnd as isize;
                }
            }
        }
    }
    1
}

#[cfg(windows)]
struct FindPidWindowCtx {
    target_pid: u32,
    found_hwnd: isize,
    best_area: i64,
}

#[cfg(windows)]
extern "system" fn enum_find_pid_window(hwnd: *mut std::ffi::c_void, lparam: isize) -> i32 {
    unsafe {
        let ctx = &mut *(lparam as *mut FindPidWindowCtx);
        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        if pid == ctx.target_pid && IsWindowVisible(hwnd) != 0 {
            let mut r = WinEmbedRect { left: 0, top: 0, right: 0, bottom: 0 };
            if GetWindowRect(hwnd, &mut r) != 0 {
                let w = (r.right - r.left) as i64;
                let h = (r.bottom - r.top) as i64;
                let area = w * h;
                if w >= 200 && h >= 150 && area > ctx.best_area {
                    ctx.best_area = area;
                    ctx.found_hwnd = hwnd as isize;
                }
            }
        }
    }
    1
}

#[cfg(windows)]
fn apply_embedded_window_pos(st: &EmbeddedCoreState) {
    if st.child_hwnd == 0 || !st.docked { return; }
    unsafe {
        let ch = st.child_hwnd as *mut std::ffi::c_void;
        let par = st.parent_hwnd as *mut std::ffi::c_void;
        if IsWindow(ch) == 0 || IsWindow(par) == 0 { return; }
        if !st.visible || st.w < 32 || st.h < 32 || IsIconic(par) != 0 {
            ShowWindow(ch, 0); // SW_HIDE
            return;
        }
        // Re-strip caption/border/sizing/child if Qt6 re-applied them when switching video surface
        let cur_style = GetWindowLongPtrW(ch, -16); // GWL_STYLE
        let style_bad = (cur_style & (0x00CF0000_u32 as isize)) != 0
            || (cur_style & (0x40000000_u32 as isize)) != 0;
        if style_bad {
            let clean = (cur_style & !(0x00CF0000_u32 as isize) & !(0x40000000_u32 as isize))
                | (0x90000000_u32 as isize); // WS_POPUP | WS_VISIBLE
            SetWindowLongPtrW(ch, -16, clean);
            let ex_style = GetWindowLongPtrW(ch, -20); // GWL_EXSTYLE
            let clean_ex = ex_style & !(0x00000301_u32 as isize); // strip WS_EX_DLGMODALFRAME|WS_EX_WINDOWEDGE|WS_EX_CLIENTEDGE
            SetWindowLongPtrW(ch, -20, clean_ex);
            SetWindowLongPtrW(ch, -8, st.parent_hwnd); // GWLP_HWNDPARENT
        }
        let mut pt = WinPoint { x: st.x, y: st.y };
        ClientToScreen(par, &mut pt);
        // HWND_TOP (null) | SWP_NOACTIVATE (0x0010) | SWP_FRAMECHANGED (0x0020) | SWP_SHOWWINDOW (0x0040)
        SetWindowPos(ch, std::ptr::null_mut(), pt.x, pt.y, st.w, st.h, 0x0070);
        ShowWindow(ch, 8); // SW_SHOWNA (never steal focus from mrtcade UI controls)
    }
}

#[cfg(windows)]
fn dock_owned_overlay_rs(pid: u32, parent_hwnd: isize) {
    if parent_hwnd == 0 { return; }
    std::thread::spawn(move || {
        let mut docked_hwnd: isize = 0;
        let mut docked_area: i64 = 0;
        for attempt in 0..140 {
            std::thread::sleep(std::time::Duration::from_millis(120));
            let still_mine = embedded_core_lock().lock().map(|s| s.pid == pid).unwrap_or(false);
            if !still_mine { return; }
            let mut ctx = FindPidWindowCtx { target_pid: pid, found_hwnd: 0, best_area: 0 };
            unsafe { EnumWindows(enum_find_pid_window, &mut ctx as *mut _ as isize); }
            let mut candidate = ctx.found_hwnd;
            let mut cand_area = ctx.best_area;
            // Fallback: if a launcher/wrapper spawned a child PID, locate PCSX2/Xemu by executable name
            if candidate == 0 && attempt >= 8 {
                let mut any_ctx = FindAnyCoreWindowCtx { found_hwnd: 0, best_area: 0 };
                unsafe { EnumWindows(enum_find_any_core_window, &mut any_ctx as *mut _ as isize); }
                if any_ctx.found_hwnd != 0 {
                    candidate = any_ctx.found_hwnd;
                    cand_area = any_ctx.best_area;
                }
            }
            if candidate != 0 {
                docked_hwnd = candidate;
                docked_area = cand_area;
                unsafe {
                    let ch = docked_hwnd as *mut std::ffi::c_void;
                    let style = GetWindowLongPtrW(ch, -16); // GWL_STYLE
                    // Strip caption/border/sizing/child, make clean borderless WS_POPUP | WS_VISIBLE
                    let clean = (style & !(0x00CF0000_u32 as isize) & !(0x40000000_u32 as isize))
                        | (0x90000000_u32 as isize);
                    SetWindowLongPtrW(ch, -16, clean);
                    let ex_style = GetWindowLongPtrW(ch, -20); // GWL_EXSTYLE
                    SetWindowLongPtrW(ch, -20, ex_style & !(0x00000301_u32 as isize));
                    // GWLP_HWNDPARENT = -8 (owned overlay window — works flawlessly with Qt6 D3D12 + WebView2!)
                    SetWindowLongPtrW(ch, -8, parent_hwnd);
                }
                if let Ok(mut st) = embedded_core_lock().lock() {
                    if st.pid == pid {
                        st.child_hwnd = docked_hwnd;
                        st.docked = true;
                        apply_embedded_window_pos(&st);
                    }
                }
                break;
            }
        }
        if docked_hwnd == 0 { return; }
        // Lockstep position/visibility/style follow loop (33ms) while docked
        let mut last_key = (i32::MIN, i32::MIN, 0, 0, false, false);
        let mut ticks: u32 = 0;
        loop {
            std::thread::sleep(std::time::Duration::from_millis(33));
            ticks = ticks.wrapping_add(1);
            let snap = embedded_core_lock().lock().ok().map(|s| s.clone());
            let Some(mut st) = snap else { break; };
            if st.pid != pid { break; }
            unsafe {
                let mut ch = docked_hwnd as *mut std::ffi::c_void;
                let par = st.parent_hwnd as *mut std::ffi::c_void;
                let alive = IsWindow(ch) != 0;
                // Periodically re-scan in case PCSX2/Qt6 replaced a splash/dialog HWND with the game viewport
                if !alive || ticks % 10 == 0 {
                    let mut ctx = FindPidWindowCtx { target_pid: pid, found_hwnd: 0, best_area: 0 };
                    EnumWindows(enum_find_pid_window, &mut ctx as *mut _ as isize);
                    if ctx.found_hwnd == 0 {
                        let mut any_ctx = FindAnyCoreWindowCtx { found_hwnd: 0, best_area: 0 };
                        EnumWindows(enum_find_any_core_window, &mut any_ctx as *mut _ as isize);
                        ctx.found_hwnd = any_ctx.found_hwnd;
                        ctx.best_area = any_ctx.best_area;
                    }
                    if ctx.found_hwnd != 0 && (!alive || (ctx.found_hwnd != docked_hwnd && ctx.best_area > docked_area)) {
                        docked_hwnd = ctx.found_hwnd;
                        docked_area = ctx.best_area;
                        ch = docked_hwnd as *mut std::ffi::c_void;
                        if let Ok(mut guard) = embedded_core_lock().lock() {
                            if guard.pid == pid {
                                guard.child_hwnd = docked_hwnd;
                                st.child_hwnd = docked_hwnd;
                            }
                        }
                        last_key = (i32::MIN, i32::MIN, 0, 0, false, false);
                    } else if !alive {
                        break;
                    }
                }
                if !st.docked {
                    last_key = (i32::MIN, i32::MIN, 0, 0, false, false);
                    continue;
                }
                let iconic = IsWindow(par) != 0 && IsIconic(par) != 0;
                let mut pt = WinPoint { x: st.x, y: st.y };
                if IsWindow(par) != 0 { ClientToScreen(par, &mut pt); }
                let cur_style = GetWindowLongPtrW(ch, -16);
                let style_bad = (cur_style & (0x00CF0000_u32 as isize)) != 0
                    || (cur_style & (0x40000000_u32 as isize)) != 0;
                let mut rect_drifted = false;
                if st.visible && !iconic && st.w >= 32 && st.h >= 32 {
                    let mut r = WinEmbedRect { left: 0, top: 0, right: 0, bottom: 0 };
                    if GetWindowRect(ch, &mut r) != 0 {
                        let rw = r.right - r.left;
                        let rh = r.bottom - r.top;
                        rect_drifted = (r.left - pt.x).abs() > 2
                            || (r.top - pt.y).abs() > 2
                            || (rw - st.w).abs() > 2
                            || (rh - st.h).abs() > 2;
                    }
                }
                let key = (pt.x, pt.y, st.w, st.h, st.visible, iconic);
                if key != last_key || style_bad || rect_drifted {
                    last_key = key;
                    apply_embedded_window_pos(&st);
                }
            }
        }
    });
}

fn kill_core_processes_by_name(core: &str) -> bool {
    let names: &[&str] = match core {
        "pcsx2" => &["pcsx2-qt.exe", "pcsx2.exe"],
        "xemu" => &["xemu.exe"],
        _ => &["pcsx2-qt.exe", "pcsx2.exe", "xemu.exe"],
    };
    let mut killed_any = false;
    for name in names {
        if let Ok(out) = Command::new("taskkill")
            .args(["/IM", name, "/F"])
            .no_window()
            .output()
        {
            if out.status.success() {
                killed_any = true;
            }
        }
    }
    killed_any
}

fn kill_embedded_core_proc() {
    let old_pid = {
        if let Ok(mut st) = embedded_core_lock().lock() {
            let p = st.pid;
            st.pid = 0;
            st.child_hwnd = 0;
            p
        } else {
            0
        }
    };
    if old_pid > 0 {
        let _ = Command::new("taskkill")
            .args(["/PID", &old_pid.to_string(), "/T", "/F"])
            .no_window()
            .output();
    }
    // Also clean up any orphaned PCSX2 processes that might hold locks on Mcd001/Mcd002.ps2
    if kill_core_processes_by_name("pcsx2") {
        std::thread::sleep(std::time::Duration::from_millis(250));
    }
}

#[tauri::command]
fn pc_core_embed_bounds(window: tauri::Window, x: f64, y: f64, w: f64, h: f64, visible: bool) -> serde_json::Value {
    let scale = window.scale_factor().unwrap_or(1.0);
    let px = (x * scale).round() as i32;
    let py = (y * scale).round() as i32;
    let pw = (w * scale).round() as i32;
    let ph = (h * scale).round() as i32;
    if let Ok(mut st) = embedded_core_lock().lock() {
        st.x = px;
        st.y = py;
        st.w = pw;
        st.h = ph;
        st.visible = visible;
        #[cfg(windows)]
        if st.docked {
            apply_embedded_window_pos(&st);
        }
        return serde_json::json!({ "ok": true, "docked": st.child_hwnd != 0 && st.docked });
    }
    serde_json::json!({ "ok": false })
}

#[tauri::command]
fn pc_core_embed_toggle_dock() -> serde_json::Value {
    #[cfg(windows)]
    {
        if let Ok(mut st) = embedded_core_lock().lock() {
            if st.child_hwnd == 0 {
                return serde_json::json!({ "ok": false, "docked": false });
            }
            let ch = st.child_hwnd as *mut std::ffi::c_void;
            unsafe {
                if IsWindow(ch) == 0 {
                    return serde_json::json!({ "ok": false, "docked": false });
                }
                if st.docked {
                    // Pop out to independent resizable window
                    SetWindowLongPtrW(ch, -8, 0); // clear GWLP_HWNDPARENT
                    let style = 0x10CF0000_u32 as isize; // WS_OVERLAPPEDWINDOW | WS_VISIBLE
                    SetWindowLongPtrW(ch, -16, style);
                    SetWindowPos(ch, std::ptr::null_mut(), 120, 80, 1280, 720, 0x0020 | 0x0040);
                    ShowWindow(ch, 5);
                    st.docked = false;
                } else {
                    // Re-dock as owned borderless overlay over Play Stage
                    let style = GetWindowLongPtrW(ch, -16);
                    let clean = (style & !(0x00CF0000_u32 as isize) & !(0x40000000_u32 as isize))
                        | (0x90000000_u32 as isize);
                    SetWindowLongPtrW(ch, -16, clean);
                    SetWindowLongPtrW(ch, -8, st.parent_hwnd);
                    st.docked = true;
                    apply_embedded_window_pos(&st);
                }
            }
            return serde_json::json!({ "ok": true, "docked": st.docked });
        }
    }
    serde_json::json!({ "ok": false, "docked": false })
}

#[cfg(windows)]
fn encode_hbitmap_to_jpeg_rs(hbm: *mut std::ffi::c_void, quality: u32) -> Vec<u8> {
    ensure_gdiplus();
    unsafe {
        let mut gp_bmp: *mut std::ffi::c_void = std::ptr::null_mut();
        let mut out_bytes = Vec::new();
        if GdipCreateBitmapFromHBITMAP(hbm, std::ptr::null_mut(), &mut gp_bmp) == 0 && !gp_bmp.is_null() {
            let mut stm: *mut std::ffi::c_void = std::ptr::null_mut();
            if CreateStreamOnHGlobal(std::ptr::null_mut(), 1, &mut stm) == 0 && !stm.is_null() {
                let clsid_jpeg = ComGuid { d1: 0x557CF401, d2: 0x1A04, d3: 0x11D3, d4: [0x9A, 0x73, 0x00, 0x00, 0xF8, 0x1E, 0xF3, 0x2E] };
                let guid_qual = ComGuid { d1: 0x1D5BE4B5, d2: 0xFA4A, d3: 0x452D, d4: [0x9C, 0xDD, 0x5D, 0xB3, 0x51, 0x05, 0xE7, 0xEB] };
                let q_val: u32 = quality.clamp(40, 92);
                let params = GdipEncoderParameters {
                    count: 1,
                    parameter: [GdipEncoderParameter {
                        guid: guid_qual,
                        number_of_values: 1,
                        value_type: 4,
                        value: &q_val,
                    }],
                };
                if GdipSaveImageToStream(gp_bmp, stm, &clsid_jpeg, &params) == 0 {
                    let mut hglob: *mut std::ffi::c_void = std::ptr::null_mut();
                    if GetHGlobalFromStream(stm, &mut hglob) == 0 && !hglob.is_null() {
                        let sz = GlobalSize(hglob);
                        let ptr = GlobalLock(hglob);
                        if !ptr.is_null() && sz > 0 && sz < 8_000_000 {
                            out_bytes = std::slice::from_raw_parts(ptr, sz).to_vec();
                        }
                        if !ptr.is_null() { GlobalUnlock(hglob); }
                    }
                }
                com_release(stm);
            }
            GdipDisposeImage(gp_bmp);
        }
        out_bytes
    }
}

/// Zero-permission native capture of ONLY the embedded PCSX2 / Xemu game window (NEVER full desktop!).
#[tauri::command]
fn pc_core_capture_frame(max_width: Option<u32>, quality: Option<u8>) -> serde_json::Value {
    #[cfg(not(windows))]
    let _ = (max_width, quality);
    #[cfg(windows)]
    {
        let mut hwnd_val = embedded_core_lock().lock().ok().map(|s| s.child_hwnd).unwrap_or(0);
        unsafe {
            if hwnd_val == 0 || IsWindow(hwnd_val as *mut std::ffi::c_void) == 0 || IsWindowVisible(hwnd_val as *mut std::ffi::c_void) == 0 {
                let mut any_ctx = FindAnyCoreWindowCtx { found_hwnd: 0, best_area: 0 };
                EnumWindows(enum_find_any_core_window, &mut any_ctx as *mut _ as isize);
                hwnd_val = any_ctx.found_hwnd;
            }
            if hwnd_val != 0 {
                let ch = hwnd_val as *mut std::ffi::c_void;
                if IsWindow(ch) != 0 && IsWindowVisible(ch) != 0 {
                    let mut cr = WinEmbedRect { left: 0, top: 0, right: 0, bottom: 0 };
                    if GetClientRect(ch, &mut cr) != 0 {
                        let cw = (cr.right - cr.left).max(0);
                        let chh = (cr.bottom - cr.top).max(0);
                        if cw >= 64 && chh >= 64 {
                            let mut pt = WinPoint { x: 0, y: 0 };
                            ClientToScreen(ch, &mut pt);
                            let mw = max_width.unwrap_or(960).clamp(320, 1280) as i32;
                            let tw = cw.min(mw);
                            let th = ((chh as i64 * tw as i64) / cw as i64).max(64) as i32;
                            let screen_dc = GetDC(std::ptr::null_mut());
                            if !screen_dc.is_null() {
                                let mem_dc = CreateCompatibleDC(screen_dc);
                                let hbm = CreateCompatibleBitmap(screen_dc, tw, th);
                                if !mem_dc.is_null() && !hbm.is_null() {
                                    let old = SelectObject(mem_dc, hbm);
                                    SetStretchBltMode(mem_dc, 3);
                                    // Prefer PrintWindow (strictly this game window, zero overlap bleed)
                                    let mut captured = false;
                                    let tmp_bm = CreateCompatibleBitmap(screen_dc, cw, chh);
                                    let tmp_dc = CreateCompatibleDC(screen_dc);
                                    if !tmp_bm.is_null() && !tmp_dc.is_null() {
                                        let old2 = SelectObject(tmp_dc, tmp_bm);
                                        if PrintWindow(ch, tmp_dc, 2) != 0 {
                                            captured = StretchBlt(mem_dc, 0, 0, tw, th, tmp_dc, 0, 0, cw, chh, 0x00CC0020) != 0;
                                        }
                                        SelectObject(tmp_dc, old2);
                                        DeleteDC(tmp_dc);
                                        DeleteObject(tmp_bm);
                                    }
                                    // Fallback strictly cropped to game client rect (NEVER full desktop!)
                                    if !captured {
                                        captured = StretchBlt(mem_dc, 0, 0, tw, th, screen_dc, pt.x, pt.y, cw, chh, 0x00CC0020) != 0;
                                    }
                                    SelectObject(mem_dc, old);
                                    let jpg = if captured {
                                        encode_hbitmap_to_jpeg_rs(hbm, quality.unwrap_or(72) as u32)
                                    } else {
                                        Vec::new()
                                    };
                                    DeleteObject(hbm);
                                    DeleteDC(mem_dc);
                                    ReleaseDC(std::ptr::null_mut(), screen_dc);
                                    if !jpg.is_empty() {
                                        return serde_json::json!({ "ok": true, "jpegBase64": b64_encode_rs(&jpg) });
                                    }
                                } else {
                                    if !hbm.is_null() { DeleteObject(hbm); }
                                    if !mem_dc.is_null() { DeleteDC(mem_dc); }
                                    ReleaseDC(std::ptr::null_mut(), screen_dc);
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    serde_json::json!({ "ok": false, "jpegBase64": "" })
}

#[tauri::command]
fn pc_core_embed_stop() -> serde_json::Value {
    kill_embedded_core_proc();
    serde_json::json!({ "ok": true })
}

#[tauri::command]
fn pc_core_embed_status() -> serde_json::Value {
    if let Ok(st) = embedded_core_lock().lock() {
        #[cfg(windows)]
        let alive = st.child_hwnd != 0 && unsafe { IsWindow(st.child_hwnd as *mut std::ffi::c_void) != 0 };
        #[cfg(not(windows))]
        let alive = false;
        return serde_json::json!({ "active": st.pid > 0, "docked": alive && st.docked, "pid": st.pid });
    }
    serde_json::json!({ "active": false, "docked": false, "pid": 0 })
}

#[tauri::command]
fn pc_cores_launch(
    window: tauri::Window,
    core: String,
    rom_path: String,
    netplay_role: Option<String>,
    embed: Option<bool>,
) -> serde_json::Value {
    let _ = netplay_role;
    #[cfg(not(windows))]
    let _ = &window;
    let do_embed = embed.unwrap_or(true);
    let c = core.to_lowercase();
    let root = pc_cores_root_rs();
    kill_embedded_core_proc();
    if c == "xemu" && kill_core_processes_by_name("xemu") {
        std::thread::sleep(std::time::Duration::from_millis(250));
    }
    if c == "xemu" {
        let dir = root.join("xemu");
        let bios_dir = dir.join("bios");
        let exe = find_file_by_ext_rs(&dir, &["xemu.exe"], &[], 0);
        if exe.is_empty() {
            return serde_json::json!({ "ok": false, "error": "Xemu is not installed yet." });
        }
        ensure_xemu_toml_rs(
            &dir,
            &find_file_by_ext_rs(&bios_dir, &[".bin"], &["mcpx"], 0),
            &find_file_by_ext_rs(&bios_dir, &[".bin"], &["complex", "flash", "4627", "bios"], 0),
        );
        let mut cmd = Command::new(&exe);
        if !do_embed { cmd.arg("-full-screen"); }
        cmd.arg("-config_path").arg(dir.join("xemu.toml"));
        if !rom_path.is_empty() { cmd.arg("-dvd_path").arg(&rom_path); }
        if let Some(par) = Path::new(&exe).parent() { cmd.current_dir(par); }
        match cmd.spawn() {
            Ok(child) => {
                let pid = child.id();
                #[cfg(windows)]
                if do_embed {
                    let parent_hwnd = window.hwnd().map(|h| h.0 as isize).unwrap_or(0);
                    if let Ok(mut st) = embedded_core_lock().lock() {
                        st.pid = pid;
                        st.child_hwnd = 0;
                        st.parent_hwnd = parent_hwnd;
                        st.docked = true;
                    }
                    dock_owned_overlay_rs(pid, parent_hwnd);
                }
                serde_json::json!({ "ok": true, "pid": pid, "embedded": do_embed })
            }
            Err(e) => serde_json::json!({ "ok": false, "error": e.to_string() }),
        }
    } else {
        let dir = root.join("pcsx2");
        let bios_dir = dir.join("bios");
        let exe = find_file_by_ext_rs(&dir, &["pcsx2-qt.exe", "pcsx2.exe"], &[], 0);
        if exe.is_empty() {
            return serde_json::json!({ "ok": false, "error": "PCSX2 is not installed yet." });
        }
        let exe_parent = Path::new(&exe).parent().unwrap_or(&dir);
        ensure_pcsx2_ini_rs(exe_parent, &bios_dir, do_embed);
        let final_rom = resolve_ps2_rom_path_rs(&rom_path);
        if !final_rom.is_empty() && !Path::new(&final_rom).is_file() {
            return serde_json::json!({ "ok": false, "error": format!("PS2 game file not found on disk: {final_rom}") });
        }
        let mut cmd = Command::new(&exe);
        if do_embed {
            cmd.args(["-nogui", "-batch", "-fastboot"]);
        } else {
            cmd.args(["-batch", "-fastboot", "-fullscreen"]);
        }
        if !final_rom.is_empty() { cmd.arg("--").arg(&final_rom); }
        cmd.current_dir(exe_parent);
        match cmd.spawn() {
            Ok(child) => {
                let pid = child.id();
                #[cfg(windows)]
                if do_embed {
                    let parent_hwnd = window.hwnd().map(|h| h.0 as isize).unwrap_or(0);
                    if let Ok(mut st) = embedded_core_lock().lock() {
                        st.pid = pid;
                        st.child_hwnd = 0;
                        st.parent_hwnd = parent_hwnd;
                        st.docked = true;
                    }
                    dock_owned_overlay_rs(pid, parent_hwnd);
                }
                serde_json::json!({ "ok": true, "pid": pid, "embedded": do_embed, "resolvedRom": final_rom })
            }
            Err(e) => serde_json::json!({ "ok": false, "error": e.to_string() }),
        }
    }
}

#[tauri::command]
fn pc_cores_savestate(action: String, b64_data: Option<String>, file_name: Option<String>) -> serde_json::Value {
    #[cfg(windows)]
    {
        let ss_dir = pc_cores_root_rs().join("pcsx2").join("sstates");
        let _ = fs::create_dir_all(&ss_dir);
        if action == "capture" {
            unsafe {
                send_hw_key_rs(0x70, true);
                std::thread::sleep(std::time::Duration::from_millis(60));
                send_hw_key_rs(0x70, false);
            }
            std::thread::sleep(std::time::Duration::from_millis(650));
            let mut newest: Option<(std::time::SystemTime, PathBuf)> = None;
            if let Ok(entries) = fs::read_dir(&ss_dir) {
                for e in entries.flatten() {
                    let p = e.path();
                    if p.extension().and_then(|s| s.to_str()).map(|s| s.eq_ignore_ascii_case("p2s")).unwrap_or(false) {
                        if let Ok(mt) = e.metadata().and_then(|m| m.modified()) {
                            if newest.as_ref().map(|(t, _)| mt > *t).unwrap_or(true) {
                                newest = Some((mt, p));
                            }
                        }
                    }
                }
            }
            if let Some((_, p)) = newest {
                if let Ok(bytes) = fs::read(&p) {
                    let fn_str = p.file_name().and_then(|s| s.to_str()).unwrap_or("netplay.p2s").to_string();
                    return serde_json::json!({ "ok": true, "fileName": fn_str, "b64": b64_encode_rs(&bytes) });
                }
            }
            return serde_json::json!({ "ok": false, "error": "No .p2s savestate found." });
        }
        if action == "apply" {
            let b64 = b64_data.unwrap_or_default();
            if b64.is_empty() {
                return serde_json::json!({ "ok": false, "error": "Empty savestate." });
            }
            let raw_fn = file_name.unwrap_or_else(|| "netplay_resync.p2s".to_string());
            let safe_fn = Path::new(&raw_fn).file_name().unwrap_or_default().to_owned();
            let dst = ss_dir.join(safe_fn);
            let bytes = b64_decode_rs(&b64);
            if fs::write(&dst, bytes).is_ok() {
                unsafe {
                    send_hw_key_rs(0x72, true);
                    std::thread::sleep(std::time::Duration::from_millis(60));
                    send_hw_key_rs(0x72, false);
                }
                return serde_json::json!({ "ok": true });
            }
            return serde_json::json!({ "ok": false, "error": "Failed to write savestate." });
        }
    }
    #[cfg(not(windows))]
    {
        let _ = (action, b64_data, file_name);
    }
    serde_json::json!({ "ok": false, "error": "Unsupported action." })
}

#[derive(Clone, Default)]
struct RomDownloadProgress {
    active: bool,
    done: bool,
    pct: u32,
    bytes_downloaded: u64,
    total_bytes: u64,
    file_path: String,
    error: String,
}

static ROM_DL_STATE: std::sync::OnceLock<Mutex<RomDownloadProgress>> = std::sync::OnceLock::new();

fn rom_dl_state() -> &'static Mutex<RomDownloadProgress> {
    ROM_DL_STATE.get_or_init(|| Mutex::new(RomDownloadProgress::default()))
}

fn sanitize_rom_filename_rs(raw: &str, fallback_ext: &str) -> String {
    let mut clean: String = raw
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if c.is_control() => '_',
            _ => c,
        })
        .collect();
    clean = clean.trim().trim_matches('.').to_string();
    if clean.is_empty() {
        clean = format!("game{fallback_ext}");
    }
    if !clean.contains('.') {
        clean.push_str(fallback_ext);
    }
    clean
}

fn extract_html_attr_rs(html: &str, attr_name: &str) -> Option<String> {
    let needle = format!("name=\"{attr_name}\"");
    let pos = html.find(&needle)?;
    let tail = &html[pos..];
    let vpos = tail.find("value=\"")?;
    let rest = &tail[vpos + 7..];
    let end = rest.find('"')?;
    Some(rest[..end].to_string())
}

fn run_curl_to_file_rs(url: &str, part_path: &Path, total_bytes_hint: u64) -> Result<(), String> {
    let _ = fs::remove_file(part_path);
    let mut child = Command::new(CURL_BIN)
        .args([
            "-L",
            "-sS",
            "--fail",
            "--connect-timeout",
            "25",
            "-A",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            "-o",
            &part_path.to_string_lossy(),
            url,
        ])
        .no_window()
        .spawn()
        .map_err(|e| format!("Failed to start curl.exe: {e}"))?;

    loop {
        if let Ok(meta) = fs::metadata(part_path) {
            let cur = meta.len();
            if let Ok(mut st) = rom_dl_state().lock() {
                st.bytes_downloaded = cur;
                if total_bytes_hint > 0 {
                    st.total_bytes = total_bytes_hint;
                    st.pct = ((cur.saturating_mul(100) / total_bytes_hint).min(99)) as u32;
                } else if cur > 0 {
                    st.pct = 15;
                }
            }
        }
        match child.try_wait() {
            Ok(Some(status)) => {
                if !status.success() {
                    return Err(format!("Download failed (curl exit code {:?}).", status.code()));
                }
                return Ok(());
            }
            Ok(None) => std::thread::sleep(std::time::Duration::from_millis(250)),
            Err(e) => return Err(format!("Download monitor error: {e}")),
        }
    }
}

#[tauri::command]
fn station_download_rom(payload: serde_json::Value) -> serde_json::Value {
    let url = payload.get("url").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
    let gdrive_id = payload.get("gdriveFileId").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
    let system = payload.get("system").and_then(|v| v.as_str()).unwrap_or("ps2").trim().to_lowercase();
    let dest_folder = payload.get("destFolder").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
    let fallback_ext = if system == "xbox" { ".xiso" } else { ".iso" };
    let raw_name = payload.get("fileName").and_then(|v| v.as_str()).unwrap_or("");
    let file_name = sanitize_rom_filename_rs(raw_name, fallback_ext);

    let dl_url = if !gdrive_id.is_empty() {
        format!("https://drive.usercontent.google.com/download?id={gdrive_id}&export=download&confirm=t")
    } else {
        url.clone()
    };
    if dl_url.is_empty() {
        return serde_json::json!({ "ok": false, "error": "Missing download URL." });
    }

    let target_dir = if !dest_folder.is_empty() {
        PathBuf::from(&dest_folder)
    } else {
        let base = std::env::var("LOCALAPPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(|_| std::env::temp_dir());
        base.join("mrtcade").join("roms").join(&system)
    };
    if let Err(e) = fs::create_dir_all(&target_dir) {
        return serde_json::json!({ "ok": false, "error": format!("Cannot create ROM folder: {e}") });
    }
    let dest_path = target_dir.join(&file_name);
    let dest_str = dest_path.to_string_lossy().to_string();

    if let Ok(meta) = fs::metadata(&dest_path) {
        if meta.is_file() && meta.len() > 65536 {
            if let Ok(mut st) = rom_dl_state().lock() {
                *st = RomDownloadProgress {
                    active: false,
                    done: true,
                    pct: 100,
                    bytes_downloaded: meta.len(),
                    total_bytes: meta.len(),
                    file_path: dest_str.clone(),
                    error: String::new(),
                };
            }
            return serde_json::json!({ "ok": true, "alreadyExists": true, "filePath": dest_str });
        }
    }

    if let Ok(mut st) = rom_dl_state().lock() {
        *st = RomDownloadProgress {
            active: true,
            done: false,
            pct: 1,
            bytes_downloaded: 0,
            total_bytes: 0,
            file_path: dest_str.clone(),
            error: String::new(),
        };
    }

    std::thread::spawn(move || {
        let part_path = dest_path.with_extension("mrtpart");
        // Probe Content-Length via HEAD so percentage bar is accurate
        let mut total_hint: u64 = 0;
        if let Ok(out) = Command::new(CURL_BIN)
            .args(["-sSI", "-L", "--connect-timeout", "15", "-A", "Mozilla/5.0", &dl_url])
            .no_window()
            .output()
        {
            let hdrs = String::from_utf8_lossy(&out.stdout);
            for line in hdrs.lines() {
                if line.to_ascii_lowercase().starts_with("content-length:") {
                    if let Ok(n) = line[15..].trim().parse::<u64>() {
                        if n > 65536 { total_hint = n; }
                    }
                }
            }
        }

        let mut res = run_curl_to_file_rs(&dl_url, &part_path, total_hint);

        // If Google Drive returned an HTML virus-scan warning page, extract confirm + uuid and retry
        if res.is_ok() && !gdrive_id.is_empty() {
            if let Ok(meta) = fs::metadata(&part_path) {
                if meta.len() < 256 * 1024 {
                    if let Ok(raw) = fs::read_to_string(&part_path) {
                        let low = raw.to_ascii_lowercase();
                        if low.contains("<html") || low.contains("<!doctype html") {
                            let conf = extract_html_attr_rs(&raw, "confirm").unwrap_or_else(|| "t".to_string());
                            let uuid = extract_html_attr_rs(&raw, "uuid");
                            if let Some(u) = uuid {
                                let retry_url = format!(
                                    "https://drive.usercontent.google.com/download?id={gdrive_id}&export=download&confirm={conf}&uuid={u}"
                                );
                                res = run_curl_to_file_rs(&retry_url, &part_path, total_hint);
                            } else {
                                res = Err("Google Drive file is private or download quota exceeded. Make sure link sharing is 'Anyone with the link'.".to_string());
                            }
                        }
                    }
                }
            }
        }

        // Auto-detect CHD magic header ("MComprHD") so Google Drive .chd files never stay named .iso!
        let mut final_dest = dest_path.clone();
        if res.is_ok() {
            if let Ok(mut f) = fs::File::open(&part_path) {
                let mut head = [0u8; 256];
                let n = std::io::Read::read(&mut f, &mut head).unwrap_or(0);
                if n >= 8 && &head[0..8] == b"MComprHD" {
                    final_dest = dest_path.with_extension("chd");
                } else {
                    let probe = String::from_utf8_lossy(&head[..n]).trim_start().to_ascii_lowercase();
                    if probe.starts_with("<!doctype html") || probe.starts_with("<html") {
                        res = Err("Google Drive returned an HTML page instead of the ISO. Check sharing permissions or quota.".to_string());
                    }
                }
            }
        }

        match res {
            Ok(()) => {
                let _ = fs::remove_file(&final_dest);
                if let Err(e) = fs::rename(&part_path, &final_dest) {
                    if let Ok(mut st) = rom_dl_state().lock() {
                        st.active = false;
                        st.error = format!("Could not finalize ISO file: {e}");
                    }
                    return;
                }
                let final_len = fs::metadata(&final_dest).map(|m| m.len()).unwrap_or(0);
                if let Ok(mut st) = rom_dl_state().lock() {
                    st.active = false;
                    st.done = true;
                    st.pct = 100;
                    st.bytes_downloaded = final_len;
                    st.total_bytes = final_len;
                    st.file_path = final_dest.to_string_lossy().to_string();
                    st.error.clear();
                }
            }
            Err(err_msg) => {
                let _ = fs::remove_file(&part_path);
                if let Ok(mut st) = rom_dl_state().lock() {
                    st.active = false;
                    st.done = false;
                    st.error = err_msg;
                }
            }
        }
    });

    serde_json::json!({ "ok": true, "started": true, "filePath": dest_str })
}

#[tauri::command]
fn station_delete_rom_file(path: String) -> serde_json::Value {
    let target = PathBuf::from(path.trim());
    if !target.is_file() {
        return serde_json::json!({ "ok": true, "deleted": false });
    }
    let Ok(canon_t) = fs::canonicalize(&target) else {
        return serde_json::json!({ "ok": false, "error": "Invalid file path." });
    };
    let base = std::env::var("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| std::env::temp_dir());
    let roms_root = base.join("mrtcade").join("roms");
    let cores_root = pc_cores_root_rs();
    let allowed = [roms_root, cores_root].iter().any(|root| {
        if let Ok(cr) = fs::canonicalize(root) {
            canon_t.starts_with(&cr)
        } else {
            false
        }
    });
    if !allowed {
        return serde_json::json!({ "ok": false, "error": "Refusing to delete file outside mrtcade cache directory." });
    }
    match fs::remove_file(&canon_t) {
        Ok(_) => serde_json::json!({ "ok": true, "deleted": true }),
        Err(e) => serde_json::json!({ "ok": false, "error": e.to_string() }),
    }
}

#[tauri::command]
fn station_download_progress() -> serde_json::Value {
    let st = rom_dl_state().lock().map(|g| g.clone()).unwrap_or_default();
    serde_json::json!({
        "ok": true,
        "active": st.active,
        "done": st.done,
        "pct": st.pct,
        "bytesDownloaded": st.bytes_downloaded,
        "totalBytes": st.total_bytes,
        "filePath": st.file_path,
        "error": st.error,
    })
}

#[cfg(windows)]
mod win_tray {
    use std::ffi::c_void;
    use std::ptr;
    use std::sync::{Mutex, OnceLock};
    use tauri::Manager;

    const WM_USER: u32 = 0x0400;
    const WM_TRAY: u32 = WM_USER + 77;
    const WM_LBUTTONUP: isize = 0x0202;
    const WM_LBUTTONDBLCLK: isize = 0x0203;
    const WM_RBUTTONUP: isize = 0x0205;
    const WM_COMMAND: u32 = 0x0111;
    const WM_APP_SHOW_TRAY: u32 = WM_USER + 78;
    const WM_APP_HIDE_TRAY: u32 = WM_USER + 79;

    const NIM_ADD: u32 = 0x00000000;
    const NIM_DELETE: u32 = 0x00000002;
    const NIF_MESSAGE: u32 = 0x00000001;
    const NIF_ICON: u32 = 0x00000002;
    const NIF_TIP: u32 = 0x00000004;

    const MF_STRING: u32 = 0x00000000;
    const TPM_RIGHTBUTTON: u32 = 0x0002;
    const ID_OPEN: usize = 1001;
    const ID_QUIT: usize = 1002;

    #[repr(C)]
    struct WndClassW {
        style: u32,
        lpfn_wnd_proc: extern "system" fn(*mut c_void, u32, usize, isize) -> isize,
        cb_cls_extra: i32,
        cb_wnd_extra: i32,
        h_instance: *mut c_void,
        h_icon: *mut c_void,
        h_cursor: *mut c_void,
        hbr_background: *mut c_void,
        lpsz_menu_name: *const u16,
        lpsz_class_name: *const u16,
    }

    #[repr(C)]
    struct Point {
        x: i32,
        y: i32,
    }

    #[repr(C)]
    struct Msg {
        hwnd: *mut c_void,
        message: u32,
        w_param: usize,
        l_param: isize,
        time: u32,
        pt: Point,
    }

    #[repr(C)]
    struct NotifyIconDataW {
        cb_size: u32,
        h_wnd: *mut c_void,
        u_id: u32,
        u_flags: u32,
        u_callback_message: u32,
        h_icon: *mut c_void,
        sz_tip: [u16; 128],
        dw_state: u32,
        dw_state_mask: u32,
        sz_info: [u16; 256],
        u_version: u32,
        sz_info_title: [u16; 64],
        dw_info_flags: u32,
        guid_item: [u8; 16],
        h_balloon_icon: *mut c_void,
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn GetModuleHandleW(name: *const u16) -> *mut c_void;
    }

    #[link(name = "user32")]
    extern "system" {
        fn RegisterClassW(wc: *const WndClassW) -> u16;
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
        fn DefWindowProcW(hwnd: *mut c_void, msg: u32, w: usize, l: isize) -> isize;
        fn GetMessageW(msg: *mut Msg, hwnd: *mut c_void, min: u32, max: u32) -> i32;
        fn TranslateMessage(msg: *const Msg) -> i32;
        fn DispatchMessageW(msg: *const Msg) -> isize;
        fn PostMessageW(hwnd: *mut c_void, msg: u32, w: usize, l: isize) -> i32;
        fn CreatePopupMenu() -> *mut c_void;
        fn AppendMenuW(hmenu: *mut c_void, flags: u32, id: usize, text: *const u16) -> i32;
        fn TrackPopupMenu(hmenu: *mut c_void, flags: u32, x: i32, y: i32, res: i32, hwnd: *mut c_void, rect: *const c_void) -> i32;
        fn DestroyMenu(hmenu: *mut c_void) -> i32;
        fn GetCursorPos(pt: *mut Point) -> i32;
        fn SetForegroundWindow(hwnd: *mut c_void) -> i32;
        fn LoadIconW(hinst: *mut c_void, name: *const u16) -> *mut c_void;
    }

    #[link(name = "shell32")]
    extern "system" {
        fn Shell_NotifyIconW(dw_message: u32, lp_data: *mut NotifyIconDataW) -> i32;
        fn ExtractIconW(hinst: *mut c_void, exe_path: *const u16, icon_index: u32) -> *mut c_void;
    }

    struct TrayState {
        hwnd: usize,
        app: Option<tauri::AppHandle>,
        icon_added: bool,
    }

    fn state() -> &'static Mutex<TrayState> {
        static S: OnceLock<Mutex<TrayState>> = OnceLock::new();
        S.get_or_init(|| Mutex::new(TrayState { hwnd: 0, app: None, icon_added: false }))
    }

    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    unsafe fn make_nid(hwnd: *mut c_void) -> NotifyIconDataW {
        let mut nid: NotifyIconDataW = std::mem::zeroed();
        nid.cb_size = std::mem::size_of::<NotifyIconDataW>() as u32;
        nid.h_wnd = hwnd;
        nid.u_id = 1;
        nid.u_flags = NIF_MESSAGE | NIF_ICON | NIF_TIP;
        nid.u_callback_message = WM_TRAY;
        let exe = std::env::current_exe().ok();
        let mut hicon: *mut c_void = ptr::null_mut();
        if let Some(p) = exe {
            let pw = wide(&p.to_string_lossy());
            let ex = ExtractIconW(GetModuleHandleW(ptr::null()), pw.as_ptr(), 0);
            if (ex as usize) > 1 {
                hicon = ex;
            }
        }
        if hicon.is_null() {
            hicon = LoadIconW(ptr::null_mut(), 32512usize as *const u16); // IDI_APPLICATION
        }
        nid.h_icon = hicon;
        let tip = "mrtcade (System Tray)";
        for (i, ch) in tip.encode_utf16().take(127).enumerate() {
            nid.sz_tip[i] = ch;
        }
        nid
    }

    fn restore_main_window() {
        hide_tray();
        if let Ok(st) = state().lock() {
            if let Some(ref app) = st.app {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.show();
                    let _ = w.unminimize();
                    let _ = w.set_focus();
                }
            }
        }
    }

    fn quit_app() {
        hide_tray();
        crate::lrps2_host::lrps2_stop();
        crate::swanstation_host::swanstation_stop();
        crate::ppsspp_host::ppsspp_stop();
        if let Ok(st) = state().lock() {
            if let Some(ref app) = st.app {
                app.exit(0);
            }
        }
    }

    extern "system" fn wnd_proc(hwnd: *mut c_void, msg: u32, w: usize, l: isize) -> isize {
        unsafe {
            match msg {
                WM_APP_SHOW_TRAY => {
                    if let Ok(mut st) = state().lock() {
                        if !st.icon_added {
                            let mut nid = make_nid(hwnd);
                            Shell_NotifyIconW(NIM_ADD, &mut nid);
                            st.icon_added = true;
                        }
                    }
                    0
                }
                WM_APP_HIDE_TRAY => {
                    if let Ok(mut st) = state().lock() {
                        if st.icon_added {
                            let mut nid: NotifyIconDataW = std::mem::zeroed();
                            nid.cb_size = std::mem::size_of::<NotifyIconDataW>() as u32;
                            nid.h_wnd = hwnd;
                            nid.u_id = 1;
                            Shell_NotifyIconW(NIM_DELETE, &mut nid);
                            st.icon_added = false;
                        }
                    }
                    0
                }
                WM_TRAY => {
                    if l == WM_LBUTTONUP || l == WM_LBUTTONDBLCLK {
                        restore_main_window();
                    } else if l == WM_RBUTTONUP {
                        let hmenu = CreatePopupMenu();
                        if !hmenu.is_null() {
                            let open_txt = wide("Open mrtcade");
                            let quit_txt = wide("Quit mrtcade");
                            AppendMenuW(hmenu, MF_STRING, ID_OPEN, open_txt.as_ptr());
                            AppendMenuW(hmenu, MF_STRING, ID_QUIT, quit_txt.as_ptr());
                            let mut pt = Point { x: 0, y: 0 };
                            GetCursorPos(&mut pt);
                            SetForegroundWindow(hwnd);
                            TrackPopupMenu(hmenu, TPM_RIGHTBUTTON, pt.x, pt.y, 0, hwnd, ptr::null());
                            DestroyMenu(hmenu);
                        }
                    }
                    0
                }
                WM_COMMAND => {
                    let cmd = w & 0xffff;
                    if cmd == ID_OPEN {
                        restore_main_window();
                    } else if cmd == ID_QUIT {
                        quit_app();
                    }
                    0
                }
                _ => DefWindowProcW(hwnd, msg, w, l),
            }
        }
    }

    fn ensure_thread() -> usize {
        if let Ok(st) = state().lock() {
            if st.hwnd != 0 {
                return st.hwnd;
            }
        }
        let (tx, rx) = std::sync::mpsc::channel::<usize>();
        std::thread::spawn(move || unsafe {
            let hinst = GetModuleHandleW(ptr::null());
            let cls = wide("MrtcadeTrayHostWnd");
            let wc = WndClassW {
                style: 0,
                lpfn_wnd_proc: wnd_proc,
                cb_cls_extra: 0,
                cb_wnd_extra: 0,
                h_instance: hinst,
                h_icon: ptr::null_mut(),
                h_cursor: ptr::null_mut(),
                hbr_background: ptr::null_mut(),
                lpsz_menu_name: ptr::null(),
                lpsz_class_name: cls.as_ptr(),
            };
            RegisterClassW(&wc);
            let title = wide("mrtcade_tray");
            let hwnd = CreateWindowExW(
                0,
                cls.as_ptr(),
                title.as_ptr(),
                0,
                0,
                0,
                0,
                0,
                ptr::null_mut(),
                ptr::null_mut(),
                hinst,
                ptr::null_mut(),
            );
            if let Ok(mut st) = state().lock() {
                st.hwnd = hwnd as usize;
            }
            let _ = tx.send(hwnd as usize);
            let mut msg: Msg = std::mem::zeroed();
            while GetMessageW(&mut msg, ptr::null_mut(), 0, 0) > 0 {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        });
        rx.recv_timeout(std::time::Duration::from_secs(2)).unwrap_or(0)
    }

    pub fn show_tray(app: tauri::AppHandle) {
        if let Ok(mut st) = state().lock() {
            st.app = Some(app);
        }
        let hwnd = ensure_thread();
        if hwnd != 0 {
            unsafe {
                PostMessageW(hwnd as *mut c_void, WM_APP_SHOW_TRAY, 0, 0);
            }
        }
    }

    pub fn hide_tray() {
        let hwnd = state().lock().map(|st| st.hwnd).unwrap_or(0);
        if hwnd != 0 {
            unsafe {
                PostMessageW(hwnd as *mut c_void, WM_APP_HIDE_TRAY, 0, 0);
            }
        }
    }
}

#[tauri::command]
fn window_minimize(app: tauri::AppHandle) -> serde_json::Value {
    #[cfg(windows)]
    {
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.hide();
        }
        win_tray::show_tray(app);
        return serde_json::json!({ "ok": true, "tray": true });
    }
    #[cfg(not(windows))]
    {
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.minimize();
        }
        serde_json::json!({ "ok": true, "tray": false })
    }
}

#[tauri::command]
fn window_close(app: tauri::AppHandle) -> serde_json::Value {
    #[cfg(windows)]
    win_tray::hide_tray();
    lrps2_host::lrps2_stop();
    swanstation_host::swanstation_stop();
    ppsspp_host::ppsspp_stop();
    app.exit(0);
    serde_json::json!({ "ok": true })
}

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
            exe_dir: String::new(),
            steam_app_id: String::new(),
            start_epoch: 0,
            last_finished_id: String::new(),
            last_finished_sec: 0,
            last_finished_at: 0,
        }),
    };

    tauri::Builder::default()
        .manage(rpc_state)
        .manage(station_state)
        .setup(|app| {
            let mut auto_bp = false;
            if let Ok(path) = prefs_file_path(app.handle()) {
                if let Ok(raw) = fs::read_to_string(&path) {
                    if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
                        if val.get("bpAlwaysStart").and_then(|v| v.as_bool()) == Some(true)
                            && val.get("profileConfigured").and_then(|v| v.as_bool()) != Some(false)
                        {
                            auto_bp = true;
                        }
                    }
                }
            }
            if let Some(mut win_cfg) = app.config().app.windows.first().cloned() {
                if auto_bp {
                    win_cfg.fullscreen = true;
                }
                let _ = tauri::WebviewWindowBuilder::from_config(app.handle(), &win_cfg)?
                    .initialization_script_for_all_frames(YT_CLEAN_INIT_SCRIPT)
                    .build()?;
            }
            // Connect Discord Rich Presence asynchronously off the main thread so window boot is instant
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                let rpc = handle.state::<DiscordRpcState>();
                send_discord_activity(&rpc, "Browsing Library", "mrtcade · Native Rust", 0);
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_runtime_info,
            poll_native_gamepads,
            load_prefs,
            save_prefs,
            load_highscores,
            save_highscores,
            set_fullscreen,
            window_minimize,
            window_close,
            set_discord_presence,
            station_load_config,
            station_save_config,
            load_media_cache,
            save_media_cache,
            station_pick_folder,
            station_pick_file,
            station_init_root,
            station_detect_emulators,
            station_steam_playtime,
            station_steam_library,
            station_steam_downloads,
            station_scan,
            station_launch,
            station_download_rom,
            station_download_progress,
            station_delete_rom_file,
            station_active,
            station_kill,
            remote_inject_input,
            remote_capture_frame,
            remote_capture_audio,
            remote_pad_status,
            pc_cores_status,
            pc_cores_apply_network,
            pc_cores_install,
            pc_cores_import_bios,
            pc_cores_launch,
            pc_core_embed_bounds,
            pc_core_embed_toggle_dock,
            pc_core_capture_frame,
            pc_core_embed_stop,
            pc_core_embed_status,
            pc_cores_savestate,
            lrps2_host::lrps2_status,
            lrps2_host::lrps2_install,
            lrps2_host::lrps2_start,
            lrps2_host::lrps2_stop,
            lrps2_host::lrps2_poll_frame,
            lrps2_host::lrps2_set_input,
            lrps2_host::lrps2_set_port_input,
            lrps2_host::lrps2_set_stream_audio,
            lrps2_host::lrps2_poll_audio,
            lrps2_host::lrps2_read_ram,
            lrps2_host::lrps2_set_volume,
            lrps2_host::lrps2_set_paused,
            lrps2_host::lrps2_reset,
            lrps2_host::lrps2_save_state,
            lrps2_host::lrps2_load_state,
            swanstation_host::swanstation_status,
            swanstation_host::swanstation_install,
            swanstation_host::swanstation_start,
            swanstation_host::swanstation_stop,
            swanstation_host::swanstation_poll_frame,
            swanstation_host::swanstation_set_input,
            swanstation_host::swanstation_read_ram,
            swanstation_host::swanstation_write_ram,
            swanstation_host::swanstation_save_state,
            swanstation_host::swanstation_load_state,
            swanstation_host::swanstation_swap_disc,
            swanstation_host::swanstation_set_volume,
            swanstation_host::swanstation_set_paused,
            swanstation_host::swanstation_reset,
            swanstation_host::swanstation_import_bios,
            swanstation_host::swanstation_list_memcards,
            swanstation_host::swanstation_read_memcard,
            swanstation_host::swanstation_write_memcard,
            ppsspp_host::ppsspp_status,
            ppsspp_host::ppsspp_install,
            ppsspp_host::ppsspp_write_net_config,
            ppsspp_host::ppsspp_start,
            ppsspp_host::ppsspp_stop,
            ppsspp_host::ppsspp_poll_frame,
            ppsspp_host::ppsspp_set_input,
            ppsspp_host::ppsspp_set_volume,
            ppsspp_host::ppsspp_set_paused,
            ppsspp_host::ppsspp_reset,
            vlan_switch::vlan_start,
            vlan_switch::vlan_stop,
            vlan_switch::vlan_poll_tx,
            vlan_switch::vlan_inject_rx,
            vlan_switch::vlan_status,
            gdrive_oauth_wait
        ])
        .run(tauri::generate_context!())
        .expect("mrtcade Rust masaüstü uygulaması başlatılamadı");
}
