import { LibretroWasmCore, nativeGetGamepads } from './libretro-wasm-core';

export { nativeGetGamepads };

/**
 * PS1 Libretro Core (pcsx_rearmed WASM) backed by the unified LibretroWasmCore.
 */
export class Ps1LibretroCore extends LibretroWasmCore {
  constructor(volume = 0.7, coreBaseUrl = '', soloNativeLoop = true) {
    super({ system: 'ps1', volume, coreBaseUrl, soloNativeLoop });
  }
}
