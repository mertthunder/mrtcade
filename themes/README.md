# Open-Source Community Themes (`themes/`)

The mrtcade interface is driven entirely by **CSS Custom Properties**. Anyone can craft and share lightweight skins (**max 64 KB**) without touching core application code.

## Built-In Themes
1. `classic` — Dark charcoal & signal orange (default)
2. `dualshock-gray` — 1994 PlayStation 1 matte gray hardware shell
3. `metal-tactical` — Codec phosphor green & amber CRT

## Creating Your Own Theme
1. Export a starter manifest inside the app via **Settings → Display → Download Template**, or copy [`bios95-community.theme.json`](./bios95-community.theme.json).
2. Customize CSS custom properties and safe styling rules (**64 KB max**; `@import`, remote `url(http...)`, and JavaScript are blocked by the sanitizer).
3. Test locally using **Settings → Display → Load Theme** and open a Pull Request to add it here!
