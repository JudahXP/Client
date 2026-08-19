# Codero Client Release 24

Mac-focused Minecraft launcher/client prototype.

## Run in development

```bash
cd ~/Downloads/codero-client
rm -rf node_modules package-lock.json
npm install
npm run tauri:dev
```

## Build DMG

```bash
cd ~/Downloads/codero-client
rm -rf node_modules package-lock.json
npm install
npm run tauri:build
```

The DMG is created under:

```text
src-tauri/target/release/bundle/dmg/
```

## Release 24 notes

- Uses the uploaded `icon.png` as the macOS bundle icon source.
- Reworks the home Play button into a stable split control with an instance selector dropdown.
- Fixes bottom-left profile head crop so it shows upper body/head instead of feet.
- Adds stronger skin-card fallback rendering so imported skins do not appear blank if the 3D canvas fails.
- Improves skin library scaling, browser filter spacing, dropdown sizing, mod-list clipping, and button spacing.
- Keeps the in-app logo separate from the macOS bundle icon.
