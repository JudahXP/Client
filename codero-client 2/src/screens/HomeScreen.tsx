import {
  ChevronDown,
  Download,
  FolderOpen,
  Loader2,
  Play,
  Server,
  Shield,
  User,
  Wrench,
} from 'lucide-react';
import { FlatPlayer, SkinViewer3D } from '../components/Player';
import type { Launcher } from '../hooks/useLauncher';
import { niceLoader } from '../lib/format';

export function HomeScreen({ launcher }: { launcher: Launcher }) {
  const {
    accountName,
    displayName,
    playerSkinUrl,
    selectedInstance,
    instances,
    selectedInstanceId,
    setSelectedInstanceId,
    playMenuOpen,
    setPlayMenuOpen,
    busy,
    launchSelected,
    prepareRuntime,
    openSelectedFolder,
    openContentDownloader,
    setPage,
  } = launcher;

  const isDefault = playerSkinUrl.includes('default-steve-full');

  return (
    <div className="home">
      <section className="stage">
        <button
          className={`stage__label ${accountName ? '' : 'signed-out'}`}
          onClick={() => setPage('account')}
          title="Open profile"
        >
          <span className="dot" />
          {displayName}
        </button>

        <div className="stage__model">
          <div className="stage__glow" />
          {isDefault ? (
            <FlatPlayer className="stage__render" />
          ) : (
            <SkinViewer3D skinUrl={playerSkinUrl} model="classic" size="large" />
          )}
        </div>

        <div className="launchbar">
          <button className="launch" onClick={() => launchSelected()} disabled={busy === 'launch'}>
            <span className="launch__orb">
              {busy === 'launch' ? <Loader2 className="spin" size={26} /> : <Play size={28} fill="currentColor" />}
            </span>
            <span>
              <strong>{busy === 'launch' ? 'Starting' : 'Play'}</strong>
              <small>
                {selectedInstance
                  ? `${selectedInstance.name} · ${niceLoader(selectedInstance.loader)} ${selectedInstance.minecraft_version}`
                  : 'Create an instance first'}
              </small>
            </span>
          </button>
          <button
            className="launch__drop"
            type="button"
            aria-label="Choose instance"
            onClick={() => setPlayMenuOpen((v) => !v)}
          >
            <ChevronDown size={18} />
          </button>
          {playMenuOpen && (
            <div className="launch__menu">
              {instances.length ? (
                instances.map((instance) => (
                  <button
                    key={instance.id}
                    className={instance.id === selectedInstanceId ? 'active' : ''}
                    onClick={() => {
                      setSelectedInstanceId(instance.id);
                      setPlayMenuOpen(false);
                    }}
                  >
                    <b>{instance.name}</b>
                    <span>
                      {niceLoader(instance.loader)} {instance.minecraft_version}
                    </span>
                  </button>
                ))
              ) : (
                <button onClick={() => setPage('instances')}>
                  <b>No instances yet</b>
                  <span>Create one to start playing.</span>
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      <aside className="info-stack">
        <InfoCard title={selectedInstance?.name ?? 'No instance'} subtitle={selectedInstance ? `${niceLoader(selectedInstance.loader)} ${selectedInstance.minecraft_version}` : 'Create an instance to start.'}>
          <div className="row">
            <button className="btn btn--ghost btn--sm" onClick={() => setPage('instance')}>
              Manage
            </button>
            <button className="btn btn--ghost btn--sm" onClick={() => openSelectedFolder()}>
              <FolderOpen size={14} /> Folder
            </button>
          </div>
        </InfoCard>

        <InfoCard title="Start Check" subtitle="Downloads version metadata and prepares the selected instance for launch.">
          <button className="btn btn--primary btn--sm" onClick={() => prepareRuntime()} disabled={busy === 'runtime'}>
            {busy === 'runtime' ? <Loader2 className="spin" size={15} /> : <Wrench size={15} />} Start Check
          </button>
        </InfoCard>

        <InfoCard title={accountName ?? 'Microsoft Login Needed'} subtitle={accountName ? 'Ready to launch with your Minecraft profile.' : 'Sign in to use your Minecraft profile.'}>
          <button className="btn btn--ghost btn--sm" onClick={() => setPage('account')}>
            <Shield size={14} /> Open Profile
          </button>
        </InfoCard>

        <InfoCard title="Quick Add" subtitle="Jump straight into content downloads for the selected instance.">
          <div className="row">
            <button className="btn btn--ghost btn--sm" onClick={() => openContentDownloader('mods')}>
              <Download size={14} /> Mods
            </button>
            <button className="btn btn--ghost btn--sm" onClick={() => openContentDownloader('resourcepacks')}>
              Textures
            </button>
            <button className="btn btn--ghost btn--sm" onClick={() => openContentDownloader('shaderpacks')}>
              Shaders
            </button>
          </div>
        </InfoCard>

        <InfoCard title="Quick Join" subtitle="Find public servers, check live status, and launch straight in.">
          <button className="btn btn--primary btn--sm" onClick={() => setPage('servers')}>
            <Server size={14} /> Browse Servers
          </button>
        </InfoCard>

        <InfoCard title="Skin Library" subtitle="Import, preview, and wear Minecraft skins.">
          <button className="btn btn--ghost btn--sm" onClick={() => setPage('skins')}>
            <User size={14} /> Open Skins
          </button>
        </InfoCard>
      </aside>
    </div>
  );
}

function InfoCard({ title, subtitle, children }: { title: string; subtitle: string; children?: React.ReactNode }) {
  return (
    <div className="info-card">
      <h3>{title}</h3>
      <p>{subtitle}</p>
      {children}
    </div>
  );
}
