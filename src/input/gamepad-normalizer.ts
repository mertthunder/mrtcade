/**
 * Normalizes non-standard Bluetooth HID gamepads (specifically PS5 DualSense & PS4 DualShock 4
 * over Windows Bluetooth in Chromium / WebView2) into the W3C Standard 17-button / 4-axis Gamepad layout.
 *
 * Why this is needed:
 * Over USB, DualSense reports `mapping: "standard"`.
 * Over Bluetooth on Windows, Chromium exposes DualSense as `mapping: ""` (raw DirectInput/HID):
 * - Face buttons are rotated: 0=Square, 1=Cross, 2=Circle, 3=Triangle, 4=L1, 5=R1, 6=L2, 7=R2,
 *   8=Create, 9=Options, 10=L3, 11=R3, 12=PS, 13=Touchpad.
 * - D-Pad is encoded in `axes[9]` as an 8-way HAT switch where neutral is +3.285 (NOT 0!):
 *   Up=-1.0, Up-Right=-0.714, Right=-0.428, Down-Right=-0.143, Down=+0.143,
 *   Down-Left=+0.428, Left=+0.714, Up-Left=+1.0.
 * - Right stick is on axes[2] & axes[5], analog L2/R2 rest at -1.0 on axes[3] & axes[4].
 */

function btn(pressed: boolean, value?: number): GamepadButton {
  const v = value !== undefined ? Math.max(0, Math.min(1, value)) : pressed ? 1 : 0;
  return {
    pressed: pressed || v > 0.5,
    touched: pressed || v > 0.05,
    value: v,
  };
}

function decodeHatAxis(v: number | undefined): { up: boolean; down: boolean; left: boolean; right: boolean } {
  if (v === undefined || Number.isNaN(v) || v > 1.2 || v < -1.2) {
    return { up: false, down: false, left: false, right: false };
  }
  // 8-way HAT values spaced by 2/7 (~0.2857):
  // -1.000 = U, -0.714 = UR, -0.429 = R, -0.143 = DR, +0.143 = D, +0.429 = DL, +0.714 = L, +1.000 = UL
  const near = (target: number) => Math.abs(v - target) < 0.14;
  const up = near(-1.0) || near(-0.714) || near(1.0);
  const right = near(-0.714) || near(-0.429) || near(-0.143);
  const down = near(-0.143) || near(0.143) || near(0.429);
  const left = near(0.429) || near(0.714) || near(1.0);
  return { up, down, left, right };
}

function isSonyBtRawPad(pad: Gamepad): boolean {
  if (pad.mapping === 'standard') return false;
  const id = (pad.id || '').toLowerCase();
  const isSony =
    id.includes('054c') ||
    id.includes('dualsense') ||
    id.includes('dualshock') ||
    id.includes('wireless controller') ||
    id.includes('ps5') ||
    id.includes('ps4');
  if (isSony) return true;
  // Fallback heuristic: non-standard pad with 10+ axes where axes[9] is a HAT resting > 1.2 or in [-1..1]
  if (pad.axes.length >= 10 && pad.buttons.length >= 12 && pad.buttons.length <= 15) {
    return true;
  }
  return false;
}

export function normalizeGamepad(pad: Gamepad): Gamepad {
  if (!pad || pad.mapping === 'standard' || !isSonyBtRawPad(pad)) {
    return pad;
  }

  const rawB = pad.buttons;
  const rawA = pad.axes;
  const bPressed = (idx: number) => Boolean(rawB[idx] && (rawB[idx].pressed || rawB[idx].value > 0.5));

  // Analog trigger values: raw HID rests at -1.0 and goes to +1.0 when pulled
  const l2Analog = rawA.length >= 4 && rawA[3] !== undefined ? (rawA[3] + 1) * 0.5 : bPressed(6) ? 1 : 0;
  const r2Analog = rawA.length >= 5 && rawA[4] !== undefined ? (rawA[4] + 1) * 0.5 : bPressed(7) ? 1 : 0;
  const l2Val = Math.max(bPressed(6) ? 1 : 0, l2Analog > 0.08 ? l2Analog : 0);
  const r2Val = Math.max(bPressed(7) ? 1 : 0, r2Analog > 0.08 ? r2Analog : 0);

  const hat = decodeHatAxis(rawA.length >= 10 ? rawA[9] : undefined);

  // Map raw Sony BT DirectInput layout -> W3C Standard 17-button layout:
  // 0=Cross(A), 1=Circle(B), 2=Square(X), 3=Triangle(Y), 4=L1, 5=R1, 6=L2, 7=R2,
  // 8=Create(Back), 9=Options(Start), 10=L3, 11=R3, 12=Up, 13=Down, 14=Left, 15=Right, 16=PS
  const stdButtons: GamepadButton[] = [
    btn(bPressed(1)),              // 0: A / Cross
    btn(bPressed(2)),              // 1: B / Circle
    btn(bPressed(0)),              // 2: X / Square
    btn(bPressed(3)),              // 3: Y / Triangle
    btn(bPressed(4)),              // 4: L1 / LB
    btn(bPressed(5)),              // 5: R1 / RB
    btn(bPressed(6) || l2Val > 0.35, l2Val), // 6: L2 / LT
    btn(bPressed(7) || r2Val > 0.35, r2Val), // 7: R2 / RT
    btn(bPressed(8)),              // 8: Create / Share / Back
    btn(bPressed(9)),              // 9: Options / Start
    btn(bPressed(10)),             // 10: L3
    btn(bPressed(11)),             // 11: R3
    btn(hat.up),                   // 12: D-Pad Up
    btn(hat.down),                 // 13: D-Pad Down
    btn(hat.left),                 // 14: D-Pad Left
    btn(hat.right),                // 15: D-Pad Right
    btn(bPressed(12) || bPressed(13)), // 16: PS / Guide
  ];

  // Standard 4 axes: [LX, LY, RX, RY]
  const lx = rawA[0] ?? 0;
  const ly = rawA[1] ?? 0;
  const rx = rawA.length >= 6 ? (rawA[2] ?? 0) : (rawA[2] ?? 0);
  const ry = rawA.length >= 6 ? (rawA[5] ?? 0) : (rawA[3] ?? 0);

  return {
    id: pad.id,
    index: pad.index,
    connected: pad.connected,
    timestamp: pad.timestamp,
    mapping: 'standard',
    axes: [lx, ly, rx, ry],
    buttons: stdButtons,
    hapticActuators: (pad as any).hapticActuators ?? [],
    vibrationActuator: (pad as any).vibrationActuator,
  } as Gamepad;
}
