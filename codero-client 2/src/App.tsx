import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import {
  Box,
  Check,
  ChevronDown,
  CirclePause,
  CirclePlay,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FolderOpen,
  Home,
  Layers,
  Loader2,
  LogIn,
  MoreHorizontal,
  PackageOpen,
  Palette,
  Play,
  RefreshCw,
  Search,
  Server,
  Settings,
  Shield,
  Signal,
  Trash2,
  Upload,
  User,
  Wrench,
  X
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { IdleAnimation, SkinViewer } from 'skinview3d';
import type {
  AccountState,
  AuthStart,
  LauncherAccount,
  SkinEntry,
  CapeEntry,
  CurseProject,
  InstallReport,
  Instance,
  InstanceFile,
  InstanceFileKind,
  LauncherState,
  LaunchPlan,
  MinecraftVersion,
  ModrinthProject,
  Page,
  RuntimeReport,
  ServerEntry,
  ThemeName
} from './types';

const FALLBACK_VERSIONS = ['1.21.11', '1.21.10', '1.21.8', '1.21.5', '1.20.6', '1.20.4', '1.19.4', '1.18.2', '1.16.5', '1.12.2', '1.8.9'];
const LOADERS = ['vanilla', 'fabric', 'forge', 'neoforge', 'quilt'];
const PROJECT_TYPES = [
  { label: 'Mods', value: 'mod', kind: 'mods' as InstanceFileKind },
  { label: 'Texture Packs', value: 'resourcepack', kind: 'resourcepacks' as InstanceFileKind },
  { label: 'Shaders', value: 'shader', kind: 'shaderpacks' as InstanceFileKind }
];
const THEMES: ThemeName[] = ['codero', 'aqua', 'violet', 'ember', 'forest', 'ruby', 'gold', 'mono', 'midnight', 'ocean', 'grape', 'slate'];
const THEME_SWATCHES: Record<ThemeName, string> = { codero: '#18d8ff', aqua: '#00e5ff', violet: '#8b5cf6', ember: '#ff784f', forest: '#38d46b', ruby: '#fb3f65', gold: '#f6c945', mono: '#cfd8e3', midnight: '#4457ff', ocean: '#0ea5e9', grape: '#b56dff', slate: '#94a3b8' };
const ACCENT_PRESETS = ['#18d8ff', '#8b5cf6', '#38d46b', '#fb3f65', '#f6c945', '#ff784f', '#94a3b8'];
const curseClassIds: Record<string, number> = { mod: 6, resourcepack: 12, shader: 6552 };

const SKIN_CATALOG = ['LegalizePls', 'Technoblade', 'Dream', 'Sapnap', 'GeorgeNotFound', 'BadBoyHalo', 'TommyInnit', 'Tubbo', 'Ranboo', 'Purpled', 'Grian', 'MumboJumbo', 'Wemmbu', 'JudahXP', 'FreehandCargo95'];
const VANILLA_CAPES = [
  { name: 'No Cape', colors: ['#262a33', '#15171d'] },
  { name: 'Common', colors: ['#6b3a1f', '#4ade80'] },
  { name: 'Home', colors: ['#38bdf8', '#22c55e'] },
  { name: 'Menace', colors: ['#7f1d1d', '#d946ef'] },
  { name: 'Pan', colors: ['#e0f2fe', '#f59e0b'] },
  { name: 'Copper', colors: ['#c26a3d', '#22c55e'] }
];
const BACKGROUND_EFFECTS = ['Matrix Rain', 'Enchantment Table', 'Nebula Waves', 'Nebula Particles', 'Nebula Grid', 'Retro Grid', 'Plain Color'];


function formatDownloads(value?: number | null) {
  if (!value) return '0';
  if (value > 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value > 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return `${value}`;
}

function formatSize(bytes: number) {
  if (bytes > 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  if (bytes > 1_000) return `${(bytes / 1_000).toFixed(1)} KB`;
  return `${bytes} B`;
}


function titleCaseHint(value: string) {
  return value
    .split(/([\s\-_.]+)/)
    .map((part) => /^[a-z]/.test(part) ? part.charAt(0).toUpperCase() + part.slice(1) : part)
    .join('');
}

function imageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that image.')); };
    img.src = url;
  });
}

function alphaInRegion(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const data = ctx.getImageData(x, y, w, h).data;
  let nonTransparent = 0;
  let colored = 0;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a > 8) {
      nonTransparent++;
      if (data[i] > 8 || data[i + 1] > 8 || data[i + 2] > 8) colored++;
    }
  }
  return { nonTransparent, colored, pixels: data.length / 4 };
}

async function validateMinecraftSkin(file: File) {
  if (!file.name.toLowerCase().endsWith('.png') || (file.type && file.type !== 'image/png')) {
    throw new Error('Skin must be a PNG file.');
  }
  const img = await imageFromFile(file);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!((w === 64 && h === 64) || (w === 64 && h === 32))) {
    throw new Error('Skin must be a Minecraft 64x64 skin or legacy 64x32 skin.');
  }
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Could not validate skin image.');
  ctx.drawImage(img, 0, 0);
  const required = [
    ['Head', 8, 8, 8, 8],
    ['Body', 20, 20, 8, 12],
    ['Right arm', 44, 20, 4, 12],
    ['Right leg', 4, 20, 4, 12],
  ] as const;
  for (const [name, x, y, rw, rh] of required) {
    const stat = alphaInRegion(ctx, x, y, rw, rh);
    if (stat.nonTransparent < stat.pixels * 0.35 || stat.colored < 6) {
      throw new Error(`${name} area is missing or transparent. This does not look like a valid Minecraft skin layout.`);
    }
  }
  if (h === 64) {
    const leftArm = alphaInRegion(ctx, 36, 52, 4, 12);
    const leftLeg = alphaInRegion(ctx, 20, 52, 4, 12);
    if (leftArm.nonTransparent < leftArm.pixels * 0.25 || leftLeg.nonTransparent < leftLeg.pixels * 0.25) {
      throw new Error('Modern 64x64 skins need valid second-layer arm/leg layout areas. Try a normal Minecraft skin PNG.');
    }
  }
  return true;
}

async function validateMinecraftCape(file: File) {
  if (!file.name.toLowerCase().endsWith('.png') || (file.type && file.type !== 'image/png')) {
    throw new Error('Cape must be a PNG file.');
  }
  const img = await imageFromFile(file);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const validRatio = w >= 64 && h >= 32 && w / h === 2 && w % 64 === 0 && h % 32 === 0;
  if (!validRatio) {
    throw new Error('Cape must use a Minecraft-style 2:1 cape layout, such as 64x32, 128x64, or 256x128.');
  }
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Could not validate cape image.');
  ctx.drawImage(img, 0, 0);
  const scale = w / 64;
  const core = alphaInRegion(ctx, 1 * scale, 1 * scale, 10 * scale, 16 * scale);
  if (core.nonTransparent < core.pixels * 0.25 || core.colored < 16) {
    throw new Error('Cape texture area is blank or transparent. This does not look like a valid Minecraft cape layout.');
  }
  return true;
}

function niceLoader(loader: string) {
  return loader.charAt(0).toUpperCase() + loader.slice(1);
}

function safeSkinName(value?: string | null) {
  const name = value?.trim() || 'Steve';
  return encodeURIComponent(name.replace(/[^a-zA-Z0-9_]/g, '') || 'Steve');
}

function folderLabel(kind: InstanceFileKind) {
  if (kind === 'mods') return 'Mods';
  if (kind === 'resourcepacks') return 'Texture Packs';
  return 'Shaders';
}

