//! Cross-platform zero-driver Virtual L2 Ethernet Switch for Xbox (Xemu UDP) & PS2 (PCSX2 wpcap shim).
//! Includes a built-in Virtual DHCP (DISCOVER -> OFFER -> REQUEST -> ACK) & ARP responder for 10.64.0.x.

use std::collections::VecDeque;
use std::fs;
use std::net::UdpSocket;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU16, AtomicU8, Ordering};
use std::sync::{Mutex, OnceLock};
use std::thread;
use std::time::Duration;

const MAX_QUEUE_FRAMES: usize = 256;
const DEFAULT_SWITCH_PORT: u16 = 17490;
const DEFAULT_EMU_PORT: u16 = 17491;
const GATEWAY_IP: [u8; 4] = [10, 64, 0, 1];
const GATEWAY_MAC: [u8; 6] = [0x02, 0x4D, 0x52, 0x54, 0x00, 0x01];

struct VlanState {
    running: AtomicBool,
    peer_slot: AtomicU8,
    switch_port: AtomicU16,
    emu_port: AtomicU16,
    core: Mutex<String>,
    tx_queue: Mutex<VecDeque<Vec<u8>>>,
    socket: Mutex<Option<UdpSocket>>,
    handle: Mutex<Option<thread::JoinHandle<()>>>,
}

static VLAN: OnceLock<VlanState> = OnceLock::new();

fn vlan_state() -> &'static VlanState {
    VLAN.get_or_init(|| VlanState {
        running: AtomicBool::new(false),
        peer_slot: AtomicU8::new(0),
        switch_port: AtomicU16::new(DEFAULT_SWITCH_PORT),
        emu_port: AtomicU16::new(DEFAULT_EMU_PORT),
        core: Mutex::new(String::new()),
        tx_queue: Mutex::new(VecDeque::with_capacity(64)),
        socket: Mutex::new(None),
        handle: Mutex::new(None),
    })
}

pub fn slot_to_ip(slot: u8) -> [u8; 4] {
    let host_octet = 10u8.saturating_add(slot.min(15));
    [10, 64, 0, host_octet]
}

pub fn slot_to_mac(slot: u8) -> [u8; 6] {
    [0x00, 0x50, 0xF2, 0x4D, 0x52, 0x10u8.saturating_add(slot.min(15))]
}

fn ip_str(ip: [u8; 4]) -> String {
    format!("{}.{}.{}.{}", ip[0], ip[1], ip[2], ip[3])
}

fn mac_str(mac: [u8; 6]) -> String {
    format!(
        "{:02X}:{:02X}:{:02X}:{:02X}:{:02X}:{:02X}",
        mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]
    )
}

fn ipv4_checksum(hdr: &[u8]) -> u16 {
    let mut sum: u32 = 0;
    let mut i = 0;
    while i + 1 < hdr.len() {
        sum += u16::from_be_bytes([hdr[i], hdr[i + 1]]) as u32;
        i += 2;
    }
    if hdr.len() % 2 == 1 {
        sum += (hdr[hdr.len() - 1] as u32) << 8;
    }
    while (sum >> 16) != 0 {
        sum = (sum & 0xFFFF) + (sum >> 16);
    }
    !(sum as u16)
}

/// Respond to local ARP requests asking for the virtual gateway (10.64.0.1).
fn maybe_build_arp_reply(frame: &[u8]) -> Option<Vec<u8>> {
    if frame.len() < 42 {
        return None;
    }
    // EtherType ARP = 0x0806
    if frame[12] != 0x08 || frame[13] != 0x06 {
        return None;
    }
    let oper = u16::from_be_bytes([frame[20], frame[21]]);
    if oper != 1 {
        return None;
    }
    let tpa = &frame[38..42];
    if tpa != GATEWAY_IP {
        return None;
    }
    let mut out = vec![0u8; 42];
    out[0..6].copy_from_slice(&frame[6..12]);
    out[6..12].copy_from_slice(&GATEWAY_MAC);
    out[12..14].copy_from_slice(&[0x08, 0x06]);
    out[14..20].copy_from_slice(&[0x00, 0x01, 0x08, 0x00, 0x06, 0x04]);
    out[20..22].copy_from_slice(&[0x00, 0x02]); // reply
    out[22..28].copy_from_slice(&GATEWAY_MAC);
    out[28..32].copy_from_slice(&GATEWAY_IP);
    out[32..38].copy_from_slice(&frame[22..28]);
    out[38..42].copy_from_slice(&frame[28..32]);
    Some(out)
}

