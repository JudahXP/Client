import type { InstanceFileKind, ThemeName } from '../types';

/** Minecraft versions offered when the online manifest is unavailable. */
export const FALLBACK_VERSIONS = [
  '1.21.11',
  '1.21.10',
  '1.21.8',
  '1.21.5',
  '1.20.6',
  '1.20.4',
  '1.19.4',
  '1.18.2',
  '1.16.5',
  '1.12.2',
  '1.8.9',
];

export const LOADERS = ['vanilla', 'fabric', 'forge', 'neoforge', 'quilt'] as const;

export const PROJECT_TYPES: {
  label: string;
  value: string;
  kind: InstanceFileKind;
}[] = [
  { label: 'Mods', value: 'mod', kind: 'mods' },
  { label: 'Texture Packs', value: 'resourcepack', kind: 'resourcepacks' },
  { label: 'Shaders', value: 'shader', kind: 'shaderpacks' },
];

export const THEMES: ThemeName[] = [
  'codero',
  'aqua',
  'violet',
  'ember',
  'forest',
  'ruby',
  'gold',
  'mono',
  'midnight',
  'ocean',
  'grape',
  'slate',
];

export const THEME_SWATCHES: Record<ThemeName, string> = {
  codero: '#2dd4ee',
  aqua: '#00e5ff',
  violet: '#a78bfa',
  ember: '#ff8a5c',
  forest: '#34e28a',
  ruby: '#ff537d',
  gold: '#ffd166',
  mono: '#e8eef8',
  midnight: '#6aa9ff',
  ocean: '#00c2ff',
  grape: '#c77dff',
  slate: '#9db8d8',
};

export const ACCENT_PRESETS = [
  '#2dd4ee',
  '#a78bfa',
  '#34e28a',
  '#ff537d',
  '#ffd166',
  '#ff8a5c',
  '#9db8d8',
];

export const BACKGROUND_EFFECTS = ['plain', 'grid', 'dots', 'waves'] as const;
export type BackgroundEffect = (typeof BACKGROUND_EFFECTS)[number];

export const curseClassIds: Record<string, number> = {
  mod: 6,
  resourcepack: 12,
  shader: 6552,
};

export const SKIN_CATALOG = [
  'LegalizePls',
  'Technoblade',
  'Dream',
  'Sapnap',
  'GeorgeNotFound',
  'BadBoyHalo',
  'TommyInnit',
  'Tubbo',
  'Ranboo',
  'Purpled',
  'Grian',
  'MumboJumbo',
  'Wemmbu',
  'JudahXP',
  'FreehandCargo95',
];

export const VANILLA_CAPES: { name: string; colors: [string, string] }[] = [
  { name: 'No Cape', colors: ['#262a33', '#15171d'] },
  { name: 'Common', colors: ['#6b3a1f', '#4ade80'] },
  { name: 'Home', colors: ['#38bdf8', '#22c55e'] },
  { name: 'Menace', colors: ['#7f1d1d', '#d946ef'] },
  { name: 'Pan', colors: ['#e0f2fe', '#f59e0b'] },
  { name: 'Copper', colors: ['#c26a3d', '#22c55e'] },
];

export const PAGE_HINTS = [
  'Home',
  'Instances',
  'Servers',
  'Browser',
  'Profile',
  'Skins',
  'Capes',
  'Logs',
];

export const CONTENT_HINTS = [
  'Sodium',
  'Iris',
  'Fabric API',
  'Mod Menu',
  'Lithium',
  'Indium',
  'Continuity',
  'Essential',
  'Simple Voice Chat',
  'Capes',
  'MinecraftCapes',
  'SkinMC',
  'BSL Shaders',
  'Complementary Shaders',
  'Faithful',
  'Fresh Animations',
];

export const SERVER_HINTS = [
  'Hypixel',
  'MCC Island',
  'Wynncraft',
  'CubeCraft',
  'Complex Gaming',
  'Minehut',
  'Lifesteal',
  'Earth SMP',
  'Skyblock',
  'PvP',
  'Survival',
  'SMP',
  'Pixelmon',
  'Prison',
  'Factions',
  'Modded',
];

export const SERVER_TAGS = [
  'all',
  'Minigames',
  'SMP',
  'Survival Mode',
  'Skyblock',
  'PvP',
  'RPG',
  'MMO',
  'Pokémon',
  'Factions',
  'Prison',
  'Network',
  'Modded',
];
