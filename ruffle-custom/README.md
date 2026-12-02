# Custom Deterministic Ruffle WASM (`ruffle-custom`)

This directory contains the patch specification and build script for compiling a deterministic **Ruffle** Flash emulator (Rust → WebAssembly) tailored for **mrtcade**.

## Why a Custom Ruffle Build?

Stock Ruffle already works with mrtcade's iframe deterministic clock/PRNG shim and Zero-Desync 60fps Host Stream mode. For deeper engine-level determinism in dual-emulator Lockstep + Seed mode, only **3 hooks** are patched in Ruffle's Rust source:

1. **`core/src/context.rs` / `PlayerBuilder` (Seeded PRNG):**
   - Seeds `SmallRng::seed_from_u64(master_seed)` instead of system entropy so AVM1 and AVM2 share identical random sequences.
2. **`web/packages/core/src/ruffle-player.ts` + `web/src/lib.rs` (Virtual Clock & Manual Tick):**
   - Accepts `{ masterSeed, baseTimestampMs, manualTick: true }` and exposes `player.mrtStepFrame(dtMs)` so lockstep frames step synchronously.
3. **Frame-Locked Mouse & State Checksum (`mrtSetMouse` & `mrtGetStateHash`):**
   - Injects normalized pointer coordinates directly into Ruffle `PlayerEvent` and exposes an unsigned 32-bit RNG/frame state hash.

## Building

Requires **Rust + Cargo + `wasm32-unknown-unknown`**:

```powershell
cd ruffle-custom
.\build-ruffle.ps1
```

The script automatically installs `wasm-bindgen-cli` if missing, shallow-clones upstream Ruffle, applies the deterministic patch, compiles `ruffle_web`, and copies the output into `../server/public/ruffle/`.