/// Respond to BOOTP/DHCP DISCOVER (53=1) or REQUEST (53=3) with OFFER (53=2) / ACK (53=5).
fn maybe_build_dhcp_reply(frame: &[u8], assigned_ip: [u8; 4]) -> Option<Vec<u8>> {
    if frame.len() < 14 + 20 + 8 + 240 {
        return None;
    }
    // IPv4 EtherType 0x0800
    if frame[12] != 0x08 || frame[13] != 0x00 {
        return None;
    }
    let ihl = ((frame[14] & 0x0F) as usize) * 4;
    if ihl < 20 || frame[23] != 17 {
        return None; // not UDP
    }
    let udp_off = 14 + ihl;
    if frame.len() < udp_off + 8 + 240 {
        return None;
    }
    let dst_port = u16::from_be_bytes([frame[udp_off + 2], frame[udp_off + 3]]);
    if dst_port != 67 {
        return None;
    }
    let bootp_off = udp_off + 8;
    if frame[bootp_off] != 1 {
        return None; // not BOOTREQUEST
    }
    // DHCP magic cookie 99.130.83.99
    if frame[bootp_off + 236..bootp_off + 240] != [99, 130, 83, 99] {
        return None;
    }
    let mut msg_type = 0u8;
    let mut idx = bootp_off + 240;
    while idx < frame.len() {
        let code = frame[idx];
        if code == 255 {
            break;
        }
        if code == 0 {
            idx += 1;
            continue;
        }
        if idx + 1 >= frame.len() {
            break;
        }
        let len = frame[idx + 1] as usize;
        if idx + 2 + len > frame.len() {
            break;
        }
        if code == 53 && len >= 1 {
            msg_type = frame[idx + 2];
        }
        idx += 2 + len;
    }
    let reply_type = match msg_type {
        1 => 2u8, // DISCOVER -> OFFER
        3 => 5u8, // REQUEST -> ACK
        _ => return None,
    };

    let client_mac = &frame[bootp_off + 28..bootp_off + 34];
    let xid = &frame[bootp_off + 4..bootp_off + 8];
    let flags = &frame[bootp_off + 10..bootp_off + 12];

    let mut bootp = vec![0u8; 240 + 3 + 6 + 6 + 6 + 6 + 6 + 1];
    bootp[0] = 2; // BOOTREPLY
    bootp[1] = 1; // Ethernet
    bootp[2] = 6; // MAC len
    bootp[4..8].copy_from_slice(xid);
    bootp[10..12].copy_from_slice(flags);
    bootp[16..20].copy_from_slice(&assigned_ip); // yiaddr
    bootp[20..24].copy_from_slice(&GATEWAY_IP); // siaddr
    bootp[28..34].copy_from_slice(client_mac);
    bootp[236..240].copy_from_slice(&[99, 130, 83, 99]);

    let mut o = 240;
    // Option 53: DHCP Message Type
    bootp[o..o + 3].copy_from_slice(&[53, 1, reply_type]);
    o += 3;
    // Option 54: Server Identifier
    bootp[o..o + 2].copy_from_slice(&[54, 4]);
    bootp[o + 2..o + 6].copy_from_slice(&GATEWAY_IP);
    o += 6;
    // Option 51: Lease time (86400s)
    bootp[o..o + 6].copy_from_slice(&[51, 4, 0x00, 0x01, 0x51, 0x80]);
    o += 6;
    // Option 1: Subnet Mask 255.255.255.0
    bootp[o..o + 6].copy_from_slice(&[1, 4, 255, 255, 255, 0]);
    o += 6;
    // Option 3: Router / Gateway
    bootp[o..o + 2].copy_from_slice(&[3, 4]);
    bootp[o + 2..o + 6].copy_from_slice(&GATEWAY_IP);
    o += 6;
    // Option 6: DNS Server
    bootp[o..o + 2].copy_from_slice(&[6, 4]);
    bootp[o + 2..o + 6].copy_from_slice(&GATEWAY_IP);
    o += 6;
    // End
    bootp[o] = 255;

    let udp_len = (8 + bootp.len()) as u16;
    let ip_len = (20 + udp_len) as u16;
    let mut eth = vec![0u8; 14 + ip_len as usize];
    // Broadcast destination so client receives OFFER/ACK before IP is bound
    eth[0..6].copy_from_slice(&[0xFF; 6]);
    eth[6..12].copy_from_slice(&GATEWAY_MAC);
    eth[12..14].copy_from_slice(&[0x08, 0x00]);
    // IPv4 header
    eth[14] = 0x45;
    eth[16..18].copy_from_slice(&ip_len.to_be_bytes());
    eth[22] = 64;
    eth[23] = 17; // UDP
    eth[26..30].copy_from_slice(&GATEWAY_IP);
    eth[30..34].copy_from_slice(&[255, 255, 255, 255]);
    let csum = ipv4_checksum(&eth[14..34]);
    eth[24..26].copy_from_slice(&csum.to_be_bytes());
    // UDP header
    eth[34..36].copy_from_slice(&67u16.to_be_bytes());
    eth[36..38].copy_from_slice(&68u16.to_be_bytes());
    eth[38..40].copy_from_slice(&udp_len.to_be_bytes());
    // UDP checksum 0 (valid optional for IPv4)
    eth[42..].copy_from_slice(&bootp);
    Some(eth)
}

