import {
  ArrowLeft,
  ChevronDown,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FolderOpen,
  Loader2,
  PackageOpen,
  Play,
  Search,
  Settings,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { DotMenu, ModRow } from '../components/cards';
import { EmptyState } from '../components/ui';
import type { Launcher } from '../hooks/useLauncher';
import { PROJECT_TYPES } from '../lib/constants';
import { folderLabel, formatPlaytime, niceLoader } from '../lib/format';
import type { InstanceFileKind } from '../types';

export function InstanceScreen({ launcher }: { launcher: Launcher }) {
  const {
    selectedInstance,
    setPage,
    busy,
    launchSelected,
    stopSelected,
    refreshLogs,
    activeRamMb,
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
    instanceMenuOpen,
    setInstanceMenuOpen,
    dropActive,
    setDropActive,
    importFiles,
    toggleFile,
    deleteFile,
    pauseFile,
    openSelectedFolder,
    openContentDownloader,
    setEditingInstance,
    duplicateSelected,
    exportSelected,
    setSelectedInstanceIcon,
    requestDeleteInstance,
    instanceIconInput,
    fileInput,
  } = launcher;

  if (!selectedInstance) {
    return (
      <section className="panel">
        <EmptyState
          icon={PackageOpen}
          title="No instance selected"
          description="Create or select an instance to manage its mods, texture packs, and shaders."
          action={
            <button className="btn btn--primary" onClick={() => setPage('instances')}>
              Go to Instances
            </button>
          }
        />
      </section>
    );
  }

  return (
    <section
      className="instance-detail"
      onDragOver={(e) => {
        e.preventDefault();
        setDropActive(true);
      }}
      onDragLeave={() => setDropActive(false)}
      onDrop={(e) => {
        e.preventDefault();
        importFiles(e.dataTransfer.files);
      }}
    >
      <div className={`drop-shade ${dropActive ? 'active' : ''}`}>Drop files to import</div>

      <div className="instance-hero">
        <div>
          <button className="back-link" onClick={() => setPage('instances')}>
            <ArrowLeft size={15} /> Back to Instances
          </button>
          <h2>{selectedInstance.name}</h2>
          <div className="instance-pills">
            <span>{selectedInstance.minecraft_version}</span>
            <span>{niceLoader(selectedInstance.loader)}</span>
            <span>{content.length} files</span>
          </div>
        </div>

        <div className="instance-hero__actions">
          <button className="btn btn--primary" onClick={() => launchSelected()} disabled={busy === 'launch'}>
            {busy === 'launch' ? <Loader2 className="spin" size={18} /> : <Play size={18} fill="currentColor" />} Play
          </button>
          <button className="btn btn--ghost btn--icon" onClick={() => refreshLogs()} title="Open logs" aria-label="Open logs">
            <PackageOpen size={17} />
          </button>
          <button className="btn btn--ghost btn--icon" onClick={stopSelected} title="Stop Minecraft" aria-label="Stop Minecraft">
            <X size={17} />
          </button>
          <div style={{ position: 'relative' }}>
            <button
              className="btn btn--ghost btn--icon"
              onClick={() => setInstanceMenuOpen((v) => !v)}
              aria-label="Instance settings"
            >
              <Settings size={17} />
            </button>
            <DotMenu open={instanceMenuOpen} onClose={() => setInstanceMenuOpen(false)}>
              <button onClick={() => setEditingInstance(selectedInstance)}>
                <Edit3 size={15} /> Edit instance
              </button>
              <button onClick={() => openSelectedFolder(selectedInstance.id)}>
                <FolderOpen size={15} /> Open folder
              </button>
              <button onClick={() => instanceIconInput.current?.click()}>
                <Upload size={15} /> Set icon
              </button>
              <input
                ref={instanceIconInput}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => setSelectedInstanceIcon(e.target.files)}
              />
              <button onClick={duplicateSelected}>
                <Copy size={15} /> Duplicate
              </button>
              <button onClick={exportSelected}>
                <ExternalLink size={15} /> Export
              </button>
              <button className="danger" onClick={() => requestDeleteInstance(selectedInstance)}>
                <Trash2 size={15} /> Delete instance
              </button>
            </DotMenu>
          </div>
        </div>
      </div>

      <div className="instance-stats">
        <div>
          <b>Playtime</b>
          <span>{formatPlaytime(selectedInstance.playtime_seconds ?? 0)}</span>
        </div>
        <div>
          <b>Memory</b>
          <span>{activeRamMb} MB</span>
        </div>
        <div>
          <b>Content</b>
          <span>{content.length} files</span>
        </div>
      </div>

      <div className="content-layout">
        <aside className="content-sidebar">
          <h3>Content</h3>
          {PROJECT_TYPES.map((item) => (
            <button
              key={item.kind}
              className={`content-tab ${contentTab === item.kind ? 'active' : ''}`}
              onClick={() => setContentTab(item.kind)}
            >
              <span>{item.label}</span>
              <b>{content.filter((f) => f.kind === item.kind).length}</b>
            </button>
          ))}
          <button className="content-tab muted" onClick={() => openSelectedFolder(selectedInstance.id)}>
            <span>Open Folder</span>
          </button>
          <button className="content-tab muted" onClick={() => refreshLogs(selectedInstance.id)}>
            <span>Open Logs</span>
          </button>
          <div style={{ position: 'relative', marginTop: 4 }}>
            <button
              className="btn btn--ghost"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={() => setContentMenuOpen((v) => !v)}
            >
              <Download size={15} /> Download Content <ChevronDown size={14} />
            </button>
            <DotMenu open={contentMenuOpen} onClose={() => setContentMenuOpen(false)} align="left">
              <button onClick={() => openContentDownloader('mods')}>
                <Download size={15} /> Mods
              </button>
              <button onClick={() => openContentDownloader('resourcepacks')}>
                <Download size={15} /> Texture Packs
              </button>
              <button onClick={() => openContentDownloader('shaderpacks')}>
                <Download size={15} /> Shaders
              </button>
            </DotMenu>
          </div>
        </aside>

        <main className="mod-panel">
          <div className="mod-toolbar">
            <label className="search">
              <Search size={15} />
              <input
                placeholder={`Search ${folderLabel(contentTab)}...`}
                value={contentQuery}
                onChange={(e) => setContentQuery(e.target.value)}
                aria-label={`Search ${folderLabel(contentTab)}`}
              />
            </label>
            <button className="btn btn--ghost" onClick={() => fileInput.current?.click()}>
              <Upload size={15} /> Import
            </button>
            <input ref={fileInput} type="file" multiple hidden onChange={(e) => e.target.files && importFiles(e.target.files)} />
          </div>

          <div className="mod-list">
            {selectedFiles.length ? (
              selectedFiles.map((file) => (
                <ModRow
                  key={`${file.kind}-${file.name}`}
                  file={file}
                  menuOpen={openFileMenu === `${file.kind}-${file.name}`}
                  onMenu={() =>
                    setOpenFileMenu(
                      openFileMenu === `${file.kind}-${file.name}` ? null : `${file.kind}-${file.name}`
                    )
                  }
                  onToggle={() => toggleFile(file)}
                  onDelete={() => deleteFile(file)}
                  onPause={() => pauseFile(file)}
                  onOpen={() => openSelectedFolder(selectedInstance.id, file.kind as InstanceFileKind)}
                />
              ))
            ) : (
              <EmptyState
                icon={PackageOpen}
                title={`No ${folderLabel(contentTab).toLowerCase()} yet`}
                description="Import files, drag them here, or use the download buttons to add content."
              />
            )}
          </div>
        </main>
      </div>
    </section>
  );
}
