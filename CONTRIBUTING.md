# Contributing to mrtcade

Thank you for considering contributing to **mrtcade**! Pull requests for bug fixes, netcode improvements, UI refinements, and community themes are always welcome.

## Local Development

1. Fork and clone the repository:
   ```bash
   git clone https://github.com/<your-username>/mrtcade.git
   cd mrtcade
   npm install
   ```
2. Run the Vite development server:
   ```bash
   npm run dev
   ```
3. Before opening a Pull Request, make sure the TypeScript check and full production build succeed with zero errors:
   ```bash
   npm run build
   ```

## Submitting a Community Theme (`themes/`)

mrtcade supports ultra-lightweight, sandboxed community skins built purely with CSS custom properties.

1. Add your theme file to `themes/<your-theme-name>.theme.json` (see [`themes/bios95-community.theme.json`](./themes/bios95-community.theme.json) as a reference).
2. **Security & Size Requirements:**
   - Maximum file size is **64 KB**.
   - Only pure CSS variables and safe styling rules are permitted.
   - JavaScript, `@import`, remote `url(http...)`, and external font/image requests are automatically rejected by the sanitizer.
3. Test your theme inside the app via **Settings → Display → Load Theme**, then open a Pull Request with a preview screenshot.

## Legal & Safety Rules

- **Never** commit copyrighted/commercial ROMs, BIOS files, or `.swf` binaries to this repository.
- **Never** commit `.env`, credentials, or private keys.