fn pc_cores_root() -> PathBuf {
    #[cfg(windows)]
    {
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            return PathBuf::from(local).join("mrtcade").join("pc-cores");
        }
    }
    if let Ok(home) = std::env::var("HOME") {
        return PathBuf::from(home).join(".local/share/mrtcade/pc-cores");
    }
    PathBuf::from("pc-cores")
}

fn patch_xemu_vlan(switch_port: u16, emu_port: u16) {
    let xemu_dir = pc_cores_root().join("xemu");
    let _ = fs::create_dir_all(&xemu_dir);
    let toml_path = xemu_dir.join("xemu.toml");
    let existing = fs::read_to_string(&toml_path).unwrap_or_default();
    let mut kept: Vec<String> = Vec::new();
    let mut in_net = false;
    for line in existing.lines() {
        let t = line.trim();
        if t.starts_with('[') && t.ends_with(']') {
            in_net = t.eq_ignore_ascii_case("[net]") || t.eq_ignore_ascii_case("[net.udp]");
            if in_net {
                continue;
            }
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
    kept.push("backend = 'udp'".to_string());
    kept.push(String::new());
    kept.push("[net.udp]".to_string());
    kept.push(format!("bind_addr = '127.0.0.1:{emu_port}'"));
    kept.push(format!("remote_addr = '127.0.0.1:{switch_port}'"));
    let _ = fs::write(toml_path, kept.join("\n") + "\n");
}

fn patch_pcsx2_vlan(switch_port: u16, emu_port: u16, assigned_ip: &str, assigned_mac: &str) {
    let pcsx2_dir = pc_cores_root().join("pcsx2");
    let _ = fs::create_dir_all(pcsx2_dir.join("inis"));
    // Deploy zero-driver wpcap.dll shim if bundled beside the executable or in scripts/
    #[cfg(windows)]
    {
        let candidates = [
            std::env::current_exe()
                .ok()
                .and_then(|p| p.parent().map(|d| d.join("mrtcade_wpcap.dll"))),
            Some(PathBuf::from("scripts").join("mrtcade_wpcap.dll")),
        ];
        let dst = pcsx2_dir.join("wpcap.dll");
        for cand in candidates.into_iter().flatten() {
            if cand.is_file() {
                let _ = fs::copy(&cand, &dst);
                break;
            }
        }
    }
    let meta = serde_json::json!({
        "switchPort": switch_port,
        "emuPort": emu_port,
        "assignedIp": assigned_ip,
        "assignedMac": assigned_mac,
        "gatewayIp": "10.64.0.1",
    });
    let _ = fs::write(pcsx2_dir.join("mrtcade-vlan.json"), meta.to_string());
    let ini_path = pcsx2_dir.join("inis").join("PCSX2.ini");
    let cur = fs::read_to_string(&ini_path).unwrap_or_default();
    let mut updated = crate::ini_set_key_rs(&cur, "DEV9/Eth", "EthEnable", "true");
    updated = crate::ini_set_key_rs(&updated, "DEV9/Eth", "EthApi", "PCAP Switched");
    updated = crate::ini_set_key_rs(&updated, "DEV9/Eth", "EthDevice", "mrtcade-vlan");
    let _ = fs::write(Path::new(&ini_path), updated);
}

#[tauri::command]
pub fn vlan_start(peer_slot: u8, core: String) -> serde_json::Value {
    let _ = vlan_stop();
    let st = vlan_state();
    let slot = peer_slot.min(15);
    let ip = slot_to_ip(slot);
    let mac = slot_to_mac(slot);
    let ip_s = ip_str(ip);
    let mac_s = mac_str(mac);

    let sock = match UdpSocket::bind(format!("127.0.0.1:{DEFAULT_SWITCH_PORT}"))
        .or_else(|_| UdpSocket::bind("127.0.0.1:0"))
    {
        Ok(s) => s,
        Err(e) => return serde_json::json!({ "ok": false, "error": format!("VLAN bind failed: {e}") }),
    };
    let switch_port = sock.local_addr().map(|a| a.port()).unwrap_or(DEFAULT_SWITCH_PORT);
    let emu_port = DEFAULT_EMU_PORT;
    let _ = sock.set_read_timeout(Some(Duration::from_millis(12)));
    let rx_sock = match sock.try_clone() {
        Ok(s) => s,
        Err(e) => return serde_json::json!({ "ok": false, "error": format!("VLAN socket clone failed: {e}") }),
    };

    st.peer_slot.store(slot, Ordering::SeqCst);
    st.switch_port.store(switch_port, Ordering::SeqCst);
    st.emu_port.store(emu_port, Ordering::SeqCst);
    if let Ok(mut c) = st.core.lock() {
        *c = core.to_lowercase();
    }
    if let Ok(mut q) = st.tx_queue.lock() {
        q.clear();
    }
    if let Ok(mut s) = st.socket.lock() {
        *s = Some(sock);
    }
    st.running.store(true, Ordering::SeqCst);

    let c_lower = core.to_lowercase();
    if c_lower == "xemu" || c_lower == "xbox" {
        patch_xemu_vlan(switch_port, emu_port);
    } else if c_lower == "pcsx2" || c_lower == "ps2" {
        patch_pcsx2_vlan(switch_port, emu_port, &ip_s, &mac_s);
    }

    let jh = thread::Builder::new()
        .name("mrtcade-vlan".into())
        .spawn(move || {
            let mut buf = [0u8; 2048];
            let st = vlan_state();
            while st.running.load(Ordering::Relaxed) {
                match rx_sock.recv_from(&mut buf) {
                    Ok((n, src)) if n >= 14 => {
                        let frame = &buf[..n];
                        let cur_slot = st.peer_slot.load(Ordering::Relaxed);
                        let assigned = slot_to_ip(cur_slot);
                        if let Some(arp_rep) = maybe_build_arp_reply(frame) {
                            let _ = rx_sock.send_to(&arp_rep, src);
                            continue;
                        }
                        if let Some(dhcp_rep) = maybe_build_dhcp_reply(frame, assigned) {
                            let _ = rx_sock.send_to(&dhcp_rep, src);
                            continue;
                        }
                        if let Ok(mut q) = st.tx_queue.lock() {
                            if q.len() >= MAX_QUEUE_FRAMES {
                                q.pop_front();
                            }
                            q.push_back(frame.to_vec());
                        }
                    }
                    Ok(_) => {}
                    Err(e)
                        if e.kind() == std::io::ErrorKind::WouldBlock
                            || e.kind() == std::io::ErrorKind::TimedOut => {}
                    Err(_) => {
                        thread::sleep(Duration::from_millis(5));
                    }
                }
            }
        })
        .ok();
    if let Ok(mut h) = st.handle.lock() {
        *h = jh;
    }

    serde_json::json!({
        "ok": true,
        "running": true,
        "core": c_lower,
        "peerSlot": slot,
        "switchPort": switch_port,
        "emuPort": emu_port,
        "assignedIp": ip_s,
        "assignedMac": mac_s,
        "gatewayIp": "10.64.0.1",
    })
}

#[tauri::command]
pub fn vlan_stop() -> serde_json::Value {
    let st = vlan_state();
    st.running.store(false, Ordering::SeqCst);
    if let Ok(mut h) = st.handle.lock() {
        if let Some(jh) = h.take() {
            let _ = jh.join();
        }
    }
    if let Ok(mut s) = st.socket.lock() {
        *s = None;
    }
    if let Ok(mut q) = st.tx_queue.lock() {
        q.clear();
    }
    serde_json::json!({ "ok": true, "running": false })
}

#[tauri::command]
pub fn vlan_poll_tx() -> tauri::ipc::Response {
    let st = vlan_state();
    if !st.running.load(Ordering::Relaxed) {
        return tauri::ipc::Response::new(Vec::<u8>::new());
    }
    let frames: Vec<Vec<u8>> = if let Ok(mut q) = st.tx_queue.lock() {
        q.drain(..).collect()
    } else {
        Vec::new()
    };
    if frames.is_empty() {
        return tauri::ipc::Response::new(Vec::<u8>::new());
    }
    let mut out = Vec::with_capacity(frames.iter().map(|f| 2 + f.len()).sum());
    for f in frames {
        if f.len() <= u16::MAX as usize {
            out.extend_from_slice(&(f.len() as u16).to_le_bytes());
            out.extend_from_slice(&f);
        }
    }
    tauri::ipc::Response::new(out)
}

#[tauri::command]
pub fn vlan_inject_rx(frames: Vec<u8>) -> serde_json::Value {
    let st = vlan_state();
    if !st.running.load(Ordering::Relaxed) || frames.len() < 2 {
        return serde_json::json!({ "ok": false, "injected": 0 });
    }
    let emu_port = st.emu_port.load(Ordering::Relaxed);
    let target = format!("127.0.0.1:{emu_port}");
    let mut injected = 0usize;
    if let Ok(guard) = st.socket.lock() {
        if let Some(sock) = guard.as_ref() {
            let mut off = 0usize;
            while off + 2 <= frames.len() {
                let len = u16::from_le_bytes([frames[off], frames[off + 1]]) as usize;
                off += 2;
                if len == 0 || off + len > frames.len() {
                    break;
                }
                if sock.send_to(&frames[off..off + len], &target).is_ok() {
                    injected += 1;
                }
                off += len;
            }
        }
    }
    serde_json::json!({ "ok": true, "injected": injected })
}

#[tauri::command]
pub fn vlan_status() -> serde_json::Value {
    let st = vlan_state();
    let slot = st.peer_slot.load(Ordering::Relaxed);
    let running = st.running.load(Ordering::Relaxed);
    let core = st.core.lock().map(|c| c.clone()).unwrap_or_default();
    let queued = st.tx_queue.lock().map(|q| q.len()).unwrap_or(0);
    serde_json::json!({
        "ok": true,
        "running": running,
        "core": core,
        "peerSlot": slot,
        "switchPort": st.switch_port.load(Ordering::Relaxed),
        "emuPort": st.emu_port.load(Ordering::Relaxed),
        "assignedIp": ip_str(slot_to_ip(slot)),
        "assignedMac": mac_str(slot_to_mac(slot)),
        "queuedTx": queued,
    })
}
