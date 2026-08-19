import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FALLBACK_VERSIONS, PROJECT_TYPES, SKIN_CATALOG } from '../lib/constants';
import { sortCapes, sortInstances } from '../lib/format';
import { validateMinecraftCape, validateMinecraftSkin } from '../lib/skin';
import type {
  AccountState,
  AuthStart,
  CapeEntry,
  CurseProject,
  InstallReport,
  Instance,
  InstanceFile,
  InstanceFileKind,
  LauncherAccount,
  LauncherState,
  LaunchPlan,
  MinecraftVersion,
  ModrinthProject,
  Page,
  RuntimeReport,
  ServerEntry,
  SkinEntry,
  ThemeName,
} from '../types';

const DEFAULT_RAM_MB = 4096;
const curseClassIds: Record<string, number> = { mod: 6, resourcepack: 12, shader: 6552 };

function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function useLauncher() {
  /* ----------------------------- navigation ------------------------------ */
  const [page, setPage] = useState<Page>('home');

  /* ---------------------------- core data -------------------------------- */
  const [state, setState] = useState<LauncherState | null>(null);
  const [account, setAccount] = useState<AccountState | null>(null);
  const [accounts, setAccounts] = useState<LauncherAccount[]>([]);
  const [skins, setSkins] = useState<SkinEntry[]>([]);
  const [instances, setInstances] = useState<Instance[]>([]);
  const [versions, setVersions] = useState<MinecraftVersion[]>([]);
  const [selectedInstanceId, setSelectedInstanceId] = useState('');
  const [status, setStatus] = useState('Ready.');
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  /* --------------------------- preferences ------------------------------- */
  const [theme, setTheme] = useState<ThemeName>(
    () => (localStorage.getItem('codero-theme') as ThemeName) || 'codero'
  );
  const [accent, setAccent] = useState(() => localStorage.getItem('codero-accent') || 'auto');
  const [backgroundEffect, setBackgroundEffect] = useState(
    () => localStorage.getItem('codero-background-effect') || 'grid'
  );
  const [pinnedInstances, setPinnedInstances] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('codero-pinned-instances') || '[]');
    } catch {
      return [];
    }
  });
  const [instanceIcons, setInstanceIcons] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(localStorage.getItem('codero-instance-icons') || '{}');
    } catch {
      return {};
    }
  });

  /* ---------------------------- accounts --------------------------------- */
  const [loginSetupOpen, setLoginSetupOpen] = useState(false);
  const [msClientId, setMsClientId] = useState('');

  /* ------------------------------ skins ---------------------------------- */
  const [skinModel, setSkinModel] = useState<'classic' | 'slim'>('classic');
  const [usernameSkinQuery, setUsernameSkinQuery] = useState('');
  const [skinDisplayName, setSkinDisplayName] = useState('');
  const [skinCatalogQuery, setSkinCatalogQuery] = useState('');

  /* ------------------------------ capes ---------------------------------- */
  const [capes, setCapes] = useState<CapeEntry[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('codero-capes') || '[]');
    } catch {
      return [];
    }
  });
  const [capeTab, setCapeTab] = useState<'all' | 'my' | 'favorites' | 'vanilla'>('all');

  /* ---------------------------- instances -------------------------------- */
  const [newName, setNewName] = useState('');
  const [newVersion, setNewVersion] = useState(FALLBACK_VERSIONS[0]);
  const [newLoader, setNewLoader] = useState('fabric');
  const [editingInstance, setEditingInstance] = useState<Instance | null>(null);
  const [instanceMenuOpen, setInstanceMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Instance | null>(null);

  /* ---------------------------- instance content -------------------------- */
  const [content, setContent] = useState<InstanceFile[]>([]);
  const [contentTab, setContentTab] = useState<InstanceFileKind>('mods');
  const [contentQuery, setContentQuery] = useState('');
  const [openFileMenu, setOpenFileMenu] = useState<string | null>(null);
  const [contentMenuOpen, setContentMenuOpen] = useState(false);
  const [dropActive, setDropActive] = useState(false);

  /* ------------------------------ logs ----------------------------------- */
  const [logFilter, setLogFilter] = useState<'all' | 'error' | 'warn' | 'info'>('all');
  const [logLines, setLogLines] = useState<string[]>([]);
  const [logFiles, setLogFiles] = useState<{ name: string; path: string }[]>([]);
  const [selectedLogFile, setSelectedLogFile] = useState('latest');

  /* ------------------------------ servers --------------------------------- */
  const [serverQuery, setServerQuery] = useState('');
  const [serverTag, setServerTag] = useState('all');
  const [serverOffset, setServerOffset] = useState(0);
  const [servers, setServers] = useState<ServerEntry[]>([]);

  /* ------------------------------ browser -------------------------------- */
  const [query, setQuery] = useState('');
  const [source, setSource] = useState<'modrinth' | 'curseforge'>('modrinth');
  const [gameVersion, setGameVersion] = useState(FALLBACK_VERSIONS[0]);
  const [loader, setLoader] = useState('fabric');
  const [projectType, setProjectType] = useState('mod');
  const [modrinthResults, setModrinthResults] = useState<ModrinthProject[]>([]);
  const [curseResults, setCurseResults] = useState<CurseProject[]>([]);
  const [installing, setInstalling] = useState<Record<string, 'installing' | 'installed'>>({});
  const [pendingProject, setPendingProject] = useState<ModrinthProject | null>(null);
  const [pageOffset, setPageOffset] = useState(0);

  /* ---------------------------- home controls ----------------------------- */
  const [pageSearch, setPageSearch] = useState('');
  const [playMenuOpen, setPlayMenuOpen] = useState(false);

  /* ------------------------------ refs ------------------------------------ */
  const fileInput = useRef<HTMLInputElement | null>(null);
  const skinInput = useRef<HTMLInputElement | null>(null);
  const capeInput = useRef<HTMLInputElement | null>(null);
  const instanceIconInput = useRef<HTMLInputElement | null>(null);

  /* --------------------------- derived values ----------------------------- */
  const selectedInstance = instances.find((i) => i.id === selectedInstanceId) ?? instances[0];
  const activeRamMb = selectedInstance?.ram_mb ?? DEFAULT_RAM_MB;
  const versionOptions = versions.length ? versions.map((v) => v.id) : FALLBACK_VERSIONS;
  const accountName = account?.logged_in ? account.username : null;
  const playerSkinUrl = account?.logged_in && account.skin_url ? account.skin_url : '/default-steve-full.png';
  const displayName = accountName || 'Sign In';
  const contentType = PROJECT_TYPES.find((item) => item.value === projectType) ?? PROJECT_TYPES[0];
  const skinCatalog = SKIN_CATALOG.filter(
    (name) => !skinCatalogQuery.trim() || name.toLowerCase().includes(skinCatalogQuery.trim().toLowerCase())
  );
  const selectedFiles = content
    .filter((file) => file.kind === contentTab)
    .filter(
      (file) => !contentQuery.trim() || file.name.toLowerCase().includes(contentQuery.trim().toLowerCase())
    );
  const visibleCapes = sortCapes(capeTab === 'favorites' ? capes.filter((c) => c.favorite) : capes);

  /* ---------------------------- preferences ------------------------------ */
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
    document.documentElement.dataset.bgEffect = backgroundEffect;
    localStorage.setItem('codero-background-effect', backgroundEffect);
  }, [backgroundEffect]);

  useEffect(() => {
    localStorage.setItem('codero-capes', JSON.stringify(capes));
  }, [capes]);

  useEffect(() => {
    localStorage.setItem('codero-pinned-instances', JSON.stringify(pinnedInstances));
  }, [pinnedInstances]);

  useEffect(() => {
    localStorage.setItem('codero-instance-icons', JSON.stringify(instanceIcons));
  }, [instanceIcons]);

  /* ------------------------------- toast ---------------------------------- */
  function showToast(message: string) {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = window.setTimeout(() => setToast(null), 2200);
  }

  /* ---------------------------- data loading ------------------------------ */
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
      const result = await invoke<MinecraftVersion[]>('list_minecraft_versions', {
        includeSnapshots: false,
      });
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
    if (!isTauri()) {
      setStatus('Preview mode — launch the desktop app for accounts, instances, and downloads.');
      return;
    }
    invoke<LauncherState>('launcher_state').then(setState).catch((err) => setStatus(String(err)));
    refreshInstances().catch((err) => setStatus(String(err)));
    refreshAccount().catch((err) => setStatus(String(err)));
    invoke<boolean>('microsoft_client_id_state')
      .then((ready) => {
        if (!ready) setLoginSetupOpen(true);
      })
      .catch(() => {});
    refreshVersions().catch((err) => setStatus(String(err)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    refreshContent().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedInstanceId, instances.length]);

  /* Reset transient menus when the page or instance changes. */
  useEffect(() => {
    setInstanceMenuOpen(false);
    setContentMenuOpen(false);
    setOpenFileMenu(null);
    setPlayMenuOpen(false);
  }, [page, selectedInstanceId]);

  /* Auto-search the content browser on first visit. */
  useEffect(() => {
    if (page === 'browser' && source === 'modrinth' && query.trim() && modrinthResults.length === 0 && !busy) {
      searchContent(true).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, source, projectType, query]);

  /* Auto-load servers on first visit. */
  useEffect(() => {
    if (page === 'servers' && servers.length === 0 && !busy) {
      searchServers(true).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  /* Live log tail while the logs page is open. */
  useEffect(() => {
    if (page !== 'logs' || !selectedInstance?.id) return;
    let cancelled = false;
    async function tick() {
      try {
        const files = await invoke<{ name: string; path: string }[]>('list_instance_log_files', {
          instanceId: selectedInstance!.id,
        });
        if (!cancelled) setLogFiles(files);
        const lines =
          selectedLogFile === 'latest'
            ? await invoke<string[]>('read_instance_logs', { instanceId: selectedInstance!.id, limit: 900 })
            : await invoke<string[]>('read_instance_log_file', {
                instanceId: selectedInstance!.id,
                fileName: selectedLogFile,
                limit: 900,
              });
        if (!cancelled) setLogLines(lines);
      } catch {
        /* Keep the log screen stable while Minecraft is writing files. */
      }
    }
    tick();
    const id = window.setInterval(tick, 1500);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [page, selectedInstance?.id, selectedLogFile]);

  /* Refresh the instance list while the launcher-side pages are open. */
  useEffect(() => {
    const id = window.setInterval(() => {
      if (page === 'home' || page === 'instances' || page === 'instance') {
        invoke<Instance[]>('list_instances')
          .then((latest) => {
            setInstances(latest);
            if (selectedInstanceId && !latest.some((i) => i.id === selectedInstanceId)) {
              setSelectedInstanceId(latest[0]?.id ?? '');
            }
          })
          .catch(() => {});
      }
    }, 5000);
    return () => window.clearInterval(id);
  }, [page, selectedInstanceId]);

  /* ------------------------------ instances ------------------------------- */
  async function createInstance() {
    setBusy('create');
    try {
      const created = await invoke<Instance>('create_instance', {
        req: {
          name: newName.trim() || 'New Instance',
          minecraft_version: newVersion,
          loader: newLoader,
          ram_mb: DEFAULT_RAM_MB,
        },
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

  async function saveEdit(instance: Instance) {
    setBusy('edit');
    try {
      const updated = await invoke<Instance>('edit_instance', {
        instanceId: instance.id,
        name: instance.name,
        minecraftVersion: instance.minecraft_version,
        loader: instance.loader,
        ramMb: instance.ram_mb,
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

  function requestDeleteInstance(instance: Instance) {
    setConfirmDelete(instance);
  }

  async function confirmDeleteInstance() {
    if (!confirmDelete) return;
    const instance = confirmDelete;
    setBusy('instance-action');
    try {
      await invoke('stop_instance', { instanceId: instance.id }).catch(() => {});
      await invoke('delete_instance', { instanceId: instance.id });
      const updated = await invoke<Instance[]>('list_instances');
      setInstances(updated);
      setSelectedInstanceId(updated[0]?.id ?? '');
      setPage('instances');
      setStatus('Instance deleted.');
      setConfirmDelete(null);
    } catch (err) {
      setStatus(String(err));
    } finally {
      setBusy(null);
    }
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

  function togglePinInstance(id: string) {
    setPinnedInstances((old) => (old.includes(id) ? old.filter((v) => v !== id) : [id, ...old]));
    showToast('Instance pin updated');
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

  /* --------------------------- content files ------------------------------ */
  async function importFiles(files: FileList | File[]) {
    if (!selectedInstance) return setStatus('Create or select an instance first.');
    const fileArray = Array.from(files);
    if (!fileArray.length) return;
    setBusy('import');
    try {
      for (const file of fileArray) {
        const buffer = await file.arrayBuffer();
        const bytes = Array.from(new Uint8Array(buffer));
        await invoke('import_instance_file', {
          instanceId: selectedInstance.id,
          kind: contentTab,
          fileName: file.name,
          bytes,
        });
      }
      await refreshContent();
      const label = contentTab === 'mods' ? 'Mods' : contentTab === 'resourcepacks' ? 'Texture Packs' : 'Shaders';
      setStatus(`Imported ${fileArray.length} file${fileArray.length === 1 ? '' : 's'} into ${label}.`);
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
    await invoke('toggle_instance_file', {
      instanceId: selectedInstance.id,
      kind: file.kind,
      fileName: file.name,
    });
    await refreshContent();
  }

  async function deleteFile(file: InstanceFile) {
    if (!selectedInstance) return;
    await invoke('delete_instance_file', {
      instanceId: selectedInstance.id,
      kind: file.kind,
      fileName: file.name,
    });
    setOpenFileMenu(null);
    await refreshContent();
    setStatus(`${file.name.replace(/\.disabled$/, '')} deleted.`);
  }

  async function pauseFile(file: InstanceFile) {
    if (!selectedInstance) return;
    await invoke('set_instance_file_update_paused', {
      instanceId: selectedInstance.id,
      kind: file.kind,
      fileName: file.name,
      paused: !file.update_paused,
    });
    setOpenFileMenu(null);
    await refreshContent();
  }

  /* ----------------------------- launching -------------------------------- */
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

  async function launchSelected(instanceId?: string) {
    const target = instances.find((i) => i.id === instanceId) ?? selectedInstance;
    if (!target) return setStatus('Create or select an instance first.');
    setBusy('launch');
    try {
      const plan = await invoke<LaunchPlan>('launch_instance', {
        instanceId: target.id,
        ramMb: target.ram_mb ?? DEFAULT_RAM_MB,
      });
      setSelectedInstanceId(target.id);
      setStatus(plan.notes?.[0] ?? 'Minecraft started.');
      await refreshInstances();
      setPage('logs');
      setTimeout(() => refreshLogs(target.id), 700);
    } catch (err) {
      const message = String(err);
      setStatus(message);
      if (message.toLowerCase().includes('sign in') || message.toLowerCase().includes('microsoft')) {
        setPage('account');
      }
    } finally {
      setBusy(null);
    }
  }

  async function stopSelected() {
    if (!selectedInstance) return setStatus('Create or select an instance first.');
    setBusy('stop');
    try {
      await invoke('stop_instance', { instanceId: selectedInstance.id });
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
      const files = await invoke<{ name: string; path: string }[]>('list_instance_log_files', {
        instanceId,
      });
      setLogFiles(files);
      const lines =
        selectedLogFile === 'latest'
          ? await invoke<string[]>('read_instance_logs', { instanceId, limit: 900 })
          : await invoke<string[]>('read_instance_log_file', { instanceId, fileName: selectedLogFile, limit: 900 });
      setLogLines(lines);
      setPage('logs');
      setStatus(`Loaded ${lines.length} log lines.`);
    } catch (err) {
      setStatus(String(err));
    } finally {
      setBusy(null);
    }
  }

  /* ------------------------------- accounts ------------------------------- */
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
          await refreshAccount();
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
    setAccounts([]);
    setStatus('Signed out.');
  }

  async function saveLoginSetup() {
    if (!msClientId.trim()) return setStatus('Paste your Microsoft public-client Application ID first.');
    try {
      await invoke('save_microsoft_client_id', { clientId: msClientId.trim() });
      setLoginSetupOpen(false);
      setStatus('Microsoft login setup saved. You can sign in now.');
    } catch (err) {
      setStatus(String(err));
    }
  }

  async function switchAccount(uuid: string) {
    try {
      const result = await invoke<AccountState>('switch_account', { uuid });
      setAccount(result);
      await refreshAccount();
      setStatus(`Switched to ${result.username}.`);
    } catch (err) {
      setStatus(String(err));
    }
  }

  async function removeAccount(uuid: string) {
    try {
      const result = await invoke<AccountState>('remove_account', { uuid });
      setAccount(result);
      await refreshAccount();
      setStatus('Account removed from this launcher.');
    } catch (err) {
      setStatus(String(err));
    }
  }

  /* -------------------------------- skins --------------------------------- */
  async function importSkin(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    try {
      await validateMinecraftSkin(file);
      const bytes = Array.from(new Uint8Array(await file.arrayBuffer()));
      await invoke<SkinEntry>('import_skin_file', {
        fileName: file.name,
        bytes,
        model: skinModel,
        displayName: skinDisplayName.trim() || file.name.replace(/\.png$/i, ''),
      });
      setSkinDisplayName('');
      await refreshAccount();
      setStatus(`${file.name} added to the skin library.`);
    } catch (err) {
      setStatus(String(err));
    } finally {
      if (skinInput.current) skinInput.current.value = '';
    }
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
    } catch (err) {
      setStatus(String(err));
    } finally {
      setBusy(null);
    }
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
    } catch (err) {
      setStatus(String(err));
    } finally {
      setBusy(null);
    }
  }

  async function wearSkin(id: string) {
    try {
      const result = await invoke<AccountState>('upload_skin_to_minecraft', { id });
      setAccount(result);
      await refreshAccount();
      setStatus('Skin uploaded to your Minecraft profile. Restart Minecraft if it was already open.');
    } catch (err) {
      setStatus(String(err));
    }
  }

  async function deleteSkin(id: string) {
    try {
      const result = await invoke<SkinEntry[]>('delete_skin_file', { id });
      setSkins(result);
      setStatus('Skin removed from the launcher library.');
    } catch (err) {
      setStatus(String(err));
    }
  }

  /* -------------------------------- capes --------------------------------- */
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
    const entry: CapeEntry = {
      id: crypto.randomUUID(),
      name: file.name.replace(/\.png$/i, ''),
      data_url: dataUrl,
      favorite: false,
      created_at: new Date().toISOString(),
    };
    setCapes((old) => [entry, ...old]);
    showToast('Cape added');
    setStatus(`${file.name} added to the cape library.`);
    if (capeInput.current) capeInput.current.value = '';
  }

  function toggleCapeFavorite(id: string) {
    setCapes((old) => old.map((cape) => (cape.id === id ? { ...cape, favorite: !cape.favorite } : cape)));
    showToast('Cape favorite updated');
  }

  function deleteCape(id: string) {
    setCapes((old) => old.filter((cape) => cape.id !== id));
    showToast('Cape removed');
  }

  async function installCapeSupport() {
    if (!selectedInstance) return setStatus('Create or select an instance first.');
    setBusy('cape-support');
    try {
      await invoke<InstallReport>('install_modrinth_project', {
        projectId: 'capes',
        instanceId: selectedInstance.id,
        gameVersion: selectedInstance.minecraft_version,
        loader: selectedInstance.loader === 'vanilla' ? 'fabric' : selectedInstance.loader,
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

  /* ------------------------------- browser -------------------------------- */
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
          req: {
            query: trimmedQuery,
            project_type: projectType,
            game_version: gameVersion,
            loader: projectType === 'mod' ? loader : '',
            limit: 30,
            offset: effectiveOffset,
          },
        });
        setModrinthResults(results);
        setCurseResults([]);
        setStatus(
          results.length
            ? `Showing ${results.length} ${contentType.label.toLowerCase()}.`
            : 'No results found. Try another version or loader.'
        );
      } else {
        const results = await invoke<CurseProject[]>('search_curseforge', {
          req: {
            query: trimmedQuery,
            api_key: '',
            game_version: gameVersion,
            class_id: curseClassIds[projectType],
            limit: 30,
            offset: effectiveOffset,
          },
        });
        setCurseResults(results);
        setModrinthResults([]);
        setStatus(results.length ? `Showing ${results.length} CurseForge results.` : 'No CurseForge results found.');
      }
    } catch (err) {
      setCurseResults([]);
      setModrinthResults([]);
      setStatus(String(err));
    } finally {
      setBusy(null);
    }
  }

  function openContentDownloader(kind: InstanceFileKind) {
    const match = PROJECT_TYPES.find((item) => item.kind === kind) ?? PROJECT_TYPES[0];
    setProjectType(match.value);
    setPage('browser');
    setTimeout(() => {
      if (query.trim()) searchContent(true);
    }, 0);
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
        loader: projectType === 'mod' ? loader : '',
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

  /* ------------------------------- servers -------------------------------- */
  async function searchServers(silent = false, offset = serverOffset) {
    const effectiveOffset = serverQuery.trim() ? 0 : offset;
    if (effectiveOffset !== serverOffset) setServerOffset(effectiveOffset);
    setBusy('servers');
    if (!silent) setStatus('Searching servers...');
    try {
      const result = await invoke<ServerEntry[]>('search_servers', {
        req: { query: serverQuery, tag: serverTag, limit: 20, offset: effectiveOffset },
      });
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
      const plan = await invoke<LaunchPlan>('launch_server', {
        instanceId: selectedInstance.id,
        ramMb: activeRamMb,
        address: server.address,
      });
      setStatus(plan.notes?.[0] ?? `Launching ${server.name}.`);
      setPage('logs');
      setTimeout(() => refreshLogs(selectedInstance.id), 700);
    } catch (err) {
      const message = String(err);
      setStatus(message);
      if (message.toLowerCase().includes('sign in') || message.toLowerCase().includes('microsoft')) {
        setPage('account');
      }
    } finally {
      setBusy(null);
    }
  }

  /* ------------------------------- clipboard ------------------------------ */
  async function copyText(value: string, label = 'Copied') {
    try {
      await navigator.clipboard?.writeText(value);
      showToast(label);
      setStatus(label);
    } catch {
      setStatus('Clipboard access was blocked.');
    }
  }

  /* ----------------------------- page search ------------------------------ */
  function goToPageSearch() {
    const q = pageSearch.trim().toLowerCase();
    if (!q) return;
    if (q.includes('server') || q.includes('smp') || q.includes('hypixel')) setPage('servers');
    else if (q.includes('mod') || q.includes('shader') || q.includes('texture') || q.includes('browser')) setPage('browser');
    else if (q.includes('instance')) setPage('instances');
    else if (q.includes('skin')) setPage('skins');
    else if (q.includes('cape')) setPage('capes');
    else if (q.includes('log')) setPage('logs');
    else if (q.includes('account') || q.includes('login') || q.includes('profile') || q.includes('theme')) setPage('account');
    else setPage('home');
    setPageSearch('');
  }

  /* ------------------------------ return ----------------------------------- */
  return {
    /* navigation */
    page,
    setPage,
    pageSearch,
    setPageSearch,
    goToPageSearch,
    /* core */
    state,
    account,
    accounts,
    skins,
    instances,
    versions,
    selectedInstanceId,
    setSelectedInstanceId,
    selectedInstance,
    activeRamMb,
    versionOptions,
    accountName,
    playerSkinUrl,
    displayName,
    status,
    busy,
    toast,
    showToast,
    /* preferences */
    theme,
    setTheme,
    accent,
    setAccent,
    backgroundEffect,
    setBackgroundEffect,
    pinnedInstances,
    instanceIcons,
    /* accounts */
    loginSetupOpen,
    setLoginSetupOpen,
    msClientId,
    setMsClientId,
    startLogin,
    logout,
    saveLoginSetup,
    switchAccount,
    removeAccount,
    /* skins */
    skinModel,
    setSkinModel,
    usernameSkinQuery,
    setUsernameSkinQuery,
    skinDisplayName,
    setSkinDisplayName,
    skinCatalogQuery,
    setSkinCatalogQuery,
    skinCatalog,
    importSkin,
    importSkinFromUsername,
    importSkinByUsername,
    wearSkin,
    deleteSkin,
    /* capes */
    capes,
    capeTab,
    setCapeTab,
    visibleCapes,
    importCape,
    toggleCapeFavorite,
    deleteCape,
    installCapeSupport,
    /* instances */
    newName,
    setNewName,
    newVersion,
    setNewVersion,
    newLoader,
    setNewLoader,
    editingInstance,
    setEditingInstance,
    instanceMenuOpen,
    setInstanceMenuOpen,
    createInstance,
    saveEdit,
    requestDeleteInstance,
    confirmDelete,
    setConfirmDelete,
    confirmDeleteInstance,
    duplicateSelected,
    exportSelected,
    setSelectedInstanceIcon,
    togglePinInstance,
    openSelectedFolder,
    /* content */
    content,
    contentTab,
    setContentTab,
    contentQuery,
    setContentQuery,
    selectedFiles,
    openFileMenu,
    setOpenFileMenu,
    contentMenuOpen,
    setContentMenuOpen,
    dropActive,
    setDropActive,
    importFiles,
    toggleFile,
    deleteFile,
    pauseFile,
    /* logs */
    logFilter,
    setLogFilter,
    logLines,
    logFiles,
    selectedLogFile,
    setSelectedLogFile,
    refreshLogs,
    /* servers */
    serverQuery,
    setServerQuery,
    serverTag,
    setServerTag,
    serverOffset,
    setServerOffset,
    servers,
    searchServers,
    launchServer,
    /* browser */
    query,
    setQuery,
    source,
    setSource,
    gameVersion,
    setGameVersion,
    loader,
    setLoader,
    projectType,
    setProjectType,
    contentType,
    modrinthResults,
    curseResults,
    installing,
    pendingProject,
    setPendingProject,
    pageOffset,
    setPageOffset,
    searchContent,
    openContentDownloader,
    installModrinth,
    /* home */
    playMenuOpen,
    setPlayMenuOpen,
    prepareRuntime,
    launchSelected,
    stopSelected,
    copyText,
    /* refs */
    fileInput,
    skinInput,
    capeInput,
    instanceIconInput,
    /* helpers */
    refreshInstances,
    refreshAccount,
    refreshVersions,
    refreshContent,
  };
}

export type Launcher = ReturnType<typeof useLauncher>;
