# mrtcade Community Opening Effects (`mrtcade-intro/v1`)

Anyone can create custom Big Picture opening animations & WebAudio chimes for **mrtcade** using a single portable `.mrtcade-intro.json` file — no JavaScript or build step required.

## How to Use
1. Download or write a `.mrtcade-intro.json` file (see the examples in this folder).
2. Open **mrtcade** → **Settings** → **Big Picture** → **Import Custom Intro (.json)**.
3. Select your intro from the **Opening Style** dropdown and click **Preview**.

## Format Reference (`mrtcade-intro/v1`)
```json
{
  "format": "mrtcade-intro/v1",
  "id": "my-intro-id",
  "name": "My Custom Intro",
  "author": "YourName",
  "version": "1.0",
  "durationMs": 2300,
  "subtitle": "CUSTOM ARCADE BOOT",
  "baseStyle": "monolith",
  "palette": {
    "bg": "#080a14",
    "accent": "#38bdf8",
    "accent2": "#a78bfa",
    "text": "#f8fafc"
  },
  "layers": {
    "rings": true,
    "beam": false,
    "nebula": true,
    "grid": false,
    "particles": true,
    "scanlines": false,
    "progressBar": true
  },
  "audio": [
    { "timeMs": 0, "freqHz": 110, "slideToHz": 165, "durationMs": 900, "wave": "sine", "gain": 0.9 },
    { "timeMs": 260, "freqHz": 330, "durationMs": 1200, "wave": "triangle", "gain": 0.65, "filterHz": 2400 }
  ]
}
```

### Supported `baseStyle` presets
`neon-core`, `monolith`, `arcade-coin`, `cyber-grid`, `crt-retro`, `fast`

### License
MIT — feel free to share your `.mrtcade-intro.json` files on the mrtcade forums or via pull request!
