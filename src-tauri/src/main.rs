#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::path::PathBuf;
use tauri::{Manager, Window};

fn prefs_file_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("config dir error: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("mkdir error: {e}"))?;
    Ok(dir.join("prefs.json"))
}

#[tauri::command]
fn get_runtime_info() -> serde_json::Value {
    serde_json::json!({
        "runtime": "rust-tauri",
        "version": env!("CARGO_PKG_VERSION"),
        "os": std::env::consts::OS,
        "arch": std::env::consts::ARCH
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

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            get_runtime_info,
            load_prefs,
            save_prefs,
            set_fullscreen
        ])
        .run(tauri::generate_context!())
        .expect("mrtcade Rust masaüstü uygulaması başlatılamadı");
}
