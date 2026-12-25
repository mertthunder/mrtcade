//! Minimal zero-dependency WinPcap C ABI shim for PCSX2 DEV9 Virtual LAN.
//! Exposes a single virtual adapter `mrtcade-vlan` backed by localhost UDP.

use std::ffi::{c_char, c_int, c_uint, c_void, CString};
use std::fs;
use std::net::UdpSocket;
use std::ptr;

const DEFAULT_SWITCH_PORT: u16 = 17490;
const DEFAULT_EMU_PORT: u16 = 17491;
const DLT_EN10MB: c_int = 1;

#[repr(C)]
pub struct TimeVal {
    pub tv_sec: i32,
    pub tv_usec: i32,
}

#[repr(C)]
pub struct PcapPkthdr {
    pub ts: TimeVal,
    pub caplen: c_uint,
    pub len: c_uint,
}

#[repr(C)]
pub struct PcapAddr {
    pub next: *mut PcapAddr,
    pub addr: *mut c_void,
    pub netmask: *mut c_void,
    pub broadaddr: *mut c_void,
    pub dstaddr: *mut c_void,
}

#[repr(C)]
pub struct PcapIf {
    pub next: *mut PcapIf,
    pub name: *mut c_char,
    pub description: *mut c_char,
    pub addresses: *mut PcapAddr,
    pub flags: c_uint,
}

#[repr(C)]
pub struct PcapStat {
    pub ps_recv: c_uint,
    pub ps_drop: c_uint,
    pub ps_ifdrop: c_uint,
}

pub struct PcapHandle {
    sock: UdpSocket,
    switch_addr: String,
    rx_buf: Vec<u8>,
    last_hdr: PcapPkthdr,
    err_buf: [u8; 256],
    pkts_recv: c_uint,
}

fn read_ports() -> (u16, u16) {
    let paths = ["mrtcade-vlan.json", "..\\mrtcade-vlan.json"];
    for p in paths {
        if let Ok(raw) = fs::read_to_string(p) {
            let sw = parse_json_u16(&raw, "switchPort").unwrap_or(DEFAULT_SWITCH_PORT);
            let em = parse_json_u16(&raw, "emuPort").unwrap_or(DEFAULT_EMU_PORT);
            return (sw, em);
        }
    }
    (DEFAULT_SWITCH_PORT, DEFAULT_EMU_PORT)
}

fn parse_json_u16(raw: &str, key: &str) -> Option<u16> {
    let needle = format!("\"{key}\"");
    let idx = raw.find(&needle)?;
    let rest = &raw[idx + needle.len()..];
    let colon = rest.find(':')?;
    let digits: String = rest[colon + 1..]
        .chars()
        .skip_while(|c| c.is_whitespace())
        .take_while(|c| c.is_ascii_digit())
        .collect();
    digits.parse::<u16>().ok()
}

fn write_err(buf: *mut c_char, msg: &str) {
    if buf.is_null() {
        return;
    }
    let bytes = msg.as_bytes();
    let take = bytes.len().min(255);
    unsafe {
        ptr::copy_nonoverlapping(bytes.as_ptr(), buf as *mut u8, take);
        *((buf as *mut u8).add(take)) = 0;
    }
}

#[no_mangle]
pub extern "C" fn pcap_lib_version() -> *const c_char {
    b"mrtcade-wpcap 3.4.0 (zero-driver UDP virtual switch)\0".as_ptr() as *const c_char
}

#[no_mangle]
pub extern "C" fn pcap_findalldevs(alldevsp: *mut *mut PcapIf, errbuf: *mut c_char) -> c_int {
    if alldevsp.is_null() {
        write_err(errbuf, "alldevsp is null");
        return -1;
    }
    let name = CString::new("mrtcade-vlan").unwrap();
    let desc = CString::new("mrtcade Virtual LAN").unwrap();
    let dev = Box::new(PcapIf {
        next: ptr::null_mut(),
        name: name.into_raw(),
        description: desc.into_raw(),
        addresses: ptr::null_mut(),
        flags: 0,
    });
    unsafe {
        *alldevsp = Box::into_raw(dev);
    }
    0
}

#[no_mangle]
pub extern "C" fn pcap_freealldevs(mut alldevs: *mut PcapIf) {
    unsafe {
        while !alldevs.is_null() {
            let dev = Box::from_raw(alldevs);
            alldevs = dev.next;
            if !dev.name.is_null() {
                drop(CString::from_raw(dev.name));
            }
            if !dev.description.is_null() {
                drop(CString::from_raw(dev.description));
            }
        }
    }
}

