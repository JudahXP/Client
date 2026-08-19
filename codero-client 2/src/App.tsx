import {
  Check,
  Download,
  FolderOpen,
  Home,
  Layers,
  LogIn,
  PackageOpen,
  Palette,
  Search,
  Server,
  Shield,
  User,
} from 'lucide-react';
import { ConfirmDialog, CustomSelect, SearchSuggest } from './components/ui';
import { EditInstanceModal, InstallModal } from './components/cards';
import { PlayerHead } from './components/Player';
import { useLauncher } from './hooks/useLauncher';
import { PAGE_HINTS } from './lib/constants';
import { niceLoader } from './lib/format';
import { AccountScreen } from './screens/AccountScreen';
import { BrowserScreen } from './screens/BrowserScreen';
import { CapesScreen } from './screens/CapesScreen';
import { HomeScreen } from './screens/HomeScreen';
import { InstanceScreen } from './screens/InstanceScreen';
import { InstancesScreen } from './screens/InstancesScreen';
import { LogsScreen } from './screens/LogsScreen';
import { ServersScreen } from './screens/ServersScreen';
import { SkinsScreen } from './screens/SkinsScreen';
import type { Page } from './types';

const NAV: { id: Page; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'instances', label: 'Instances', icon: Layers },
  { id: 'servers', label: 'Servers', icon: Server },
  { id: 'logs', label: 'Logs', icon: PackageOpen },
  { id: 'browser', label: 'Browser', icon: Search },
  { id: 'skins', label: 'Skins', icon: User },
  { id: 'capes', label: 'Capes', icon: Palette },
  { id: 'account', label: 'Profile', icon: Shield },
];

function pageMeta(page: Page, instanceName?: string): { title: string; subtitle: string } {
  switch (page) {
    case 'home':
      return { title: 'Home', subtitle: 'Clean Minecraft launcher for macOS, Windows, and Linux.' };
    case 'browser':
      return { title: 'Content Browser', subtitle: 'Install mods, texture packs, and shaders into any instance.' };
    case 'servers':
      return { title: 'Server Browser', subtitle: 'Browse Minecraft servers with live status, tags, regions, and quick join.' };
    case 'instances':
      return { title: 'Instances', subtitle: 'Create clean profiles with isolated mods, packs, shaders, and settings.' };
    case 'instance':
      return { title: instanceName ?? 'Instance', subtitle: 'Manage this instance, its content, and its runtime.' };
    case 'logs':
      return { title: 'Launch Logs', subtitle: 'Review launch logs, warnings, and errors.' };
    case 'skins':
      return { title: 'Skin Library', subtitle: 'Browse, import, preview, and wear Minecraft skins.' };
    case 'capes':
      return { title: 'Cape Library', subtitle: 'Manage capes, favorites, providers, and cape support.' };
    case 'account':
      return { title: 'Account', subtitle: 'Manage Microsoft accounts, skins, capes, and appearance.' };
    default:
      return { title: 'Codero Client', subtitle: '' };
  }
}

