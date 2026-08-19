import type { CapeEntry, Instance, InstanceFile, InstanceFileKind } from '../types';

export function formatDownloads(value?: number | null): string {
  if (!value) return '0';
  if (value > 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value > 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return `${value}`;
}

export function formatSize(bytes: number): string {
  if (bytes > 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  if (bytes > 1_000) return `${(bytes / 1_000).toFixed(1)} KB`;
  return `${bytes} B`;
}

export function formatPlaytime(seconds: number): string {
  if (!seconds) return 'No playtime yet';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${Math.max(1, m)}m`;
}

export function titleCaseHint(value: string): string {
  return value
    .split(/([\s\-_.]+)/)
    .map((part) =>
      /^[a-z]/.test(part) ? part.charAt(0).toUpperCase() + part.slice(1) : part
    )
    .join('');
}

export function niceLoader(loader: string): string {
  if (!loader) return 'Vanilla';
  if (loader.toLowerCase() === 'neoforge') return 'NeoForge';
  return loader.charAt(0).toUpperCase() + loader.slice(1);
}

export function safeSkinName(value?: string | null): string {
  const name = value?.trim() || 'Steve';
  return encodeURIComponent(name.replace(/[^a-zA-Z0-9_]/g, '') || 'Steve');
}

export function folderLabel(kind: InstanceFileKind): string {
  if (kind === 'mods') return 'Mods';
  if (kind === 'resourcepacks') return 'Texture Packs';
  return 'Shaders';
}

export function contentSummary(files: InstanceFile[]): string {
  if (!files.length) return 'Open to manage mods, texture packs, and shaders.';
  const enabled = files.filter((file) => file.enabled).length;
  return `${enabled}/${files.length} content files enabled.`;
}

export function sortInstances(instances: Instance[], pinned: string[]): Instance[] {
  return [...instances].sort(
    (a, b) =>
      Number(pinned.includes(b.id)) - Number(pinned.includes(a.id)) ||
      b.created_at.localeCompare(a.created_at)
  );
}

export function sortCapes(capes: CapeEntry[]): CapeEntry[] {
  return [...capes].sort(
    (a, b) => Number(b.favorite) - Number(a.favorite) || b.created_at.localeCompare(a.created_at)
  );
}