#[no_mangle]
pub extern "C" fn pcap_open_live(
    _device: *const c_char,
    _snaplen: c_int,
    _promisc: c_int,
    _to_ms: c_int,
    errbuf: *mut c_char,
) -> *mut PcapHandle {
    let (sw_port, emu_port) = read_ports();
    let sock = match UdpSocket::bind(format!("127.0.0.1:{emu_port}"))
        .or_else(|_| UdpSocket::bind("127.0.0.1:0"))
    {
        Ok(s) => s,
        Err(e) => {
            write_err(errbuf, &format!("UDP bind failed: {e}"));
            return ptr::null_mut();
        }
    };
    let _ = sock.set_nonblocking(true);
    let h = Box::new(PcapHandle {
        sock,
        switch_addr: format!("127.0.0.1:{sw_port}"),
        rx_buf: vec![0u8; 4096],
        last_hdr: PcapPkthdr {
            ts: TimeVal { tv_sec: 0, tv_usec: 0 },
            caplen: 0,
            len: 0,
        },
        err_buf: [0u8; 256],
        pkts_recv: 0,
    });
    Box::into_raw(h)
}

#[no_mangle]
pub extern "C" fn pcap_setnonblock(p: *mut PcapHandle, nonblock: c_int, _errbuf: *mut c_char) -> c_int {
    if p.is_null() {
        return -1;
    }
    unsafe {
        let _ = (*p).sock.set_nonblocking(nonblock != 0);
    }
    0
}

#[no_mangle]
pub extern "C" fn pcap_next_ex(
    p: *mut PcapHandle,
    pkt_header: *mut *mut PcapPkthdr,
    pkt_data: *mut *const u8,
) -> c_int {
    if p.is_null() || pkt_header.is_null() || pkt_data.is_null() {
        return -1;
    }
    unsafe {
        let h = &mut *p;
        match h.sock.recv(&mut h.rx_buf) {
            Ok(n) if n > 0 => {
                h.last_hdr.caplen = n as c_uint;
                h.last_hdr.len = n as c_uint;
                h.pkts_recv = h.pkts_recv.wrapping_add(1);
                *pkt_header = &mut h.last_hdr;
                *pkt_data = h.rx_buf.as_ptr();
                1
            }
            Ok(_) => 0,
            Err(ref e)
                if e.kind() == std::io::ErrorKind::WouldBlock
                    || e.kind() == std::io::ErrorKind::TimedOut =>
            {
                0
            }
            Err(_) => 0,
        }
    }
}

#[no_mangle]
pub extern "C" fn pcap_sendpacket(p: *mut PcapHandle, buf: *const u8, size: c_int) -> c_int {
    if p.is_null() || buf.is_null() || size <= 0 {
        return -1;
    }
    unsafe {
        let h = &mut *p;
        let slice = std::slice::from_raw_parts(buf, size as usize);
        match h.sock.send_to(slice, &h.switch_addr) {
            Ok(_) => 0,
            Err(e) => {
                write_err(h.err_buf.as_mut_ptr() as *mut c_char, &format!("send failed: {e}"));
                -1
            }
        }
    }
}

#[no_mangle]
pub extern "C" fn pcap_datalink(_p: *mut PcapHandle) -> c_int {
    DLT_EN10MB
}

#[no_mangle]
pub extern "C" fn pcap_stats(p: *mut PcapHandle, ps: *mut PcapStat) -> c_int {
    if p.is_null() || ps.is_null() {
        return -1;
    }
    unsafe {
        (*ps).ps_recv = (*p).pkts_recv;
        (*ps).ps_drop = 0;
        (*ps).ps_ifdrop = 0;
    }
    0
}

#[no_mangle]
pub extern "C" fn pcap_geterr(p: *mut PcapHandle) -> *mut c_char {
    if p.is_null() {
        return ptr::null_mut();
    }
    unsafe { (*p).err_buf.as_mut_ptr() as *mut c_char }
}

#[no_mangle]
pub extern "C" fn pcap_close(p: *mut PcapHandle) {
    if !p.is_null() {
        unsafe {
            drop(Box::from_raw(p));
        }
    }
}
