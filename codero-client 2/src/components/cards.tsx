import { convertFileSrc } from '@tauri-apps/api/core';
import {
  Box,
  Check,
  CirclePause,
  Download,
  ExternalLink,
  FolderOpen,
  Loader2,
  MoreHorizontal,
  Play,
  Server,
  Signal,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { SkinCanvas } from './Player';
import { LOADERS } from '../lib/constants';
import { folderLabel, formatDownloads, formatSize, niceLoader } from '../lib/format';
import type {
  CurseProject,
  Instance,
  InstanceFile,
  ModrinthProject,
  ServerEntry,
  SkinEntry,
} from '../types';
import { CustomSelect, Modal, Switch } from './ui';

/* -------------------------------------------------------------------------- */
/* Content browser results                                                    */
/* -------------------------------------------------------------------------- */
export function ResultCard({
  project,
  state,
  onInstall,
}: {
  project: ModrinthProject;
  state?: 'installing' | 'installed';
  onInstall: () => void;
}) {
  return (
    <article className="result">
      <div className="result__icon">
        {project.icon_url ? <img src={project.icon_url} alt="" loading="lazy" /> : <Box size={24} />}
      </div>
      <div className="result__main">
        <h3>{project.title}</h3>
        <p>{project.description}</p>
        <div className="result__chips">
          <span className="chip">{formatDownloads(project.downloads)} downloads</span>
          <span className="badge">{project.project_type}</span>
          {project.author && <span className="badge">{project.author}</span>}
        </div>
      </div>
      <button
        className={`btn btn--primary ${state === 'installed' ? 'is-done' : ''}`}
        disabled={state === 'installing'}
        onClick={onInstall}
      >
        {state === 'installing' ? <Loader2 className="spin" size={16} /> : <Download size={16} />}
        {state === 'installing' ? 'Installing' : state === 'installed' ? 'Install again' : 'Install'}
      </button>
    </article>
  );
}

export function CurseCard({ project }: { project: CurseProject }) {
  const link =
    project.website_url ?? (project.slug ? `https://www.curseforge.com/minecraft/${project.slug}` : null);
  return (
    <article className="result">
      <div className="result__icon">
        {project.logo_url ? <img src={project.logo_url} alt="" loading="lazy" /> : <Box size={24} />}
      </div>
      <div className="result__main">
        <h3>{project.name}</h3>
        <p>{project.summary ?? 'No summary available.'}</p>
        <div className="result__chips">
          <span className="chip">{formatDownloads(project.download_count)} downloads</span>
          <span className="badge">CurseForge</span>
        </div>
      </div>
      {link ? (
        <a className="btn btn--ghost" href={link} target="_blank" rel="noreferrer">
          <ExternalLink size={15} /> View
        </a>
      ) : (
        <span className="badge">CurseForge</span>
      )}
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/* Server card                                                                */
/* -------------------------------------------------------------------------- */
export function ServerCard({
  server,
  busy,
  onPlay,
  onCopy,
}: {
  server: ServerEntry;
  busy: boolean;
  onPlay: () => void;
  onCopy: (value: string, label: string) => void;
}) {
  const players =
    server.players_online != null
      ? `${server.players_online}${server.players_max != null ? `/${server.players_max}` : ''}`
      : 'Hidden';
  const visibleTags = server.tags.slice(0, 5);
  return (
    <article className={`server ${server.online ? 'online' : 'offline'}`}>
      <div className="server__top">
        <div className="server__icon">
          {server.icon_url ? <img src={server.icon_url} alt="" loading="lazy" /> : <Server size={22} />}
        </div>
        <div className="server__title">
          <h3>{server.name}</h3>
          <p>{server.address}</p>
        </div>
        <span className={`server__status ${server.online ? 'online' : 'offline'}`}>
          <Signal size={13} /> {server.online ? 'Online' : 'Offline'}
        </span>
      </div>
      <p className="server__desc">{server.description}</p>
      <div className="server__meta">
        <span>{players} players</span>
        <span>{server.region}</span>
        {server.version && <span>{server.version}</span>}
      </div>
      {visibleTags.length > 0 && (
        <div className="server__tags">
          {visibleTags.map((tag) => (
            <span key={tag}>{tag}</span>
          ))}
        </div>
      )}
      <div className="server__actions">
        <button className="btn btn--primary" disabled={busy || !server.online} onClick={onPlay}>
          {busy ? <Loader2 className="spin" size={16} /> : <Play size={15} fill="currentColor" />} Play
        </button>
        <button className="btn btn--ghost" onClick={() => onCopy(server.address, `Copied ${server.name} IP`)}>
          Copy IP
        </button>
      </div>
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/* Instance content row                                                       */
/* -------------------------------------------------------------------------- */
export function ModRow({
  file,
  menuOpen,
  onMenu,
  onToggle,
  onDelete,
  onPause,
  onOpen,
}: {
  file: InstanceFile;
  menuOpen: boolean;
  onMenu: () => void;
  onToggle: () => void;
  onDelete: () => void;
  onPause: () => void;
  onOpen: () => void;
}) {
  return (
    <article className={`mod-row ${file.enabled ? '' : 'disabled'}`}>
      <div className="mod-row__icon">
        {file.icon_url ? <img src={file.icon_url} alt="" loading="lazy" /> : <Box size={22} />}
      </div>
      <div className="mod-row__meta">
        <h3>{file.name}</h3>
        <p>
          {formatSize(file.size_bytes)}
          {file.update_paused ? ' · updates paused' : ''}
        </p>
      </div>
      <Switch
        on={file.enabled}
        onChange={onToggle}
        label={file.enabled ? `Disable ${file.name}` : `Enable ${file.name}`}
      />
      <div style={{ position: 'relative' }}>
        <button className="btn btn--icon" onClick={onMenu} aria-label={`Options for ${file.name}`}>
          <MoreHorizontal size={17} />
        </button>
        {menuOpen && (
          <div className="menu mod-row__menu">
            <button onClick={onOpen}>
              <FolderOpen size={15} /> Open {folderLabel(file.kind)} folder
            </button>
            <button onClick={onPause}>
              <CirclePause size={15} /> {file.update_paused ? 'Resume update checks' : 'Pause update checks'}
            </button>
            <button className="danger" onClick={onDelete}>
              <Trash2 size={15} /> Delete
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/* Skin card                                                                  */
/* -------------------------------------------------------------------------- */
export function SkinCard({
  skin,
  canWear,
  onWear,
  onDelete,
}: {
  skin: SkinEntry;
  canWear: boolean;
  onWear: () => void;
  onDelete: () => void;
}) {
  return (
    <article className="skin-card">
      <SkinCanvas src={skin.data_url || convertFileSrc(skin.path)} model={skin.model as 'classic' | 'slim'} />
      <b>{skin.name}</b>
      <span className="meta">{skin.model === 'slim' ? 'Slim' : 'Classic'}</span>
      <div className="row">
        <button className="btn btn--primary btn--sm" disabled={!canWear} onClick={onWear}>
          Wear
        </button>
        <button className="btn btn--danger btn--sm" onClick={onDelete} aria-label={`Delete ${skin.name}`}>
          <Trash2 size={14} />
        </button>
      </div>
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/* Install modal                                                              */
/* -------------------------------------------------------------------------- */
export function InstallModal({
  project,
  instances,
  selectedId,
  installing,
  onCancel,
  onInstall,
}: {
  project: ModrinthProject;
  instances: Instance[];
  selectedId?: string;
  installing: boolean;
  onCancel: () => void;
  onInstall: (id: string) => void;
}) {
  const [target, setTarget] = useState(selectedId ?? instances[0]?.id ?? '');
  return (
    <Modal title={`Install ${project.title}`} onClose={onCancel}>
      <p>
        Choose which instance should receive this content. Required dependencies are installed
        automatically when the source marks them as required.
      </p>
      <div className="form-grid">
        <CustomSelect
          value={target}
          onChange={setTarget}
          options={instances.map((instance) => ({
            value: instance.id,
            label: `${instance.name} · ${niceLoader(instance.loader)} ${instance.minecraft_version}`,
          }))}
        />
      </div>
      <div className="row-end">
        <button className="btn btn--ghost" onClick={onCancel} disabled={installing}>
          Cancel
        </button>
        <button className="btn btn--primary" disabled={!target || installing} onClick={() => onInstall(target)}>
          {installing ? <Loader2 className="spin" size={16} /> : <Download size={16} />} Install
        </button>
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* Edit instance modal                                                        */
/* -------------------------------------------------------------------------- */
export function EditInstanceModal({
  instance,
  versions,
  busy,
  onCancel,
  onChange,
  onSave,
}: {
  instance: Instance;
  versions: string[];
  busy: boolean;
  onCancel: () => void;
  onChange: (instance: Instance) => void;
  onSave: (instance: Instance) => void;
}) {
  return (
    <Modal title="Edit Instance" subtitle="Change the visible instance name, Minecraft version, loader, or memory." onClose={onCancel}>
      <div className="form-grid">
        <input
          className="field"
          value={instance.name}
          onChange={(e) => onChange({ ...instance, name: e.target.value })}
          aria-label="Instance name"
        />
        <CustomSelect
          value={instance.minecraft_version}
          onChange={(minecraft_version) => onChange({ ...instance, minecraft_version })}
          options={versions.map((v) => ({ value: v, label: v }))}
        />
        <CustomSelect
          value={instance.loader}
          onChange={(loader) => onChange({ ...instance, loader })}
          options={LOADERS.map((l) => ({ value: l, label: niceLoader(l) }))}
        />
        <label className="ram-edit">
          <span>Memory</span>
          <input
            className="range"
            type="range"
            min={1024}
            max={12288}
            step={512}
            value={instance.ram_mb}
            onChange={(e) => onChange({ ...instance, ram_mb: Number(e.target.value) })}
          />
          <b>{instance.ram_mb} MB</b>
        </label>
      </div>
      <div className="row-end">
        <button className="btn btn--ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button className="btn btn--primary" onClick={() => onSave(instance)} disabled={busy}>
          {busy ? <Loader2 className="spin" size={16} /> : <Check size={16} />} Save
        </button>
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* Dropdown menu (generic anchored list)                                      */
/* -------------------------------------------------------------------------- */
export function DotMenu({
  open,
  onClose,
  children,
  align = 'right',
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  align?: 'left' | 'right';
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    function handleClick(event: MouseEvent) {
      if (!ref.current?.contains(event.target as Node)) onClose();
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      ref={ref}
      className="menu"
      style={{ right: align === 'right' ? 0 : undefined, left: align === 'left' ? 0 : undefined }}
    >
      {children}
    </div>
  );
}
