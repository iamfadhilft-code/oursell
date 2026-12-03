# OURSELL POS — Windows Desktop Application

This directory contains the Electron.js desktop wrapper and `electron-builder` configuration for **OURSELL POS** (Windows 10 & Windows 11, x64).

## Architecture & Security

- **`electron/main.js`**:
  - Launches a branded frameless splash screen (`electron/splash.html`) while loading the OURSELL web application (`OURSELL_APP_URL`, defaulting to `https://oursell.app`).
  - Uses a persistent isolated session partition (`persist:oursell`) so Supabase authentication and store sessions persist safely across restarts.
  - Enforces strict Electron security: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, `allowRunningInsecureContent: false`.
  - Never embeds `SUPABASE_SERVICE_ROLE_KEY` or any server-side secrets.
  - Supports resizable windows, maximize/minimize, `F11` fullscreen toggle, single-instance lock, receipt print popups, and an offline/retry screen (`electron/offline.html`) when the server is unreachable.
- **`electron/preload.js`**: Exposes a minimal, safe `window.oursellDesktop` API via `contextBridge`.
- **`electron/electron-builder.yml`**: Configures Windows x64 NSIS (`OURSELL-Setup.exe`) and Portable (`OURSELL-Portable.exe`) builds.

## Prerequisites

- Node.js 20+
- npm dependencies installed (`npm install`)

## Development

To run the desktop app against a local Next.js dev server:

```powershell
# Terminal 1: start Next.js
npm run dev

# Terminal 2: launch Electron pointing to localhost
$env:OURSELL_APP_URL="http://localhost:3000"
npm run electron:dev
```

## Building Windows Installers (x64)

```powershell
npm run electron:build:win
```

This runs `scripts/generate-electron-icons.cjs` (generating `electron/assets/icon.png` and `electron/assets/icon.ico`) and builds:

- `dist-electron/OURSELL-Setup.exe` — NSIS installer (with desktop & Start Menu shortcuts, custom install directory)
- `dist-electron/OURSELL-Portable.exe` — Portable standalone executable

### Version Management

Update `"version"` in `package.json` (e.g., `"1.0.1"`) before running `npm run electron:build:win`.

### Code Signing (Production)

Set standard `electron-builder` environment variables before building to sign the executables:

```powershell
$env:CSC_LINK="C:\path\to\certificate.pfx"
$env:CSC_KEY_PASSWORD="your-certificate-password"
npm run electron:build:win
```

### Publishing a Release

1. Upload `dist-electron/OURSELL-Setup.exe` (and optionally `dist-electron/OURSELL-Portable.exe`) via the **DevCore → Software Distribution** portal (hosted on Cloudflare R2) or another HTTPS release host.
2. Provide the SHA-256 checksum (computed via `Get-FileHash dist-electron\OURSELL-Setup.exe -Algorithm SHA256`).
3. Click **Publish** in DevCore. Once published, `/api/downloads` and `/downloads` automatically mark Windows as **Available** and enable the **Download OURSELL** button.