export default function App() {
  const launcher = useLauncher();
  const {
    page,
    setPage,
    pageSearch,
    setPageSearch,
    goToPageSearch,
    selectedInstance,
    selectedInstanceId,
    setSelectedInstanceId,
    instances,
    accountName,
    status,
    busy,
    toast,
    openContentDownloader,
    openSelectedFolder,
    pendingProject,
    setPendingProject,
    installing,
    installModrinth,
    editingInstance,
    setEditingInstance,
    saveEdit,
    versionOptions,
    confirmDelete,
    setConfirmDelete,
    confirmDeleteInstance,
  } = launcher;

  const meta = pageMeta(page, selectedInstance?.name);

  return (
    <main className="shell">
      {/* ------------------------------ Dock ------------------------------ */}
      <aside className="dock">
        <div className="dock__mark">
          <img src="/codero-client-logo.png" alt="Codero Client" />
        </div>
        <nav className="dock__nav" aria-label="Primary">
          {NAV.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                className={`dock-btn ${page === item.id ? 'active' : ''}`}
                data-tip={item.label}
                aria-label={item.label}
                onClick={() => setPage(item.id)}
              >
                <Icon size={20} />
              </button>
            );
          })}
        </nav>
        <div className="dock__line" />
        <button className="dock__avatar" onClick={() => setPage('account')} title="Profile" aria-label="Profile">
          {accountName ? <PlayerHead username={accountName} /> : <img src="/default-steve-full.png" alt="" />}
        </button>
      </aside>

      {/* ---------------------------- Main area --------------------------- */}
      <div className="main">
        {/* Sidebar */}
        <aside className="sidebar">
          <div className="sidebar__brand">
            <img src="/codero-client-logo.png" alt="" />
            <div>
              <h1>CODERO</h1>
              <span>Client</span>
            </div>
          </div>

          <SearchSuggest
            value={pageSearch}
            onChange={setPageSearch}
            hints={PAGE_HINTS}
            placeholder="Search pages..."
            onEnter={goToPageSearch}
          />

          <div className="sidebar__section">
            <span className="sidebar__title">Library</span>
            <div className="sidebar__stat">
              <b>{instances.length}</b>
              <span>Instances</span>
            </div>
          </div>

          <div className="sidebar__section">
            <span className="sidebar__title">Current Instance</span>
            {selectedInstance ? (
              <button className="sidebar__instance" onClick={() => setPage('instance')}>
                <b>{selectedInstance.name}</b>
                <span>
                  {niceLoader(selectedInstance.loader)} {selectedInstance.minecraft_version}
                </span>
              </button>
            ) : (
              <p>No instance selected.</p>
            )}
          </div>

          <div className="sidebar__section">
            <span className="sidebar__title">Quick Actions</span>
            <button className="sidebar__action" onClick={() => openContentDownloader('mods')}>
              <Download size={16} /> Download Content
            </button>
            <button className="sidebar__action" onClick={() => openSelectedFolder()}>
              <FolderOpen size={16} /> Open Folder
            </button>
            <button className="sidebar__action" onClick={() => setPage('account')}>
              {accountName ? <User size={16} /> : <LogIn size={16} />}
              {accountName ? 'Manage Profile' : 'Sign In'}
            </button>
          </div>

          <div className="sidebar__note">
            <b>Codero Client</b>
            <p>Release 27. Some online services may still require account-provider approval.</p>
          </div>
        </aside>

        {/* Content */}
        <section className="content">
          <header className="topbar">
            <div>
              <h1>{meta.title}</h1>
              <p>{meta.subtitle}</p>
            </div>
            <div className="topbar__actions">
              <CustomSelect
                value={selectedInstanceId}
                onChange={setSelectedInstanceId}
                options={instances.map((i) => ({ value: i.id, label: i.name }))}
                placeholder="No instances"
              />
              <button className="btn btn--ghost" onClick={() => setPage('account')}>
                <User size={16} /> Profiles
              </button>
            </div>
          </header>

          {page === 'home' && <HomeScreen launcher={launcher} />}
          {page === 'browser' && <BrowserScreen launcher={launcher} />}
          {page === 'servers' && <ServersScreen launcher={launcher} />}
          {page === 'instances' && <InstancesScreen launcher={launcher} />}
          {page === 'instance' && <InstanceScreen launcher={launcher} />}
          {page === 'logs' && <LogsScreen launcher={launcher} />}
          {page === 'skins' && <SkinsScreen launcher={launcher} />}
          {page === 'capes' && <CapesScreen launcher={launcher} />}
          {page === 'account' && <AccountScreen launcher={launcher} />}
        </section>
      </div>

      {/* --------------------------- Status bar --------------------------- */}
      <footer className="statusbar">
        <span className={`statusbar__dot ${busy ? 'busy' : ''}`} />
        <span>{busy ? 'Working' : 'Idle'}</span>
        <p>{status}</p>
      </footer>

      {/* ------------------------------ Toast ------------------------------ */}
      {toast && (
        <div className="toast" role="status">
          <Check size={15} />
          {toast}
        </div>
      )}

      {/* ----------------------------- Modals ------------------------------ */}
      {pendingProject && (
        <InstallModal
          project={pendingProject}
          instances={instances}
          selectedId={selectedInstance?.id}
          installing={installing[pendingProject.project_id] === 'installing'}
          onCancel={() => setPendingProject(null)}
          onInstall={(id) => installModrinth(pendingProject, id)}
        />
      )}

      {editingInstance && (
        <EditInstanceModal
          instance={editingInstance}
          versions={versionOptions}
          busy={busy === 'edit'}
          onCancel={() => setEditingInstance(null)}
          onChange={(next) => setEditingInstance(next)}
          onSave={saveEdit}
        />
      )}

      {confirmDelete && (
        <ConfirmDialog
          title={`Delete ${confirmDelete.name}?`}
          message="This removes its isolated launcher folder, including mods, texture packs, and shaders. This cannot be undone."
          confirmLabel="Delete Instance"
          busy={busy === 'instance-action'}
          onConfirm={confirmDeleteInstance}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </main>
  );
}
