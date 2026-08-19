# Codero Client

A clean, modern Minecraft launcher for macOS, Windows, and Linux — built with
[Tauri 2](https://tauri.app), React 19, TypeScript, and Rust.

## Features

- **Instances** — isolated profiles with per-instance mods, texture packs, shaders, and memory.
- **Content browser** — search and install Modrinth content (with required-dependency resolution).
- **Server browser** — live status, tags, regions, and one-click join.
- **Skins** — import by username or PNG, preview in 3D, and wear in Minecraft.
- **Capes** — upload, favorite, and install cape support.
- **Microsoft login** — device-code flow with multi-account support.
- **Launch logs** — live, filterable game output.

## Project layout

```
src/
  App.tsx                # Shell: dock, sidebar, topbar, status bar, modals
  index.css              # Design system (tokens, components, layouts, motion)
  types.ts               # Shared TypeScript types
  hooks/useLauncher.ts   # All launcher state and backend interactions
  components/            # Reusable UI (buttons, selects, cards, player viewers)
  screens/               # One module per launcher page
  lib/                   # Constants, formatting, and skin validation
src-tauri/src/           # Rust backend (auth, instances, launch, content, servers)
```

## Run in development

```bash
npm install
npm run tauri:dev
```

## Build

```bash
npm run build      # frontend only (vite)
npm run tauri:build # full desktop bundle
```

The macOS DMG is produced under `src-tauri/target/release/bundle/dmg/`.

## Notes

- Requires a Java runtime (Java 21+) to launch Minecraft.
- Microsoft login requires a registered Azure public-client application ID
  (set in **Account → Login Setup**, or via the `CODERO_MS_CLIENT_ID` env var).
- CurseForge browsing requires a `CURSEFORGE_API_KEY` environment variable.
- The bundled `Inter` variable font is distributed under the SIL Open Font License
  (see `public/fonts/INTER-LICENSE.txt`).