export default function App() {
  const [page, setPage] = useState<Page>('home');
  const [state, setState] = useState<LauncherState | null>(null);
  const [account, setAccount] = useState<AccountState | null>(null);
  const [accounts, setAccounts] = useState<LauncherAccount[]>([]);
  const [skins, setSkins] = useState<SkinEntry[]>([]);
  const [capes, setCapes] = useState<CapeEntry[]>(() => { try { return JSON.parse(localStorage.getItem('codero-capes') || '[]'); } catch { return []; } });
  const [skinModel, setSkinModel] = useState<'classic' | 'slim'>('classic');
  const [usernameSkinQuery, setUsernameSkinQuery] = useState('');
  const [skinDisplayName, setSkinDisplayName] = useState('');
  const [skinCatalogQuery, setSkinCatalogQuery] = useState('');
  const [capeTab, setCapeTab] = useState<'all' | 'my' | 'favorites' | 'vanilla'>('all');
  const [backgroundEffect, setBackgroundEffect] = useState(() => localStorage.getItem('codero-background-effect') || 'matrix');
  const [loginSetupOpen, setLoginSetupOpen] = useState(false);
  const [msClientId, setMsClientId] = useState('');
  const [instances, setInstances] = useState<Instance[]>([]);
  const [versions, setVersions] = useState<MinecraftVersion[]>([]);
  const [selectedInstanceId, setSelectedInstanceId] = useState('');
  const [status, setStatus] = useState('Ready.');
  const [busy, setBusy] = useState<string | null>(null);
  const [theme, setTheme] = useState<ThemeName>(() => (localStorage.getItem('codero-theme') as ThemeName) || 'codero');
  const [accent, setAccent] = useState(() => localStorage.getItem('codero-accent') || 'auto');
  const [ramMb, setRamMb] = useState(4096);
  const [contentMenuOpen, setContentMenuOpen] = useState(false);
  const [playMenuOpen, setPlayMenuOpen] = useState(false);
  const [pageOffset, setPageOffset] = useState(0);
  const [pageSearch, setPageSearch] = useState('');
  const [serverQuery, setServerQuery] = useState('');
  const [serverTag, setServerTag] = useState('all');
  const [serverOffset, setServerOffset] = useState(0);
  const [servers, setServers] = useState<ServerEntry[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [pinnedInstances, setPinnedInstances] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('codero-pinned-instances') || '[]'); } catch { return []; } });
  const [logFilter, setLogFilter] = useState<'all' | 'error' | 'warn' | 'info'>('all');
  const [logLines, setLogLines] = useState<string[]>([]);
  const [gameRunning, setGameRunning] = useState(false);
  const [logFiles, setLogFiles] = useState<{ name: string; path: string }[]>([]);
  const [selectedLogFile, setSelectedLogFile] = useState('latest');
  const [instanceIcons, setInstanceIcons] = useState<Record<string, string>>(() => { try { return JSON.parse(localStorage.getItem('codero-instance-icons') || '{}'); } catch { return {}; } });

  const [newName, setNewName] = useState('');
  const [newVersion, setNewVersion] = useState('1.21.11');
  const [newLoader, setNewLoader] = useState('fabric');
  const [editingInstance, setEditingInstance] = useState<Instance | null>(null);

  const [query, setQuery] = useState('');
  const [source, setSource] = useState<'modrinth' | 'curseforge'>('modrinth');
  const [gameVersion, setGameVersion] = useState('1.21.11');
  const [loader, setLoader] = useState('fabric');
  const [projectType, setProjectType] = useState('mod');
  const [modrinthResults, setModrinthResults] = useState<ModrinthProject[]>([]);
  const [curseResults, setCurseResults] = useState<CurseProject[]>([]);
  const [installing, setInstalling] = useState<Record<string, 'installing' | 'installed'>>({});
  const [pendingProject, setPendingProject] = useState<ModrinthProject | null>(null);

  const [content, setContent] = useState<InstanceFile[]>([]);
  const [contentTab, setContentTab] = useState<InstanceFileKind>('mods');
  const [openFileMenu, setOpenFileMenu] = useState<string | null>(null);
  const [instanceMenuOpen, setInstanceMenuOpen] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const skinInput = useRef<HTMLInputElement | null>(null);
  const capeInput = useRef<HTMLInputElement | null>(null);
  const instanceIconInput = useRef<HTMLInputElement | null>(null);

  const selectedInstance = instances.find((instance) => instance.id === selectedInstanceId) ?? instances[0];
  const activeRamMb = selectedInstance?.ram_mb ?? ramMb;
  const versionOptions = versions.length ? versions.map((v) => v.id) : FALLBACK_VERSIONS;
  const selectedFiles = content.filter((file) => file.kind === contentTab);
  const accountName = account?.logged_in ? account.username : null;
  const playerSkinUrl = account?.logged_in && account.skin_url ? account.skin_url : '/default-steve-full.png';
  const displayName = accountName || 'Sign In';
  const contentType = PROJECT_TYPES.find((item) => item.value === projectType) ?? PROJECT_TYPES[0];
  const pageHints = ['Home', 'Instances', 'Servers', 'Browser', 'Account', 'Mods', 'Texture Packs', 'Shaders'];
  const contentHints = ['Sodium', 'Iris', 'Fabric API', 'Mod Menu', 'Lithium', 'Indium', 'Continuity', 'Essential', 'Simple Voice Chat', 'Capes', 'MinecraftCapes', 'SkinMC', 'BSL Shaders', 'Complementary Shaders', 'Faithful', 'Fresh Animations'];
  const serverHints = ['Hypixel', 'MCC Island', 'Wynncraft', 'CubeCraft', 'Complex Gaming', 'Minehut', 'Lifesteal', 'Earth SMP', 'Skyblock', 'PvP', 'Survival', 'SMP', 'Pixelmon', 'Prison', 'Factions', 'Modded'];
  const serverTags = ['all', 'Minigames', 'SMP', 'Survival Mode', 'Skyblock', 'PvP', 'RPG', 'MMO', 'Pokémon', 'Factions', 'Prison', 'Network', 'Modded'];
  const skinCatalog = SKIN_CATALOG.filter((name) => !skinCatalogQuery.trim() || name.toLowerCase().includes(skinCatalogQuery.trim().toLowerCase()));
  const visibleCapes = sortCapes(capeTab === 'favorites' ? capes.filter((c) => c.favorite) : capes);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    if (accent === 'auto') {
      document.documentElement.style.removeProperty('--accent-custom');
      document.documentElement.style.removeProperty('--accent');
    } else {
      document.documentElement.style.setProperty('--accent-custom', accent);
      document.documentElement.style.setProperty('--accent', accent);
    }
    localStorage.setItem('codero-theme', theme);
    localStorage.setItem('codero-accent', accent);
  }, [theme, accent]);

  useEffect(() => {
    localStorage.setItem('codero-capes', JSON.stringify(capes));
  }, [capes]);

  useEffect(() => {
    document.documentElement.dataset.bgEffect = backgroundEffect;
    localStorage.setItem('codero-background-effect', backgroundEffect);
  }, [backgroundEffect]);

  useEffect(() => {
    localStorage.setItem('codero-pinned-instances', JSON.stringify(pinnedInstances));
  }, [pinnedInstances]);

  useEffect(() => {
    localStorage.setItem('codero-instance-icons', JSON.stringify(instanceIcons));
  }, [instanceIcons]);

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => setToast((current) => current === message ? null : current), 1900);
  }

  async function refreshInstances() {
    const result = await invoke<Instance[]>('list_instances');
    setInstances(result);
    if (!selectedInstanceId && result.length > 0) setSelectedInstanceId(result[0].id);
  }

  async function refreshAccount() {
    const result = await invoke<AccountState>('account_state');
    setAccount(result);
    invoke<LauncherAccount[]>('list_accounts').then(setAccounts).catch(() => setAccounts([]));
    invoke<SkinEntry[]>('list_skins').then(setSkins).catch(() => setSkins([]));
  }

  async function refreshVersions() {
    try {
      const result = await invoke<MinecraftVersion[]>('list_minecraft_versions', { includeSnapshots: false });
      setVersions(result);
      if (result.length) {
        if (!result.some((v) => v.id === gameVersion)) setGameVersion(result[0].id);
        if (!result.some((v) => v.id === newVersion)) setNewVersion(result[0].id);
      }
      setStatus(`Loaded ${result.length} Minecraft versions.`);
    } catch {
      setStatus('Using fallback Minecraft version list.');
    }
  }

  async function refreshContent(instanceId = selectedInstance?.id) {
    if (!instanceId) return;
    const result = await invoke<InstanceFile[]>('list_instance_content', { instanceId });
    setContent(result);
  }

  useEffect(() => {
    invoke<LauncherState>('launcher_state').then(setState).catch((err) => setStatus(String(err)));
    refreshInstances().catch((err) => setStatus(String(err)));
    refreshAccount().catch((err) => setStatus(String(err)));
    invoke<boolean>('microsoft_client_id_state').then((ready) => { if (!ready) setLoginSetupOpen(true); }).catch(() => {});
    refreshVersions().catch((err) => setStatus(String(err)));
  }, []);

  useEffect(() => {
    refreshContent().catch(() => {});
  }, [selectedInstanceId, instances.length]);

  useEffect(() => {
    if (page === 'browser' && source === 'modrinth' && query.trim() && modrinthResults.length === 0 && !busy) {
      searchContent(true).catch(() => {});
    }
  }, [page, source, projectType, query]);

  useEffect(() => {
    setInstanceMenuOpen(false);
    setContentMenuOpen(false);
    setOpenFileMenu(null);
    setPlayMenuOpen(false);
  }, [page, selectedInstanceId]);

  useEffect(() => {
    if (page === 'servers' && servers.length === 0 && !busy) {
      searchServers(true).catch(() => {});
    }
  }, [page]);

  useEffect(() => {
    if (page !== 'logs' || !selectedInstance?.id) return;
    let cancelled = false;
    async function tick() {
      try {
        const files = await invoke<{ name: string; path: string }[]>('list_instance_log_files', { instanceId: selectedInstance!.id });
        if (!cancelled) setLogFiles(files);
        const lines = selectedLogFile === 'latest'
          ? await invoke<string[]>('read_instance_logs', { instanceId: selectedInstance!.id, limit: 900 })
          : await invoke<string[]>('read_instance_log_file', { instanceId: selectedInstance!.id, fileName: selectedLogFile, limit: 900 });
        if (!cancelled) setLogLines(lines);
      } catch {
        // Keep the log screen stable while Minecraft is writing files.
      }
    }
    tick();
    const id = window.setInterval(tick, 1500);
    return () => { cancelled = true; window.clearInterval(id); };
  }, [page, selectedInstance?.id, selectedLogFile]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (page === 'home' || page === 'instances' || page === 'instance') {
        invoke<Instance[]>('list_instances').then((latest) => {
          setInstances(latest);
          if (selectedInstanceId && !latest.some((i) => i.id === selectedInstanceId)) {
            setSelectedInstanceId(latest[0]?.id ?? '');
          }
        }).catch(() => {});
      }
    }, 5000);
    return () => window.clearInterval(id);
  }, [page, selectedInstanceId]);


  async function createInstance() {
    setBusy('create');
    try {
      const created = await invoke<Instance>('create_instance', {
        req: { name: newName.trim() || 'New Instance', minecraft_version: newVersion, loader: newLoader, ram_mb: ramMb }
      });
      await refreshInstances();
      setSelectedInstanceId(created.id);
      setPage('instance');
      setStatus(`Created ${created.name}.`);
    } catch (err) {
      setStatus(String(err));
    } finally {
      setBusy(null);
    }
  }

  async function searchContent(silent = false, offset = pageOffset) {
    const trimmedQuery = query.trim();
    const effectiveOffset = trimmedQuery ? 0 : offset;
    if (effectiveOffset !== pageOffset) setPageOffset(effectiveOffset);
    if (!trimmedQuery && !silent) {
      setModrinthResults([]);
      setCurseResults([]);
      setStatus('Type a mod, texture pack, or shader name to search.');
      return;
    }
    setBusy('search');
    if (!silent) setStatus(`Searching ${source === 'modrinth' ? 'Modrinth' : 'CurseForge'}...`);
    try {
      if (source === 'modrinth') {
        const results = await invoke<ModrinthProject[]>('search_modrinth', {
          req: { query: trimmedQuery, project_type: projectType, game_version: gameVersion, loader: projectType === 'mod' ? loader : '', limit: 30, offset: effectiveOffset }
        });
        setModrinthResults(results);
        setCurseResults([]);
        setStatus(results.length ? `Showing ${results.length} ${contentType.label.toLowerCase()}.` : 'No results found. Try another version or loader.');
      } else {
        const results = await invoke<CurseProject[]>('search_curseforge', {
          req: { query: trimmedQuery, api_key: '', game_version: gameVersion, class_id: curseClassIds[projectType], limit: 30, offset: effectiveOffset }
        });
        setCurseResults(results);
        setModrinthResults([]);
        setStatus(results.length ? `Showing ${results.length} CurseForge results.` : 'No CurseForge results found.');
      }
    } catch (err) {
      setStatus(String(err));
    } finally {
      setBusy(null);
    }
  }

  function openContentDownloader(kind: InstanceFileKind) {
    const match = PROJECT_TYPES.find((item) => item.kind === kind) ?? PROJECT_TYPES[0];
    setProjectType(match.value);
    setPage('browser');
    setTimeout(() => { if (query.trim()) searchContent(true); }, 0);
  }

  async function installModrinth(project: ModrinthProject, instanceId = selectedInstance?.id) {
    if (!instanceId) return setStatus('Create or select an instance first.');
    setInstalling((old) => ({ ...old, [project.project_id]: 'installing' }));
    setStatus(`Installing ${project.title}...`);
    try {
      await invoke<InstallReport>('install_modrinth_project', {
        projectId: project.project_id,
        instanceId,
        gameVersion,
        loader: projectType === 'mod' ? loader : ''
      });
      setInstalling((old) => ({ ...old, [project.project_id]: 'installed' }));
      setStatus(`${project.title} installed.`);
      setPendingProject(null);
      await refreshContent(instanceId);
    } catch (err) {
      setInstalling((old) => {
        const next = { ...old };
        delete next[project.project_id];
        return next;
      });
      setStatus(String(err));
    }
  }

  async function prepareRuntime(instanceId = selectedInstance?.id) {
    if (!instanceId) return setStatus('Create or select an instance first.');
    setBusy('runtime');
    try {
      const report = await invoke<RuntimeReport>('prepare_runtime', { req: { instance_id: instanceId } });
      setStatus(`Setup check complete for ${report.loader} ${report.minecraft_version}.`);
    } catch (err) {
      setStatus(String(err));
    } finally {
      setBusy(null);
    }
  }

  async function launchSelected() {
    if (!selectedInstance) return setStatus('Create or select an instance first.');
    setBusy('launch');
    try {
      const plan = await invoke<LaunchPlan>('launch_instance', { instanceId: selectedInstance.id, ramMb: activeRamMb });
      setGameRunning(true);
      setStatus(plan.notes?.[0] ?? 'Minecraft started.');
      await refreshInstances();
      setPage('logs');
      setTimeout(() => refreshLogs(selectedInstance.id), 700);
    } catch (err) {
      const message = String(err);
      setStatus(message);
      if (message.toLowerCase().includes('sign in') || message.toLowerCase().includes('microsoft')) setPage('account');
    } finally {
      setBusy(null);
    }
  }



  async function stopSelected() {
    if (!selectedInstance) return setStatus('Create or select an instance first.');
    setBusy('stop');
    try {
      await invoke('stop_instance', { instanceId: selectedInstance.id });
      setGameRunning(false);
      setStatus('Minecraft stopped.');
      await new Promise((resolve) => setTimeout(resolve, 400));
      await refreshInstances();
      await refreshLogs(selectedInstance.id);
    } catch (err) {
      setStatus(String(err));
    } finally {
      setBusy(null);
    }
  }

  async function refreshLogs(instanceId = selectedInstance?.id) {
    if (!instanceId) return setStatus('Create or select an instance first.');
    setBusy('logs');
    try {
      const files = await invoke<{ name: string; path: string }[]>('list_instance_log_files', { instanceId });
      setLogFiles(files);
      const lines = selectedLogFile === 'latest' ? await invoke<string[]>('read_instance_logs', { instanceId, limit: 900 }) : await invoke<string[]>('read_instance_log_file', { instanceId, fileName: selectedLogFile, limit: 900 });
      setLogLines(lines);
      setPage('logs');
      setStatus(`Loaded ${lines.length} log lines.`);
    } catch (err) {
      setStatus(String(err));
    } finally {
      setBusy(null);
    }
  }

  async function openSelectedFolder(instanceId = selectedInstance?.id, kind?: InstanceFileKind) {
    if (!instanceId) return setStatus('Create or select an instance first.');
    try {
      await invoke('open_instance_folder', { instanceId, kind: kind ?? null });
      setStatus('Folder opened.');
    } catch (err) {
      setStatus(String(err));
    }
  }

  async function startLogin() {
    setBusy('login');
    try {
      const result = await invoke<AuthStart>('start_microsoft_login');
      setStatus(`Microsoft login opened. Enter code ${result.user_code}, then keep this window open.`);
      const started = Date.now();
      const timeout = Math.max(60_000, result.expires_in * 1000);
      while (Date.now() - started < timeout) {
        await new Promise((resolve) => setTimeout(resolve, 5000));
        try {
          const accountResult = await invoke<AccountState>('poll_microsoft_login');
          setAccount(accountResult);
          setStatus(`Signed in as ${accountResult.username}.`);
          return;
        } catch (pollErr) {
          const message = String(pollErr);
          if (message.includes('WAITING_FOR_MICROSOFT_LOGIN')) {
            setStatus(`Waiting for Microsoft login. Code: ${result.user_code}`);
            continue;
          }
          throw pollErr;
        }
      }
      setStatus('Microsoft login timed out. Try again.');
    } catch (err) {
      setStatus(String(err));
    } finally {
      setBusy(null);
    }
  }

  async function logout() {
    const result = await invoke<AccountState>('logout_account');
    setAccount(result);
    setStatus('Signed out. Sign In preview is active.');
  }

  async function saveLoginSetup() {
    if (!msClientId.trim()) return setStatus('Paste your Microsoft public-client Application ID first.');
    try {
      await invoke('save_microsoft_client_id', { clientId: msClientId.trim() });
      setLoginSetupOpen(false);
      setStatus('Microsoft login setup saved. You can sign in now.');
    } catch (err) { setStatus(String(err)); }
  }

  async function switchAccount(uuid: string) {
    try {
      const result = await invoke<AccountState>('switch_account', { uuid });
      setAccount(result);
      await refreshAccount();
      setStatus(`Switched to ${result.username}.`);
    } catch (err) { setStatus(String(err)); }
  }

  async function removeAccount(uuid: string) {
    try {
      const result = await invoke<AccountState>('remove_account', { uuid });
      setAccount(result);
      await refreshAccount();
      setStatus('Account removed from this launcher.');
    } catch (err) { setStatus(String(err)); }
  }

  async function importSkin(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    try {
      await validateMinecraftSkin(file);
      const bytes = Array.from(new Uint8Array(await file.arrayBuffer()));
      await invoke<SkinEntry>('import_skin_file', { fileName: file.name, bytes, model: skinModel, displayName: skinDisplayName.trim() || file.name.replace(/\.png$/i, '') });
      setSkinDisplayName('');
      await refreshAccount();
      setStatus(`${file.name} added to the skin library.`);
    } catch (err) { setStatus(String(err)); }
    finally { if (skinInput.current) skinInput.current.value = ''; }
  }

  async function wearSkin(id: string) {
    try {
      const result = await invoke<AccountState>('upload_skin_to_minecraft', { id });
      setAccount(result);
      await refreshAccount();
      setStatus('Skin uploaded to your Minecraft profile. Restart Minecraft if it was already open.');
    } catch (err) { setStatus(String(err)); }
  }

  async function deleteSkin(id: string) {
    try {
      const result = await invoke<SkinEntry[]>('delete_skin_file', { id });
      setSkins(result);
      setStatus('Skin removed from the launcher library.');
    } catch (err) { setStatus(String(err)); }
  }

  async function importSkinFromUsername() {
    const username = usernameSkinQuery.trim();
    if (!username) return setStatus('Enter a Minecraft username first.');
    setBusy('skin-username');
    try {
      await invoke<SkinEntry>('import_skin_from_username', { username, model: skinModel });
      setUsernameSkinQuery('');
      await refreshAccount();
      setStatus(`Imported ${username}'s skin.`);
      showToast('Skin imported');
    } catch (err) { setStatus(String(err)); }
    finally { setBusy(null); }
  }

  async function importSkinByUsername(username: string) {
    const clean = username.trim();
    if (!clean) return;
    setBusy(`skin-${clean}`);
    try {
      await invoke<SkinEntry>('import_skin_from_username', { username: clean, model: skinModel });
      await refreshAccount();
      setStatus(`Imported ${clean}'s skin.`);
      showToast('Skin imported');
    } catch (err) { setStatus(String(err)); }
    finally { setBusy(null); }
  }

  async function importCape(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    try {
      await validateMinecraftCape(file);
    } catch (err) {
      setStatus(String(err instanceof Error ? err.message : err));
      if (capeInput.current) capeInput.current.value = '';
      return;
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    const entry: CapeEntry = { id: crypto.randomUUID(), name: file.name.replace(/\.png$/i, ''), data_url: dataUrl, favorite: false, created_at: new Date().toISOString() };
    setCapes((old) => [entry, ...old]);
    showToast('Cape added');
    setStatus(`${file.name} added to the cape library.`);
    if (capeInput.current) capeInput.current.value = '';
  }

  function toggleCapeFavorite(id: string) {
    setCapes((old) => old.map((cape) => cape.id === id ? { ...cape, favorite: !cape.favorite } : cape));
    showToast('Cape favorite updated');
  }

  function deleteCape(id: string) {
    setCapes((old) => old.filter((cape) => cape.id !== id));
    showToast('Cape removed');
  }

  function togglePinInstance(id: string) {
    setPinnedInstances((old) => old.includes(id) ? old.filter((value) => value !== id) : [id, ...old]);
    showToast('Instance pin updated');
  }

  async function copyText(value: string, label = 'Copied') {
    try {
      await navigator.clipboard?.writeText(value);
      showToast(label);
      setStatus(label);
    } catch {
      setStatus('Clipboard access was blocked.');
    }
  }

  async function importFiles(files: FileList | File[]) {
    if (!selectedInstance) return setStatus('Create or select an instance first.');
    const fileArray = Array.from(files);
    if (!fileArray.length) return;
    setBusy('import');
    try {
      for (const file of fileArray) {
        const buffer = await file.arrayBuffer();
        const bytes = Array.from(new Uint8Array(buffer));
        await invoke('import_instance_file', { instanceId: selectedInstance.id, kind: contentTab, fileName: file.name, bytes });
      }
      await refreshContent();
      setStatus(`Imported ${fileArray.length} file${fileArray.length === 1 ? '' : 's'} into ${folderLabel(contentTab)}.`);
    } catch (err) {
      setStatus(String(err));
    } finally {
      setBusy(null);
      setDropActive(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  async function toggleFile(file: InstanceFile) {
    if (!selectedInstance) return;
    await invoke('toggle_instance_file', { instanceId: selectedInstance.id, kind: file.kind, fileName: file.name });
    await refreshContent();
  }

  async function deleteFile(file: InstanceFile) {
    if (!selectedInstance) return;
    await invoke('delete_instance_file', { instanceId: selectedInstance.id, kind: file.kind, fileName: file.name });
    setOpenFileMenu(null);
    await refreshContent();
    setStatus(`${file.name.replace(/\.disabled$/, '')} deleted.`);
  }

  async function pauseFile(file: InstanceFile) {
    if (!selectedInstance) return;
    await invoke('set_instance_file_update_paused', { instanceId: selectedInstance.id, kind: file.kind, fileName: file.name, paused: !file.update_paused });
    setOpenFileMenu(null);
    await refreshContent();
  }

  async function duplicateSelected() {
    if (!selectedInstance) return;
    setBusy('instance-action');
    try {
      const copy = await invoke<Instance>('duplicate_instance', { instanceId: selectedInstance.id });
      await refreshInstances();
      setSelectedInstanceId(copy.id);
      setStatus(`Duplicated ${selectedInstance.name}.`);
      setInstanceMenuOpen(false);
    } catch (err) {
      setStatus(String(err));
    } finally {
      setBusy(null);
    }
  }

  async function exportSelected() {
    if (!selectedInstance) return;
    setBusy('instance-action');
    try {
      await invoke('export_instance', { instanceId: selectedInstance.id });
      setStatus('Export copy created and opened.');
      setInstanceMenuOpen(false);
    } catch (err) {
      setStatus(String(err));
    } finally {
      setBusy(null);
    }
  }


  async function setSelectedInstanceIcon(files: FileList | null) {
    if (!selectedInstance) return;
    const file = files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setStatus('Instance icon must be an image file.');
      return;
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    setInstanceIcons((old) => ({ ...old, [selectedInstance.id]: dataUrl }));
    setInstanceMenuOpen(false);
    showToast('Instance icon updated');
    setStatus('Instance icon updated.');
    if (instanceIconInput.current) instanceIconInput.current.value = '';
  }

  async function deleteSelected() {
    if (!selectedInstance) return;
    const confirmed = window.confirm(`Delete ${selectedInstance.name}? This removes its isolated launcher folder.`);
    if (!confirmed) return;
    setBusy('instance-action');
    try {
      await invoke('stop_instance', { instanceId: selectedInstance.id }).catch(() => {});
      await invoke('delete_instance', { instanceId: selectedInstance.id });
      const updated = await invoke<Instance[]>('list_instances');
      setInstances(updated);
      setSelectedInstanceId(updated[0]?.id ?? '');
      setPage('instances');
      setStatus('Instance deleted.');
      setInstanceMenuOpen(false);
    } catch (err) {
      setStatus(String(err));
    } finally {
      setBusy(null);
    }
  }

  async function saveEdit(instance: Instance) {
    setBusy('edit');
    try {
      const updated = await invoke<Instance>('edit_instance', {
        instanceId: instance.id,
        name: instance.name,
        minecraftVersion: instance.minecraft_version,
        loader: instance.loader,
        ramMb: instance.ram_mb
      });
      setEditingInstance(null);
      await refreshInstances();
      setSelectedInstanceId(updated.id);
      setStatus('Instance updated.');
    } catch (err) {
      setStatus(String(err));
    } finally {
      setBusy(null);
    }
  }

  async function searchServers(silent = false, offset = serverOffset) {
    const effectiveOffset = serverQuery.trim() ? 0 : offset;
    if (effectiveOffset !== serverOffset) setServerOffset(effectiveOffset);
    setBusy('servers');
    if (!silent) setStatus('Searching servers...');
    try {
      const result = await invoke<ServerEntry[]>('search_servers', { req: { query: serverQuery, tag: serverTag, limit: 20, offset: effectiveOffset } });
      setServers(result);
      setStatus(result.length ? `Showing ${result.length} servers.` : 'No servers found. Try another tag or search.');
    } catch (err) {
      setStatus(String(err));
    } finally {
      setBusy(null);
    }
  }

  async function launchServer(server: ServerEntry) {
    if (!selectedInstance) return setStatus('Create or select an instance first.');
    setBusy(`server-${server.id}`);
    try {
      const plan = await invoke<LaunchPlan>('launch_server', { instanceId: selectedInstance.id, ramMb: activeRamMb, address: server.address });
      setStatus(plan.notes?.[0] ?? `Launching ${server.name}.`);
    } catch (err) {
      const message = String(err);
      setStatus(message);
      if (message.toLowerCase().includes('sign in') || message.toLowerCase().includes('microsoft')) setPage('account');
    } finally {
      setBusy(null);
    }
  }

  async function updateAll() {
    setStatus('Update scan ready. Full version-aware updating is the next content-management step.');
  }

  async function installCapeSupport() {
    if (!selectedInstance) return setStatus('Create or select an instance first.');
    setBusy('cape-support');
    try {
      await invoke<InstallReport>('install_modrinth_project', {
        projectId: 'capes',
        instanceId: selectedInstance.id,
        gameVersion: selectedInstance.minecraft_version,
        loader: selectedInstance.loader === 'vanilla' ? 'fabric' : selectedInstance.loader
      });
      await refreshContent(selectedInstance.id);
      setStatus('Capes support installed for this instance.');
      showToast('Capes support installed');
    } catch (err) {
      setStatus(String(err));
    } finally {
      setBusy(null);
    }
  }

  const nav = useMemo(
    () => [
      { id: 'home' as Page, label: 'Home', icon: Home },
      { id: 'instances' as Page, label: 'Instances', icon: Layers },
      { id: 'servers' as Page, label: 'Servers', icon: Server },
      { id: 'logs' as Page, label: 'Logs', icon: PackageOpen },
      { id: 'browser' as Page, label: 'Browser', icon: Search },
      { id: 'skins' as Page, label: 'Skins', icon: User },
      { id: 'capes' as Page, label: 'Capes', icon: Palette },
      { id: 'account' as Page, label: 'Profile', icon: User }
    ],
    []
  );

  function goToPageSearch() {
    const q = pageSearch.trim().toLowerCase();
    if (!q) return;
    if (q.includes('server') || q.includes('smp') || q.includes('hypixel')) setPage('servers');
    else if (q.includes('mod') || q.includes('shader') || q.includes('texture') || q.includes('browser')) setPage('browser');
    else if (q.includes('instance')) setPage('instances');
    else if (q.includes('skin')) setPage('skins');
    else if (q.includes('cape')) setPage('capes');
    else if (q.includes('account') || q.includes('login') || q.includes('profile') || q.includes('theme')) setPage('account');
    else setPage('home');
    setPageSearch('');
  }

  return (
    <main className="shell">
      <aside className="dock">
        <div className="mark"><img src="/codero-client-logo.png" alt="Codero Client" /></div>
        <nav className="dock-nav">
          {nav.map((item) => {
            const Icon = item.icon;
            return <button key={item.id} className={`dock-btn ${page === item.id ? 'active' : ''}`} title={item.label} onClick={() => setPage(item.id)}><Icon size={21} /></button>;
          })}
        </nav>
        <div className="dock-line" />
        <button className="mini-avatar head-avatar" onClick={() => setPage('account')} title="Profile">{accountName ? <PlayerHead username={accountName} /> : <img src="/default-steve-full.png" alt="" />}</button>
      </aside>

      <section className="main-area">
        <aside className="left-card">
          <div className="brand-row">
            <div className="brand-logo"><img src="/codero-client-logo.png" alt="" /></div>
            <div><h2>CODERO</h2><p>Client</p></div>
          </div>
          <SearchSuggest className="search-mini" value={pageSearch} onChange={setPageSearch} hints={pageHints} placeholder="Search pages..." onEnter={goToPageSearch} />
          <div className="stat-grid one"><div><b>{instances.length}</b><span>Instances</span></div></div>
          <div className="filter-block"><h3>Current Instance</h3>{selectedInstance ? <button className="current-instance" onClick={() => setPage('instance')}><b>{selectedInstance.name}</b><span>{niceLoader(selectedInstance.loader)} {selectedInstance.minecraft_version}</span></button> : <p>No instance selected.</p>}</div>
          <div className="filter-block"><h3>Quick Actions</h3><button className="side-action" onClick={() => setPage('instances')}><Layers size={17} />Instances</button><button className="side-action" onClick={() => setPage('servers')}><Server size={17} />Servers</button><button className="side-action" onClick={() => openContentDownloader('mods')}><Download size={17} />Download Content</button><button className="side-action" onClick={() => setPage('skins')}><User size={17} />Skins</button><button className="side-action" onClick={() => setPage('capes')}><Palette size={17} />Capes</button><button className="side-action" onClick={() => setPage('account')}><Shield size={17} />Profile</button></div>
          <div className="alpha-note beta"><b>Release</b><p>Codero Client Release 27. Some online services may still require account-provider approval.</p></div>
        </aside>

        <section className="content-card">
          <header className="topbar">
            <div><h1>{page === 'instance' ? selectedInstance?.name ?? 'Instance' : page.charAt(0).toUpperCase() + page.slice(1)}</h1><p>{page === 'home' ? 'Clean Minecraft launcher for macOS, Windows, and Linux.' : page === 'servers' ? 'Browse servers and launch directly into one.' : page === 'skins' ? 'Browse, import, preview, and wear Minecraft skins.' : page === 'capes' ? 'Manage capes, favorites, providers, and cape support.' : page === 'logs' ? 'Review launch logs, warnings, and errors.' : 'Manage instances, downloads, accounts, and runtime setup.'}</p></div>
            <div className="top-actions">
              <CustomSelect value={selectedInstanceId} onChange={setSelectedInstanceId} options={instances.map((i) => ({ value: i.id, label: i.name }))} placeholder="No instances" />
              <button className="ghost" onClick={() => setPage('account')}><User size={17} />Profiles</button>
            </div>
          </header>

          {page === 'home' && (
            <div className="home-grid">
              <section className="stage-card">
                <div className="stage-bg" />
                <button className={`player-label ${accountName ? '' : 'signed-out'}`} onClick={() => accountName ? setPage('account') : setPage('account')}>{displayName}</button>
                <div className="player-wrap"><PlayerPreview skinUrl={playerSkinUrl} model="classic" /></div>
                <div className="launch-combo">
                  <button className="launch-btn" onClick={launchSelected} disabled={busy === 'launch'}>
                    <span className="play-orb">{busy === 'launch' ? <Loader2 className="spin" size={28} /> : <Play size={30} fill="currentColor" />}</span>
                    <div><strong>{busy === 'launch' ? 'Starting' : 'Play'}</strong><small>{selectedInstance ? `${selectedInstance.name} · ${niceLoader(selectedInstance.loader)} ${selectedInstance.minecraft_version}` : 'Create an instance first'}</small></div>
                  </button>
                  <button className="launch-drop" type="button" onClick={(event) => { event.stopPropagation(); setPlayMenuOpen(!playMenuOpen); }}><ChevronDown size={18} /></button>
                  {playMenuOpen && <div className="launch-menu">{instances.map((instance) => <button key={instance.id} className={instance.id === selectedInstanceId ? 'active' : ''} onClick={() => { setSelectedInstanceId(instance.id); setPlayMenuOpen(false); }}><b>{instance.name}</b><span>{niceLoader(instance.loader)} {instance.minecraft_version}</span></button>)}</div>}
                </div>
              </section>
              <aside className="info-stack">
                <div className="info-card"><span className="pill">Selected</span><h3>{selectedInstance?.name ?? 'No instance'}</h3><p>{selectedInstance ? `${niceLoader(selectedInstance.loader)} ${selectedInstance.minecraft_version}` : 'Create an instance to start.'}</p><div className="row"><button className="ghost" onClick={() => setPage('instance')}>Open</button><button className="ghost" onClick={() => openSelectedFolder()}>Folder</button></div></div>
                <div className="info-card"><span className="pill">Setup</span><h3>Start Check</h3><p>Downloads version metadata and prepares the selected instance for the launcher runtime.</p><button className="primary" onClick={() => prepareRuntime()} disabled={busy === 'runtime'}>{busy === 'runtime' ? <Loader2 className="spin" size={16} /> : <Wrench size={16} />} Start Check</button></div>
                <div className="info-card"><span className="pill">Account</span><h3>{accountName ?? 'Microsoft Login Needed'}</h3><p>{account?.note ?? 'Sign in to use your Minecraft profile.'}</p></div>
                <div className="info-card"><span className="pill">Downloads</span><h3>Quick Add</h3><p>Jump straight into content downloads for the selected instance.</p><div className="row wrap"><button className="ghost" onClick={() => openContentDownloader('mods')}>Mods</button><button className="ghost" onClick={() => openContentDownloader('resourcepacks')}>Textures</button><button className="ghost" onClick={() => openContentDownloader('shaderpacks')}>Shaders</button></div></div><div className="info-card"><span className="pill">Servers</span><h3>Quick Join</h3><p>Find public servers, check live status, and launch straight into the address.</p><button className="primary" onClick={() => setPage('servers')}><Server size={16} /> Browse Servers</button></div>
              </aside>
            </div>
          )}

          {page === 'browser' && (
            <section className="panel browser-panel">
              <div className="panel-head"><div><h2>Content Browser</h2><p>Install mods, texture packs, and shaders into any instance.</p></div><div className="segmented"><button className={source === 'modrinth' ? 'active' : ''} onClick={() => { setSource('modrinth'); setPageOffset(0); }}>Modrinth</button><button className={source === 'curseforge' ? 'active' : ''} onClick={() => { setSource('curseforge'); setPageOffset(0); }}>CurseForge</button></div></div>
              <div className="filters"><SearchSuggest className="searchbox" value={query} onChange={setQuery} hints={contentHints} placeholder="Search content..." onEnter={() => searchContent()} /><CustomSelect value={gameVersion} onChange={setGameVersion} options={versionOptions.map((v) => ({ value: v, label: v }))} /><CustomSelect value={projectType} onChange={(value) => { setProjectType(value); setPageOffset(0); }} options={PROJECT_TYPES.map((p) => ({ value: p.value, label: p.label }))} /><CustomSelect disabled={projectType !== 'mod'} value={loader} onChange={setLoader} options={LOADERS.filter((l) => l !== 'vanilla').map((l) => ({ value: l, label: niceLoader(l) }))} /><button className="primary" onClick={() => searchContent()} disabled={busy === 'search'}>{busy === 'search' ? <Loader2 className="spin" size={16} /> : <Search size={16} />} Search</button></div>
              <div className="pager"><button className="ghost" disabled={pageOffset === 0} onClick={() => { const next = Math.max(0, pageOffset - 30); setPageOffset(next); setTimeout(() => searchContent(true, next), 0); }}>Last Page</button><span>Page {Math.floor(pageOffset / 30) + 1}</span><button className="ghost" onClick={() => { const next = pageOffset + 30; setPageOffset(next); setTimeout(() => searchContent(true, next), 0); }}>Next Page</button></div><div className="results">{source === 'modrinth' ? (modrinthResults.length ? modrinthResults.map((project) => <ResultCard key={project.project_id} project={project} state={installing[project.project_id]} onInstall={() => setPendingProject(project)} />) : <BrowserBase onBrowse={() => searchContent()} />) : (curseResults.length ? curseResults.map((project) => <CurseCard key={project.id} project={project} />) : <CurseBase onBrowse={() => searchContent()} />)}</div>
            </section>
          )}

          {page === 'servers' && (
            <section className="panel servers-panel">
              <div className="panel-head"><div><h2>Server Browser</h2><p>Browse Minecraft servers with live status, tags, regions, and quick join.</p></div><button className="ghost" onClick={() => searchServers()}><RefreshCw size={16} /> Refresh</button></div>
              <div className="filters server-filters"><SearchSuggest className="searchbox" value={serverQuery} onChange={setServerQuery} hints={serverHints} placeholder="Search servers..." onEnter={() => searchServers()} /><CustomSelect value={serverTag} onChange={(value) => { setServerTag(value); setServerOffset(0); setTimeout(() => searchServers(true, 0), 0); }} options={serverTags.map((tag) => ({ value: tag, label: tag === 'all' ? 'All tags' : tag }))} /><button className="primary" onClick={() => searchServers()} disabled={busy === 'servers'}>{busy === 'servers' ? <Loader2 className="spin" size={16} /> : <Search size={16} />} Search</button></div>
              <div className="pager"><button className="ghost" disabled={serverOffset === 0} onClick={() => { const next = Math.max(0, serverOffset - 20); setServerOffset(next); setTimeout(() => searchServers(true, next), 0); }}>Last Page</button><span>Page {Math.floor(serverOffset / 20) + 1}</span><button className="ghost" onClick={() => { const next = serverOffset + 20; setServerOffset(next); setTimeout(() => searchServers(true, next), 0); }}>Next Page</button></div>
              <div className="server-grid">{servers.length ? servers.map((server) => <ServerCard key={server.id} server={server} busy={busy === `server-${server.id}`} onPlay={() => launchServer(server)} onCopy={(value, label) => copyText(value, label)} />) : <div className="empty-card browse-base"><Server size={30} /><h3>No servers loaded</h3><p>Search or refresh to load the server browser.</p><button className="primary" onClick={() => searchServers()}><Search size={16} /> Load Servers</button></div>}</div>
            </section>
          )}

          {page === 'instances' && (
            <section className="panel instances-panel">
              <div className="panel-head"><div><h2>Instances</h2><p>Create clean profiles with isolated mods, packs, shaders, and settings.</p></div></div>
              <div className="create-grid"><input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Instance name" /><CustomSelect value={newVersion} onChange={setNewVersion} options={versionOptions.map((v) => ({ value: v, label: v }))} /><CustomSelect value={newLoader} onChange={setNewLoader} options={LOADERS.map((l) => ({ value: l, label: niceLoader(l) }))} /><button className="primary" onClick={createInstance} disabled={busy === 'create'}>{busy === 'create' ? <Loader2 className="spin" size={16} /> : <PackageOpen size={16} />} Create</button></div>
              <div className="instance-list">{sortInstances(instances, pinnedInstances).map((instance) => <article className={`instance-card ${selectedInstanceId === instance.id ? 'selected' : ''}`} key={instance.id} onClick={() => { setSelectedInstanceId(instance.id); setPage('instance'); }}><div className="instance-mainline"><span className="loader-badge">{instanceIcons[instance.id] ? <img src={instanceIcons[instance.id]} alt="" /> : <Layers size={22} />}</span><div><h3>{instance.name}</h3><p>{niceLoader(instance.loader)} {instance.minecraft_version}</p><small>{contentSummary(selectedInstanceId === instance.id ? content : [])}</small></div></div><div className="card-actions"><button className={`ghost pin-btn ${pinnedInstances.includes(instance.id) ? 'active' : ''}`} onClick={(e) => { e.stopPropagation(); togglePinInstance(instance.id); }}>{pinnedInstances.includes(instance.id) ? 'Pinned' : 'Pin'}</button><button className="ghost" onClick={(e) => { e.stopPropagation(); setSelectedInstanceId(instance.id); setPage('instance'); setTimeout(() => launchSelected(), 0); }}><Play size={16} fill="currentColor" /> Play</button></div></article>)}</div>
            </section>
          )}

          {page === 'instance' && selectedInstance && (
            <section className="panel instance-detail" onDragOver={(e) => { e.preventDefault(); setDropActive(true); }} onDragLeave={() => setDropActive(false)} onDrop={(e) => { e.preventDefault(); importFiles(e.dataTransfer.files); }}>
              <div className={`drop-shade ${dropActive ? 'active' : ''}`}>Drop files to import</div>
              <div className="instance-hero"><div><button className="back-btn" onClick={() => setPage('instances')}>Back / Minecraft</button><h2>{selectedInstance.name}</h2><div className="instance-pills"><span>{selectedInstance.minecraft_version}</span><span>{niceLoader(selectedInstance.loader)}</span><span>{content.length} files</span></div></div><div className="hero-actions"><button className="big-play" onClick={launchSelected} disabled={busy === 'launch'}>{busy === 'launch' ? <Loader2 className="spin" size={22} /> : <Play size={22} fill="currentColor" />} Play</button><button className="settings-btn log-btn" onClick={() => refreshLogs()}><PackageOpen size={18} /></button><button className="settings-btn stop-btn" onClick={stopSelected} title="Stop Minecraft"><X size={18} /></button><div className="menu-wrap"><button className="settings-btn" onClick={() => setInstanceMenuOpen(!instanceMenuOpen)}><Settings size={19} /></button>{instanceMenuOpen && <div className="dot-menu instance-menu"><button onClick={() => setEditingInstance(selectedInstance)}><Edit3 size={15} /> Edit instance</button><button onClick={() => openSelectedFolder(selectedInstance.id)}><FolderOpen size={15} /> Open folder</button><button onClick={() => instanceIconInput.current?.click()}><Upload size={15} /> Set icon</button><input ref={instanceIconInput} type="file" accept="image/*" hidden onChange={(e) => setSelectedInstanceIcon(e.target.files)} /><button onClick={duplicateSelected}><Copy size={15} /> Duplicate</button><button onClick={exportSelected}><ExternalLink size={15} /> Export</button><button className="danger" onClick={deleteSelected}><Trash2 size={15} /> Delete instance</button></div>}</div></div></div>
              <div className="download-row compact"><div className="menu-wrap"><button onClick={() => setContentMenuOpen(!contentMenuOpen)}><Download size={17} /> Download Content <ChevronDown size={16} /></button>{contentMenuOpen && <div className="dot-menu content-menu"><button onClick={() => openContentDownloader('mods')}><Download size={15} /> Mods</button><button onClick={() => openContentDownloader('resourcepacks')}><Download size={15} /> Texture Packs</button><button onClick={() => openContentDownloader('shaderpacks')}><Download size={15} /> Shaders</button></div>}</div></div>
              <div className="instance-stats compact"><div><b>Playtime</b><span>{formatPlaytime(selectedInstance.playtime_seconds ?? 0)}</span></div><div><b>Memory</b><span>{activeRamMb} MB</span></div><div><b>Content</b><span>{content.length} files</span></div></div>
              <div className="content-layout"><aside className="content-sidebar"><h3>Content</h3>{PROJECT_TYPES.map((item) => <button key={item.kind} className={`content-tab ${contentTab === item.kind ? 'active' : ''}`} onClick={() => setContentTab(item.kind)}><span>{item.label}</span><b>{content.filter((f) => f.kind === item.kind).length}</b></button>)}<button className="content-tab muted-action" onClick={() => openSelectedFolder(selectedInstance.id)}><span>Open Folder</span></button><button className="content-tab muted-action" onClick={() => refreshLogs(selectedInstance.id)}><span>Open Logs</span></button></aside><main className="mod-panel"><div className="mod-toolbar"><label className="searchbox"><Search size={16} /><input placeholder={`Search ${folderLabel(contentTab)}...`} /></label><button className="ghost" onClick={() => fileInput.current?.click()}><Upload size={16} /> Import</button><button className="ghost" onClick={updateAll}><RefreshCw size={16} /> Update All</button><input ref={fileInput} type="file" multiple hidden onChange={(e) => e.target.files && importFiles(e.target.files)} /></div><div className="mod-list">{selectedFiles.length ? selectedFiles.map((file) => <ModRow key={`${file.kind}-${file.name}`} file={file} menuOpen={openFileMenu === `${file.kind}-${file.name}`} onMenu={() => setOpenFileMenu(openFileMenu === `${file.kind}-${file.name}` ? null : `${file.kind}-${file.name}`)} onToggle={() => toggleFile(file)} onDelete={() => deleteFile(file)} onPause={() => pauseFile(file)} onOpen={() => openSelectedFolder(selectedInstance.id, file.kind)} />) : <div className="empty-card"><PackageOpen size={26} /><h3>No {folderLabel(contentTab)} yet</h3><p>Import files, drag them here, or use the download buttons above.</p></div>}</div></main></div>
            </section>
          )}

          {page === 'logs' && (
            <section className="panel logs-panel">
              <div className="panel-head"><div><h2>Launch Logs</h2><p>Live Minecraft output from the selected instance. Updates automatically while the page is open.</p></div><div className="row wrap"><CustomSelect value={selectedLogFile} onChange={setSelectedLogFile} options={[{value:'latest', label:'Latest Log'}, ...logFiles.map((file) => ({ value: file.name, label: file.name }))]} /><CustomSelect value={logFilter} onChange={(v) => setLogFilter(v as any)} options={[{value:'all', label:'All'}, {value:'error', label:'Errors'}, {value:'warn', label:'Warnings'}, {value:'info', label:'Info'}]} /><button className="ghost" onClick={() => refreshLogs()}>{busy === 'logs' ? <Loader2 className="spin" size={16} /> : <RefreshCw size={16} />} Refresh</button></div></div>
              <div className="log-view">{filteredLogs(logLines, logFilter).length ? filteredLogs(logLines, logFilter).map((line, i) => <pre key={`${i}-${line.slice(0,20)}`} className={logClass(line)}>{line}</pre>) : <div className="empty-card"><PackageOpen size={26} /><h3>No logs loaded</h3><p>Launch the game or click Refresh after selecting an instance.</p></div>}</div>
            </section>
          )}


          {page === 'skins' && (
            <section className="panel skins-page">
              <div className="panel-head"><div><h2>Skin Library</h2><p>Import skins by username, UUID-style name lookup, URL, or PNG upload, then preview before wearing.</p></div><div className="row wrap"><CustomSelect value={skinModel} onChange={(v) => setSkinModel(v as 'classic' | 'slim')} options={[{ value: 'classic', label: 'Classic Arms' }, { value: 'slim', label: 'Slim Arms' }]} /><button className="ghost" onClick={() => skinInput.current?.click()}><Upload size={15} /> Upload Skin</button><input ref={skinInput} type="file" accept="image/png" hidden onChange={(e) => importSkin(e.target.files)} /></div></div>
              <div className="skin-import-panel">
                <div className="skin-import-form">
                  <label>Skin name</label>
                  <input value={skinDisplayName} onChange={(e) => setSkinDisplayName(e.target.value)} placeholder="Name this skin..." />
                  <label>Copy by username</label>
                  <div className="inline-action"><SearchSuggest className="searchbox" value={usernameSkinQuery} onChange={setUsernameSkinQuery} hints={SKIN_CATALOG} placeholder="Username, UUID, or skin URL..." onEnter={importSkinFromUsername} /><button className="primary" onClick={importSkinFromUsername} disabled={busy === 'skin-username'}>{busy === 'skin-username' ? <Loader2 className="spin" size={15} /> : <Download size={15} />} Preview Skin</button></div>
                  <p className="muted-small">PNG uploads are checked for Minecraft 64x64 or 64x32 layout before saving.</p>
                </div>
                <div className="skin-hero-preview">{usernameSkinQuery.trim() ? <PlayerRender username={usernameSkinQuery} /> : <AddSkinArt />}</div>
              </div>
              <div className="subhead-row"><h3>Skin Catalog</h3><SearchSuggest className="searchbox compact-search" value={skinCatalogQuery} onChange={setSkinCatalogQuery} hints={SKIN_CATALOG} placeholder="Search catalog..." onEnter={() => {}} /></div>
              <div className="skin-catalog-grid">{skinCatalog.map((name) => <article key={name} className="skin-catalog-card"><div className="skin-catalog-preview"><PlayerRender username={name} /></div><b>{name}</b><button className="ghost" onClick={() => importSkinByUsername(name)} disabled={busy === `skin-${name}`}>{busy === `skin-${name}` ? <Loader2 className="spin" size={15} /> : <Download size={15} />} Take Skin</button></article>)}</div>
              <div className="subhead-row"><h3>Saved Skins</h3></div>
              {skins.length ? <div className="skin-grid standalone">{skins.map((skin) => <article className="skin-card" key={skin.id}><div className="skin-preview"><SkinCanvas src={skin.data_url || convertFileSrc(skin.path)} model={skin.model} /></div><b>{skin.name}</b><span>{skin.model === 'slim' ? 'Slim' : 'Classic'}</span><div className="row"><button className="primary" disabled={!account?.logged_in} onClick={() => wearSkin(skin.id)}>Wear</button><button className="ghost danger" onClick={() => deleteSkin(skin.id)}><Trash2 size={15} /></button></div></article>)}</div> : <div className="empty-card skin-empty"><AddSkinArt /><h3>Add New Skin</h3><p>Upload a valid Minecraft skin or take one from the catalog.</p></div>}
            </section>
          )}

          {page === 'capes' && (
            <section className="panel capes-page">
              <div className="panel-head"><div><h2>Cape Library</h2><p>Browse vanilla-style capes, upload valid cape textures, favorite capes, and install cape support mods.</p></div><div className="row wrap"><button className="ghost" onClick={installCapeSupport} disabled={busy === 'cape-support'}>{busy === 'cape-support' ? <Loader2 className="spin" size={15} /> : <Download size={15} />} Install Cape Support</button><button className="ghost" onClick={() => capeInput.current?.click()}><Upload size={15} /> Upload Cape</button><input ref={capeInput} type="file" accept="image/png" hidden onChange={(e) => importCape(e.target.files)} /></div></div>
              <div className="cape-tabs">{(['all','my','favorites','vanilla'] as const).map((tab) => <button key={tab} className={capeTab === tab ? 'active' : ''} onClick={() => setCapeTab(tab)}>{tab === 'my' ? 'My Capes' : titleCaseHint(tab)}</button>)}</div>
              {(capeTab === 'all' || capeTab === 'vanilla') && <div className="vanilla-cape-grid">{VANILLA_CAPES.map((cape) => <article key={cape.name} className="vanilla-cape-card"><div className="cape-texture" style={{ background: `linear-gradient(135deg, ${cape.colors[0]}, ${cape.colors[1]})` }} /><b>{cape.name}</b><span>Vanilla style</span></article>)}</div>}
              {(capeTab === 'all' || capeTab === 'my' || capeTab === 'favorites') && (visibleCapes.length ? <div className="cape-grid standalone">{visibleCapes.map((cape) => <article className="cape-card" key={cape.id}><img src={cape.data_url} alt="" /><b>{cape.name}</b><div className="row"><button className="ghost" onClick={() => toggleCapeFavorite(cape.id)}>{cape.favorite ? 'Favorited' : 'Favorite'}</button><button className="ghost danger" onClick={() => deleteCape(cape.id)}><Trash2 size={15} /></button></div></article>)}</div> : <div className="empty-card skin-empty"><Upload size={24} /><h3>No custom capes yet</h3><p>Upload a valid 2:1 PNG cape texture such as 64x32, 128x64, or 256x128.</p></div>)}
            </section>
          )}

          {page === 'account' && (
            <section className="panel account-panel">
              <div className="panel-head"><div><h2>Account</h2><p>Manage Microsoft accounts and skins.</p></div></div>
              <div className="account-grid compact">
                <div className="info-card account-main">
                  <span className="pill">Microsoft</span>
                  <h3>{accountName ?? 'Not signed in'}</h3>
                  <p>{account?.note ?? 'Sign in with a Microsoft/Xbox-approved application ID. The launcher does not use unsafe placeholder app IDs.'}</p>
                  <div className="row wrap"><button className="primary sign-primary" onClick={startLogin} disabled={busy === 'login'}>{busy === 'login' ? <Loader2 className="spin" size={16} /> : <LogIn size={16} />} Microsoft Login</button><button className="ghost" onClick={() => setLoginSetupOpen(!loginSetupOpen)}>Login Setup</button><button className="ghost" onClick={logout}>Sign Out</button></div>
                  {loginSetupOpen && <div className="login-setup"><b>Microsoft Application ID</b><p>Required for Microsoft device-code login. Use your Azure public-client app ID.</p><input value={msClientId} onChange={(e) => setMsClientId(e.target.value)} placeholder="Paste Application / Client ID" /><button className="primary" onClick={saveLoginSetup}>Save Login Setup</button></div>}
                </div>
                <div className="info-card player-card"><h3>{displayName}</h3><div className="mini-player large"><PlayerPreview skinUrl={playerSkinUrl} model="classic" /></div></div>
              </div>

              <section className="account-box profile-theme">
                <div className="box-head"><h3>Profile Theme</h3><span>Launcher Colors</span></div>
                <div className="profile-theme-grid clean">
                  <div><label>Theme</label><ThemeSelect value={theme} onChange={setTheme} /></div>
                  <div><label>Accent</label><div className="accent-picker compact">{ACCENT_PRESETS.map((color) => <button key={color} title={color} className={`accent-dot ${accent === color ? 'active' : ''}`} style={{ background: color }} onClick={() => setAccent(color)} />)}<button className={`accent-dot auto ${accent === 'auto' ? 'active' : ''}`} title="Use Theme" onClick={() => setAccent('auto')}>A</button><input aria-label="Custom accent" type="color" value={accent === 'auto' ? THEME_SWATCHES[theme] : accent} onChange={(e) => setAccent(e.target.value)} /></div></div>
                </div>
              </section>
              <div className="account-sections">
                <section className="account-box"><div className="box-head"><h3>Accounts</h3><button className="ghost" onClick={startLogin}><LogIn size={15} /> Add Account</button></div>{accounts.length ? <div className="account-list">{accounts.map((a) => <article key={a.uuid} className={`account-row ${a.active ? 'active' : ''}`} onClick={() => switchAccount(a.uuid)}><div className="account-skin-mini"><PlayerHead username={a.username} /></div><div><b>{a.username}</b><span>{a.active ? 'Active account' : 'Click to switch'}</span></div><button className="icon-btn danger" onClick={(e) => { e.stopPropagation(); removeAccount(a.uuid); }}><Trash2 size={16} /></button></article>)}</div> : <p>No saved accounts yet.</p>}</section>
                <section className="account-box skin-box"><div className="box-head"><h3>Skin Library</h3><div className="row"><CustomSelect value={skinModel} onChange={(v) => setSkinModel(v as 'classic' | 'slim')} options={[{ value: 'classic', label: 'Classic Arms' }, { value: 'slim', label: 'Slim Arms' }]} /><button className="ghost" onClick={() => skinInput.current?.click()}><Upload size={15} /> Add Skin</button><input ref={skinInput} type="file" accept="image/png" hidden onChange={(e) => importSkin(e.target.files)} /></div></div><div className="skin-lookup"><label className="searchbox"><Search size={16} /><input value={usernameSkinQuery} onChange={(e) => setUsernameSkinQuery(e.target.value)} placeholder="Search username skin..." /></label><button className="ghost" onClick={importSkinFromUsername} disabled={busy === 'skin-username'}>{busy === 'skin-username' ? <Loader2 className="spin" size={15} /> : <Download size={15} />} Take Skin</button><div className="lookup-preview">{usernameSkinQuery.trim() ? <PlayerRender username={usernameSkinQuery} /> : <AddSkinArt />}</div></div>{skins.length ? <div className="skin-grid">{skins.map((skin) => <article className="skin-card" key={skin.id}><div className="skin-preview"><SkinCanvas src={skin.data_url || convertFileSrc(skin.path)} model={skin.model} /></div><b>{skin.name}</b><span>{skin.model === 'slim' ? 'Slim' : 'Classic'}</span><div className="row"><button className="primary" disabled={!account?.logged_in} onClick={() => wearSkin(skin.id)}>Wear</button><button className="ghost danger" onClick={() => deleteSkin(skin.id)}><Trash2 size={15} /></button></div></article>)}</div> : <div className="empty-card skin-empty"><AddSkinArt /><h3>Add New Skin</h3><p>Upload a 64x64 or 64x32 PNG skin, search a username, then wear it with your signed-in Minecraft account.</p></div>}</section>
                <section className="account-box cape-box"><div className="box-head"><h3>Cape Library</h3><div className="row"><button className="ghost" onClick={installCapeSupport} disabled={busy === 'cape-support'}>{busy === 'cape-support' ? <Loader2 className="spin" size={15} /> : <Download size={15} />} Install Capes Support</button><button className="ghost" onClick={() => capeInput.current?.click()}><Upload size={15} /> Add Cape</button><input ref={capeInput} type="file" accept="image/png" hidden onChange={(e) => importCape(e.target.files)} /></div></div>{capes.length ? <div className="cape-grid">{sortCapes(capes).map((cape) => <article className="cape-card" key={cape.id}><img src={cape.data_url} alt="" /><b>{cape.name}</b><div className="row"><button className="ghost" onClick={() => toggleCapeFavorite(cape.id)}>{cape.favorite ? 'Favorited' : 'Favorite'}</button><button className="ghost danger" onClick={() => deleteCape(cape.id)}><Trash2 size={15} /></button></div></article>)}</div> : <div className="empty-card skin-empty"><Upload size={24} /><h3>Add New Cape</h3><p>Upload PNG capes, favorite them, and keep them ready for your client cape system.</p></div>}</section>
              </div>
            </section>
          )}

       </section>
      </section>

      {toast && <div className="toast"><Check size={16} />{toast}</div>}
      <footer className="status-bar"><span>{busy ? 'Working' : 'Idle'}</span><p>{status}</p></footer>

      {pendingProject && <InstallModal project={pendingProject} instances={instances} selectedId={selectedInstance?.id} installing={installing[pendingProject.project_id] === 'installing'} onCancel={() => setPendingProject(null)} onInstall={(id) => installModrinth(pendingProject, id)} />}
      {editingInstance && <EditInstanceModal instance={editingInstance} versions={versionOptions} onCancel={() => setEditingInstance(null)} onChange={(next) => setEditingInstance(next)} onSave={saveEdit} busy={busy === 'edit'} />}
    </main>
  );
}

function sortInstances(instances: Instance[], pinned: string[]) {
  return [...instances].sort((a, b) => Number(pinned.includes(b.id)) - Number(pinned.includes(a.id)) || b.created_at.localeCompare(a.created_at));
}

function sortCapes(capes: CapeEntry[]) {
  return [...capes].sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.created_at.localeCompare(a.created_at));
}


function formatPlaytime(seconds: number) {
  if (!seconds) return 'No playtime yet';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${Math.max(1, m)}m`;
}

function logClass(line: string) {
  const lower = line.toLowerCase();
  if (lower.includes('error') || lower.includes('exception') || lower.includes('crash') || lower.includes('failed')) return 'error';
  if (lower.includes('warn')) return 'warn';
  if (lower.includes('info')) return 'info';
  return '';
}

function filteredLogs(lines: string[], filter: 'all' | 'error' | 'warn' | 'info') {
  if (filter === 'all') return lines;
  return lines.filter((line) => logClass(line) === filter);
}

function PlayerHead({ username }: { username: string }) {
  return <img src={`https://mc-heads.net/avatar/${safeSkinName(username || 'Player')}/64`} alt="" />;
}

function contentSummary(files: InstanceFile[]) {
  if (!files.length) return 'Open to manage mods, texture packs, shaders, and settings.';
  const enabled = files.filter((file) => file.enabled).length;
  return `${enabled}/${files.length} content files enabled.`;
}

function PlayerPreview({ skinUrl, model = 'classic', capeUrl }: { skinUrl: string; model?: 'classic' | 'slim'; capeUrl?: string | null }) {
  const isDefaultRender = skinUrl.includes('default-steve-full');
  return <div className="player-model"><div className="model-glow" />{isDefaultRender ? <img className="default-full-render" src="/default-steve-full.png" alt="" /> : <SkinViewer3D skinUrl={skinUrl} model={model} capeUrl={capeUrl ?? undefined} size="large" />}</div>;
}

function PlayerRender({ username }: { username: string }) {
  const clean = safeSkinName(username || 'Player');
  return <SkinViewer3D skinUrl={`https://mc-heads.net/skin/${clean}`} model="classic" size="card" />;
}

function AddSkinArt() {
  return <img className="add-skin-art" src="/default-skin-add.png" alt="Add skin" />;
}

function SkinViewer3D({ skinUrl, capeUrl, model = 'classic', size = 'card' }: { skinUrl: string; capeUrl?: string; model?: 'classic' | 'slim'; size?: 'large' | 'card' | 'tiny' }) {
  const holderRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<SkinViewer | null>(null);
  const resolvedModel = model === 'slim' ? 'slim' : 'default';
  const dims = size === 'large' ? { w: 320, h: 520, zoom: 0.34 } : size === 'tiny' ? { w: 64, h: 64, zoom: 0.24 } : { w: 180, h: 240, zoom: 0.30 };

  useEffect(() => {
    const holder = holderRef.current;
    if (!holder) return;
    holder.replaceChildren();
    const canvas = document.createElement('canvas');
    canvas.className = 'skinview-canvas';
    holder.appendChild(canvas);

    let viewer: SkinViewer | null = null;
    try {
      viewer = new SkinViewer({
        canvas,
        width: dims.w,
        height: dims.h,
        skin: skinUrl,
        model: resolvedModel,
        cape: capeUrl || undefined,
        enableControls: false,
        zoom: dims.zoom,
        fov: 40,
        background: undefined,
        animation: new IdleAnimation()
      });
      viewerRef.current = viewer;
      viewer.autoRotate = false;
      viewer.playerWrapper.rotation.y = -0.12;
      viewer.playerObject.skin.head.rotation.y = 0.10;
      viewer.playerObject.skin.head.rotation.x = -0.04;
      viewer.playerObject.skin.leftArm.rotation.z = 0.06;
      viewer.playerObject.skin.rightArm.rotation.z = -0.06;
      viewer.playerObject.skin.leftLeg.rotation.x = -0.05;
      viewer.playerObject.skin.rightLeg.rotation.x = 0.05;
      viewer.playerObject.backEquipment = capeUrl ? 'cape' : null;
    } catch (err) {
      console.warn('Skin viewer failed', err);
      const img = document.createElement('img');
      img.className = 'skin-fallback-render';
      img.src = skinUrl === '/default-skin.png' ? '/default-steve-full.png' : '/default-steve-full.png';
      holder.replaceChildren(img);
    }

    return () => {
      try { viewer?.dispose(); } catch { /* ignore */ }
      if (viewerRef.current === viewer) viewerRef.current = null;
      holder.replaceChildren();
    };
  }, [skinUrl, capeUrl, resolvedModel, dims.w, dims.h, dims.zoom]);

  return <div className={`skinview-holder ${size}`} ref={holderRef} />;
}

function SkinCanvas({ src, model = 'classic', className = '' }: { src: string; model?: 'classic' | 'slim'; className?: string }) {
  return <div className={`skin-canvas ${className}`}><img className="skin-flat-backup" src={src} alt="" /><SkinViewer3D skinUrl={src} model={model} size={className.includes('large') ? 'large' : 'card'} /></div>;
}

function SearchSuggest({ className, value, onChange, hints, placeholder, onEnter }: { className: string; value: string; onChange: (value: string) => void; hints: string[]; placeholder: string; onEnter: () => void }) {
  const [focused, setFocused] = useState(false);
  const ref = useRef<HTMLLabelElement | null>(null);
  const q = value.trim().toLowerCase();
  const filtered = hints
    .filter((hint) => !q || hint.toLowerCase().includes(q) || hint.toLowerCase().startsWith(q.slice(0, Math.max(1, q.length - 1))))
    .slice(0, 7);

  useEffect(() => {
    function handleClick(event: MouseEvent) {
      if (!ref.current?.contains(event.target as Node)) setFocused(false);
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  return <label ref={ref} className={`${className} suggest-wrap`}><Search size={16} /><input value={value} placeholder={placeholder} onFocus={() => setFocused(true)} onChange={(e) => { onChange(e.target.value); setFocused(true); }} onKeyDown={(e) => e.key === 'Enter' && onEnter()} />{focused && filtered.length > 0 && <div className="suggest-menu">{filtered.map((hint) => <button type="button" key={hint} onMouseDown={(e) => { e.preventDefault(); onChange(hint); setFocused(false); setTimeout(onEnter, 0); }}>{titleCaseHint(hint)}</button>)}</div>}</label>;
}

function BrowserBase({ onBrowse }: { onBrowse: () => void }) {
  return <div className="empty-card browse-base"><PackageOpen size={30} /><h3>Browse content</h3><p>Start with the base page, or search for a specific mod, texture pack, or shader.</p><button className="primary" onClick={onBrowse}><Search size={16} /> Start Search</button></div>;
}

function CurseBase({ onBrowse }: { onBrowse: () => void }) {
  return <div className="empty-card browse-base"><PackageOpen size={30} /><h3>CurseForge Browser</h3><p>Start Search Minecraft mods, texture packs, and shaders with the same filters.</p><button className="primary" onClick={onBrowse}><Search size={16} /> Start Search</button></div>;
}

function ResultCard({ project, state, onInstall }: { project: ModrinthProject; state?: 'installing' | 'installed'; onInstall: () => void }) {
  return <article className="result-card"><div className="result-icon">{project.icon_url ? <img src={project.icon_url} alt="" /> : <Box size={26} />}</div><div className="result-main"><h3>{project.title}</h3><p>{project.description}</p><div className="chips"><span>{formatDownloads(project.downloads)} downloads</span><span>{project.project_type}</span>{project.author && <span>{project.author}</span>}</div></div><button className={`install ${state === 'installed' ? 'done' : ''}`} disabled={state === 'installing'} onClick={onInstall}>{state === 'installing' ? <Loader2 className="spin" size={16} /> : <Download size={16} />}{state === 'installing' ? 'Installing' : state === 'installed' ? 'Install' : 'Install'}</button></article>;
}

function CurseCard({ project }: { project: CurseProject }) {
  return <article className="result-card"><div className="result-icon">{project.logo_url ? <img src={project.logo_url} alt="" /> : <Box size={26} />}</div><div className="result-main"><h3>{project.name}</h3><p>{project.summary ?? 'No summary.'}</p><div className="chips"><span>{formatDownloads(project.download_count)} downloads</span><span>CurseForge</span></div></div><button className="install" disabled><HardDriveIcon /> Coming Next</button></article>;
}


function ServerCard({ server, busy, onPlay, onCopy }: { server: ServerEntry; busy: boolean; onPlay: () => void; onCopy: (value: string, label: string) => void }) {
  const players = server.players_online != null ? `${server.players_online}${server.players_max != null ? `/${server.players_max}` : ''}` : 'Hidden';
  const visibleTags = server.tags.slice(0, 5);
  return <article className={`server-card ${server.online ? 'online' : 'offline'}`}>
    <div className="server-top">
      <div className="server-icon">{server.icon_url ? <img src={server.icon_url} alt="" /> : <Server size={24} />}</div>
      <div className="server-title"><h3>{server.name}</h3><p>{server.address}</p></div>
      <span className={`server-status ${server.online ? 'online' : 'offline'}`}><Signal size={14} /> {server.online ? 'Online' : 'Offline'}</span>
    </div>
    <p className="server-desc">{server.description}</p>
    <div className="server-meta"><span>{players} players</span><span>{server.region}</span>{server.version && <span>{server.version}</span>}</div>
    <div className="server-tags">{visibleTags.map((tag) => <span key={tag}>{tag}</span>)}</div>
    <div className="server-actions"><button className="primary" disabled={busy || !server.online} onClick={onPlay}>{busy ? <Loader2 className="spin" size={16} /> : <Play size={16} fill="currentColor" />} Play Server</button><button className="ghost" onClick={() => onCopy(server.address, `Copied ${server.name} IP`)}>Copy IP</button></div>
  </article>;
}

function HardDriveIcon() {
  return <Box size={16} />;
}

function InstallModal({ project, instances, selectedId, installing, onCancel, onInstall }: { project: ModrinthProject; instances: Instance[]; selectedId?: string; installing: boolean; onCancel: () => void; onInstall: (id: string) => void }) {
  const [target, setTarget] = useState(selectedId ?? instances[0]?.id ?? '');
  return <div className="modal-backdrop"><div className="modal"><button className="modal-x" onClick={onCancel}><X size={16} /></button><h2>Install {project.title}</h2><p>Choose which instance should receive this content. Required dependencies are installed automatically when the source marks them as required.</p><CustomSelect value={target} onChange={setTarget} options={instances.map((instance) => ({ value: instance.id, label: `${instance.name} · ${niceLoader(instance.loader)} ${instance.minecraft_version}` }))} /><div className="row end"><button className="ghost" onClick={onCancel}>Cancel</button><button className="primary" disabled={!target || installing} onClick={() => onInstall(target)}>{installing ? <Loader2 className="spin" size={16} /> : <Download size={16} />} Install</button></div></div></div>;
}

function EditInstanceModal({ instance, versions, busy, onCancel, onChange, onSave }: { instance: Instance; versions: string[]; busy: boolean; onCancel: () => void; onChange: (instance: Instance) => void; onSave: (instance: Instance) => void }) {
  return <div className="modal-backdrop"><div className="modal"><button className="modal-x" onClick={onCancel}><X size={16} /></button><h2>Edit Instance</h2><p>Change the visible instance name, Minecraft version, or loader.</p><div className="edit-grid"><input value={instance.name} onChange={(e) => onChange({ ...instance, name: e.target.value })} /><CustomSelect value={instance.minecraft_version} onChange={(minecraft_version) => onChange({ ...instance, minecraft_version })} options={versions.map((v) => ({ value: v, label: v }))} /><CustomSelect value={instance.loader} onChange={(loader) => onChange({ ...instance, loader })} options={LOADERS.map((l) => ({ value: l, label: niceLoader(l) }))} /><label className="ram-edit"><span>Memory</span><input type="range" min="2048" max="12288" step="512" value={instance.ram_mb} onChange={(e) => onChange({ ...instance, ram_mb: Number(e.target.value) })} /><b>{instance.ram_mb} MB</b></label></div><div className="row end"><button className="ghost" onClick={onCancel}>Cancel</button><button className="primary" onClick={() => onSave(instance)} disabled={busy}>{busy ? <Loader2 className="spin" size={16} /> : <Check size={16} />} Save</button></div></div></div>;
}

function ThemeSelect({ value, onChange }: { value: ThemeName; onChange: (value: ThemeName) => void }) {
  return <CustomSelect value={value} onChange={(next) => onChange(next as ThemeName)} options={THEMES.map((theme) => ({ value: theme, label: theme.charAt(0).toUpperCase() + theme.slice(1), swatch: THEME_SWATCHES[theme] }))} />;
}

function CustomSelect({ value, onChange, options, placeholder = 'Select', disabled = false }: { value: string; onChange: (value: string) => void; options: { value: string; label: string; swatch?: string }[]; placeholder?: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const selected = options.find((option) => option.value === value);
  const label = selected?.label ?? placeholder;
  useEffect(() => {
    function handleClick(event: MouseEvent) {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);
  return <div ref={ref} className={`custom-select ${open ? 'open' : ''} ${disabled ? 'disabled' : ''}`}><button type="button" onClick={() => !disabled && setOpen(!open)}>{selected?.swatch && <i className="select-swatch" style={{ background: selected.swatch }} />}<span>{label}</span><ChevronDown size={16} /></button>{open && <div className="custom-menu">{options.map((option) => <button key={option.value} type="button" className={option.value === value ? 'active' : ''} title={option.label} onClick={() => { onChange(option.value); setOpen(false); }}>{option.swatch && <i className="select-swatch" style={{ background: option.swatch }} />}{option.label}</button>)}</div>}</div>;
}

function ModRow({ file, menuOpen, onMenu, onToggle, onDelete, onPause, onOpen }: { file: InstanceFile; menuOpen: boolean; onMenu: () => void; onToggle: () => void; onDelete: () => void; onPause: () => void; onOpen: () => void }) {
  const icon = file.icon_url;
  return <article className={`mod-row ${file.enabled ? '' : 'disabled'}`}>
    <div className="mod-icon">{icon ? <img src={icon} alt="" /> : <Box size={24} />}</div>
    <div className="mod-meta"><h3>{file.name}</h3><p>{formatSize(file.size_bytes)} {file.update_paused ? ' · updates paused' : ''}</p></div>
    <button className={`switch ${file.enabled ? 'on' : ''}`} onClick={onToggle} aria-label={file.enabled ? 'Disable content' : 'Enable content'}><span /></button>
    <div className="menu-wrap"><button className="icon-btn" onClick={onMenu}><MoreHorizontal size={18} /></button>{menuOpen && <div className="dot-menu"><button onClick={onOpen}><FolderOpen size={15} /> Open folder</button><button onClick={onPause}><CirclePause size={15} /> {file.update_paused ? 'Resume update checks' : 'Pause update checks'}</button><button className="danger" onClick={onDelete}><Trash2 size={15} /> Delete</button></div>}</div>
  </article>;
}


