import type { RomInfo } from '../types';

/**
 * Generates a real, playable 2-Player NES ROM (iNES Mapper 0, NROM-128) in pure 6502 machine code.
 * - Reads both NES Controller 1 ($4016) and Controller 2 ($4017) every VBlank NMI
 * - Renders Player 1 (Cyan Ship/Tank) and Player 2 (Orange/Red Ship/Tank) + Energy Orb via OAM DMA ($4014)
 * - Supports D-Pad movement + A/B turbo boost for both players simultaneously!
 */
export function createBuiltInNesRom(): RomInfo {
  // iNES Header (16 bytes) + 16KB PRG-ROM + 8KB CHR-ROM = 24,592 bytes
  const prgSize = 16384;
  const chrSize = 8192;
  const rom = new Uint8Array(16 + prgSize + chrSize);

  // 1. iNES Header: "NES\x1A", 1x 16KB PRG, 1x 8KB CHR, Horizontal mirroring, Mapper 0
  rom[0] = 0x4e; // 'N'
  rom[1] = 0x45; // 'E'
  rom[2] = 0x53; // 'S'
  rom[3] = 0x1a;
  rom[4] = 1; // 16KB PRG-ROM ($C000-$FFFF)
  rom[5] = 1; // 8KB CHR-ROM ($0000-$1FFF)
  rom[6] = 0x01; // Vertical mirroring
  rom[7] = 0x00;

  const prg = new Uint8Array(rom.buffer, 16, prgSize);
  const chr = new Uint8Array(rom.buffer, 16 + prgSize, chrSize);

  // 2. Populate CHR-ROM tiles (8x8 2bpp NES tiles)
  // Tile 1: Solid Border Block
  const tile1 = [
    0xff, 0xc3, 0xa5, 0x99, 0x99, 0xa5, 0xc3, 0xff,
    0xff, 0xff, 0xdb, 0xe7, 0xe7, 0xdb, 0xff, 0xff,
  ];
  // Tile 2: Player Ship / Tank Icon
  const tile2 = [
    0x18, 0x3c, 0x7e, 0xff, 0xff, 0x7e, 0x3c, 0x18,
    0x00, 0x18, 0x3c, 0x66, 0x66, 0x3c, 0x18, 0x00,
  ];
  // Tile 3: Energy Ball / Puck
  const tile3 = [
    0x3c, 0x7e, 0xff, 0xff, 0xff, 0xff, 0x7e, 0x3c,
    0x18, 0x3c, 0x66, 0x66, 0x66, 0x66, 0x3c, 0x18,
  ];
  chr.set(tile1, 16 * 1);
  chr.set(tile2, 16 * 2);
  chr.set(tile3, 16 * 3);

  // 3. Assemble 6502 PRG-ROM at $C000 (offset 0 in prg)
  // Zero-page variables:
  // $10: P1 buttons (A, B, Sel, Start, Up, Down, Left, Right -> bits 7..0)
  // $11: P2 buttons
  // $12: P1 X, $13: P1 Y
  // $14: P2 X, $15: P2 Y
  // $16: Ball X, $17: Ball Y, $18: Ball VX, $19: Ball VY
  // $1A: P1 Speed, $1B: P2 Speed
  let pc = 0;
  const emit = (...bytes: number[]) => {
    for (const b of bytes) prg[pc++] = b & 0xff;
  };

  // --- RESET handler at $C000 ---
  const resetAddr = 0xc000 + pc;
  emit(
    0x78,             // SEI
    0xd8,             // CLD
    0xa2, 0xff,       // LDX #$FF
    0x9a,             // TXS
    0xa9, 0x00,       // LDA #$00
    0x8d, 0x00, 0x20, // STA $2000 (PPUCTRL = 0)
    0x8d, 0x01, 0x20  // STA $2001 (PPUMASK = 0)
  );

  // Wait for 2 VBlanks
  // vwait1: BIT $2002; BPL vwait1
  emit(0x2c, 0x02, 0x20, 0x10, 0xfb);
  // vwait2: BIT $2002; BPL vwait2
  emit(0x2c, 0x02, 0x20, 0x10, 0xfb);

  // Clear RAM $0000-$07FF (and set $0200-$02FF OAM Y coords to $FE)
  emit(
    0xa2, 0x00,       // LDX #$00
    // clear_loop:
    0xa9, 0x00,       // LDA #$00
    0x95, 0x00,       // STA $00,X
    0xa9, 0xfe,       // LDA #$FE
    0x9d, 0x00, 0x02, // STA $0200,X
    0xe8,             // INX
    0xd0, 0xf4        // BNE clear_loop
  );

  // Load Palette into $3F00-$3F1F
  emit(
    0x2c, 0x02, 0x20, // BIT $2002
    0xa9, 0x3f,       // LDA #$3F
    0x8d, 0x06, 0x20, // STA $2006
    0xa9, 0x00,       // LDA #$00
    0x8d, 0x06, 0x20  // STA $2006
  );

  const palette = [
    // Background palettes
    0x0f, 0x11, 0x21, 0x30,
    0x0f, 0x16, 0x26, 0x30,
    0x0f, 0x19, 0x29, 0x30,
    0x0f, 0x00, 0x10, 0x30,
    // Sprite palettes:
    // Pal 0 (Player 1 - Cyan/Electric Blue)
    0x0f, 0x11, 0x2c, 0x30,
    // Pal 1 (Player 2 - Neon Crimson/Orange)
    0x0f, 0x16, 0x27, 0x30,
    // Pal 2 (Energy Ball - Gold/Yellow)
    0x0f, 0x18, 0x28, 0x30,
    // Pal 3
    0x0f, 0x14, 0x24, 0x30,
  ];
  for (const col of palette) {
    emit(0xa9, col, 0x8d, 0x07, 0x20); // LDA #col; STA $2007
  }

  // Draw arena border tiles on Nametable 0 ($2042..$205D top row, $2342..$235D bottom row)
  emit(
    0xa9, 0x20, 0x8d, 0x06, 0x20,
    0xa9, 0x42, 0x8d, 0x06, 0x20,
    0xa2, 0x1c, // LDX #28
    0xa9, 0x01, // LDA #Tile 1
    // top_loop:
    0x8d, 0x07, 0x20,
    0xca,
    0xd0, 0xfa,

    0xa9, 0x23, 0x8d, 0x06, 0x20,
    0xa9, 0x42, 0x8d, 0x06, 0x20,
    0xa2, 0x1c,
    0xa9, 0x01,
    // bot_loop:
    0x8d, 0x07, 0x20,
    0xca,
    0xd0, 0xfa
  );

  // Initialize Player 1 & Player 2 & Ball positions
  emit(
    0xa9, 0x38, 0x85, 0x12, // P1 X = 56
    0xa9, 0x70, 0x85, 0x13, // P1 Y = 112
    0xa9, 0xc0, 0x85, 0x14, // P2 X = 192
    0xa9, 0x70, 0x85, 0x15, // P2 Y = 112
    0xa9, 0x7c, 0x85, 0x16, // Ball X = 124
    0xa9, 0x70, 0x85, 0x17, // Ball Y = 112
    0xa9, 0x02, 0x85, 0x18, // Ball VX = +2
    0xa9, 0x01, 0x85, 0x19  // Ball VY = +1
  );

  // Reset scroll & enable NMI + Sprites + Background
  emit(
    0xa9, 0x00,
    0x8d, 0x05, 0x20, // PPUSCROLL X = 0
    0x8d, 0x05, 0x20, // PPUSCROLL Y = 0
    0xa9, 0x80,
    0x8d, 0x00, 0x20, // PPUCTRL = NMI enabled
    0xa9, 0x1e,
    0x8d, 0x01, 0x20  // PPUMASK = Show BG + Sprites
  );

  // Infinite main loop: JMP forever
  const foreverAddr = 0xc000 + pc;
  emit(0x4c, foreverAddr & 0xff, (foreverAddr >> 8) & 0xff);

  // --- NMI Handler (runs once every 60Hz VBlank frame) ---
  const nmiAddr = 0xc000 + pc;

  // 1. Trigger OAM DMA from page $02 ($0200-$02FF)
  emit(
    0xa9, 0x00,
    0x8d, 0x03, 0x20, // OAMADDR = 0
    0xa9, 0x02,
    0x8d, 0x14, 0x40  // OAMDMA = $02
  );

  // 2. Strobe & Read Controller 1 ($4016 -> $10) and Controller 2 ($4017 -> $11)
  emit(
    0xa9, 0x01,
    0x8d, 0x16, 0x40,
    0xa9, 0x00,
    0x8d, 0x16, 0x40,
    0xa2, 0x08,       // LDX #8
    // read_p1:
    0xad, 0x16, 0x40, // LDA $4016
    0x4a,             // LSR A
    0x26, 0x10,       // ROL $10
    0xca,             // DEX
    0xd0, 0xf7,       // BNE read_p1

    0xa2, 0x08,       // LDX #8
    // read_p2:
    0xad, 0x17, 0x40, // LDA $4017
    0x4a,             // LSR A
    0x26, 0x11,       // ROL $11
    0xca,             // DEX
    0xd0, 0xf7        // BNE read_p2
  );

  // Helper to emit movement logic for a player:
  // Buttons bitmask in $10/$11 after 8 ROLs:
  // Bit 7: A, Bit 6: B, Bit 5: Select, Bit 4: Start, Bit 3: Up, Bit 2: Down, Bit 1: Left, Bit 0: Right
  const emitPlayerMove = (btnZp: number, xZp: number, yZp: number, spdZp: number) => {
    // Speed = 2 normally, or 4 if A or B (bits 7 or 6) held!
    emit(
      0xa9, 0x02,       // LDA #2
      0x85, spdZp,      // STA spdZp
      0xa5, btnZp,      // LDA btnZp
      0x29, 0xc0,       // AND #$C0 (A or B)
      0xf0, 0x04,       // BEQ no_boost
      0xa9, 0x04,       // LDA #4
      0x85, spdZp,      // STA spdZp
      // no_boost:
      // UP (Bit 3 = $08):
      0xa5, btnZp,
      0x29, 0x08,
      0xf0, 0x07,       // BEQ skip_up
      0xa5, yZp,
      0x38,             // SEC
      0xe5, spdZp,      // SBC spdZp
      0x85, yZp,
      // skip_up:
      // DOWN (Bit 2 = $04):
      0xa5, btnZp,
      0x29, 0x04,
      0xf0, 0x07,       // BEQ skip_down
      0xa5, yZp,
      0x18,             // CLC
      0x65, spdZp,      // ADC spdZp
      0x85, yZp,
      // skip_down:
      // LEFT (Bit 1 = $02):
      0xa5, btnZp,
      0x29, 0x02,
      0xf0, 0x07,       // BEQ skip_left
      0xa5, xZp,
      0x38,             // SEC
      0xe5, spdZp,      // SBC spdZp
      0x85, xZp,
      // skip_left:
      // RIGHT (Bit 0 = $01):
      0xa5, btnZp,
      0x29, 0x01,
      0xf0, 0x07,       // BEQ skip_right
      0xa5, xZp,
      0x18,             // CLC
      0x65, spdZp,      // ADC spdZp
      0x85, xZp
      // skip_right:
    );
  };

  emitPlayerMove(0x10, 0x12, 0x13, 0x1a); // Move Player 1
  emitPlayerMove(0x11, 0x14, 0x15, 0x1b); // Move Player 2

  // 3. Move Energy Ball ($16 = X, $17 = Y)
  emit(
    0xa5, 0x16, 0x18, 0x65, 0x18, 0x85, 0x16, // Ball X += VX
    0xa5, 0x17, 0x18, 0x65, 0x19, 0x85, 0x17, // Ball Y += VY
    // Bounce Y if < 24 or > 200
    0xc9, 0xc8, 0x90, 0x06, // CMP #200; BCC check_top
    0xa9, 0xff, 0x85, 0x19, // VY = -1
    0xc9, 0x18, 0xb0, 0x04, // CMP #24; BCS done_ball
    0xa9, 0x01, 0x85, 0x19  // VY = +1
  );

  // 4. Write Sprites to OAM buffer ($0200..$020F)
  // Sprite 0: Player 1 (Y=$13, Tile=2, Attr=0, X=$12)
  // Sprite 1: Player 2 (Y=$15, Tile=2, Attr=1, X=$14)
  // Sprite 2: Energy Ball (Y=$17, Tile=3, Attr=2, X=$16)
  emit(
    // P1 Sprite
    0xa5, 0x13, 0x8d, 0x00, 0x02,
    0xa9, 0x02, 0x8d, 0x01, 0x02,
    0xa9, 0x00, 0x8d, 0x02, 0x02,
    0xa5, 0x12, 0x8d, 0x03, 0x02,
    // P2 Sprite
    0xa5, 0x15, 0x8d, 0x04, 0x02,
    0xa9, 0x02, 0x8d, 0x05, 0x02,
    0xa9, 0x01, 0x8d, 0x06, 0x02,
    0xa5, 0x14, 0x8d, 0x07, 0x02,
    // Ball Sprite
    0xa5, 0x17, 0x8d, 0x08, 0x02,
    0xa9, 0x03, 0x8d, 0x09, 0x02,
    0xa9, 0x02, 0x8d, 0x0a, 0x02,
    0xa5, 0x16, 0x8d, 0x0b, 0x02,

    // Reset PPU scroll at end of NMI
    0x2c, 0x02, 0x20,
    0xa9, 0x00,
    0x8d, 0x05, 0x20,
    0x8d, 0x05, 0x20,
    0x40 // RTI
  );

  // 4. Interrupt vectors at $FFFA-$FFFF (offset $3FFA in 16KB PRG)
  prg[0x3ffa] = nmiAddr & 0xff;
  prg[0x3ffb] = (nmiAddr >> 8) & 0xff;
  prg[0x3ffc] = resetAddr & 0xff;
  prg[0x3ffd] = (resetAddr >> 8) & 0xff;
  prg[0x3ffe] = resetAddr & 0xff;
  prg[0x3fff] = (resetAddr >> 8) & 0xff;

  return {
    name: 'P2P-Arena-Test-2P.nes (Dahili 2 Kişilik Test ROM)',
    size: rom.byteLength,
    hash: computeRomHash(rom),
    consoleType: 'nes',
    data: rom,
    isBuiltIn: true,
  };
}

/**
 * Fast deterministic FNV-1a 32-bit hex hash for ROM verification & Savestate checks
 */
export function computeRomHash(data: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < data.length; i++) {
    hash ^= data[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

