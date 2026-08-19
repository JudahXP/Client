# Codero Client

A clean, modern Minecraft launcher for macOS, Windows, and Linux — built with
[Tauri 2](https://tauri.app), React 19, TypeScript, and Rust.

## Features

- **Instances** — isolated profiles with per-instance mods, texture packs, shaders, and memory.
- **Loaders** — Vanilla, Fabric, Quilt, Forge, and NeoForge.
  - Fabric/Quilt resolve their loader profiles from Meta.
  - Forge/NeoForge run the official installer once, then launch from the generated profile.
- **Content browser** — search and install Modrinth content (with required-dependency resolution), plus CurseForge search with a bundled API key.
- **Server browser** — live status, tags, regions, and one-click join.
- **Skins** — import by username, UUID, or URL — or PNG upload — preview in 3D, and wear in Minecraft.
- **Capes** — upload, favorite, and install cape support.
- **Microsoft login** — device-code flow (with a bundled Azure public-client app ID) and multi-account support.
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

- Requires a Java runtime to launch Minecraft (Java 21+ recommended; newer versions of Forge/NeoForge require it).
- Microsoft login uses a bundled Azure public-client application ID by default.
  Override it with the `CODERO_MS_CLIENT_ID` environment variable or **Account → Login Setup**.
- CurseForge browsing uses a bundled API key by default. Override with the
  `CURSEFORGE_API_KEY` environment variable if you have your own key.
- Fonts: Inter (SIL OFL) is bundled for UI text, with Minecraft-style
  `Minecraft Ten` and `Small Caps` faces for display and label text
  (see `public/fonts/`).
