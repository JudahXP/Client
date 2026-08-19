import { Layers, Loader2, PackageOpen, Play, Pin } from 'lucide-react';
import { CustomSelect, EmptyState } from '../components/ui';
import type { Launcher } from '../hooks/useLauncher';
import { LOADERS } from '../lib/constants';
import { contentSummary, niceLoader, sortInstances } from '../lib/format';

export function InstancesScreen({ launcher }: { launcher: Launcher }) {
  const {
    newName,
    setNewName,
    newVersion,
    setNewVersion,
    newLoader,
    setNewLoader,
    versionOptions,
    busy,
    createInstance,
    instances,
    selectedInstanceId,
    setSelectedInstanceId,
    setPage,
    pinnedInstances,
    togglePinInstance,
    instanceIcons,
    content,
    launchSelected,
  } = launcher;

  const sorted = sortInstances(instances, pinnedInstances);

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Instances</h2>
          <p>Create clean profiles with isolated mods, packs, shaders, and settings.</p>
        </div>
      </div>

      <div className="create-grid">
        <input
          className="field"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Instance name"
          aria-label="Instance name"
        />
        <CustomSelect
          value={newVersion}
          onChange={setNewVersion}
          options={versionOptions.map((v) => ({ value: v, label: v }))}
        />
        <CustomSelect
          value={newLoader}
          onChange={setNewLoader}
          options={LOADERS.map((l) => ({ value: l, label: niceLoader(l) }))}
        />
        <button className="btn btn--primary" onClick={createInstance} disabled={busy === 'create'}>
          {busy === 'create' ? <Loader2 className="spin" size={16} /> : <PackageOpen size={16} />} Create
        </button>
      </div>

      {sorted.length ? (
        <div className="instance-list">
          {sorted.map((instance) => {
            const pinned = pinnedInstances.includes(instance.id);
            return (
              <article
                className={`instance ${selectedInstanceId === instance.id ? 'selected' : ''}`}
                key={instance.id}
                onClick={() => {
                  setSelectedInstanceId(instance.id);
                  setPage('instance');
                }}
              >
                <div className="instance__main">
                  <span className="instance__badge">
                    {instanceIcons[instance.id] ? <img src={instanceIcons[instance.id]} alt="" /> : <Layers size={22} />}
                  </span>
                  <div className="instance__info">
                    <h3>{instance.name}</h3>
                    <p>
                      {niceLoader(instance.loader)} {instance.minecraft_version}
                    </p>
                    <small>{contentSummary(selectedInstanceId === instance.id ? content : [])}</small>
                  </div>
                </div>
                <div className="instance__actions">
                  <button
                    className={`btn btn--ghost btn--sm ${pinned ? 'is-pinned' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      togglePinInstance(instance.id);
                    }}
                  >
                    <Pin size={13} fill={pinned ? 'currentColor' : 'none'} /> {pinned ? 'Pinned' : 'Pin'}
                  </button>
                  <button
                    className="btn btn--primary btn--sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedInstanceId(instance.id);
                      launchSelected(instance.id);
                    }}
                  >
                    <Play size={14} fill="currentColor" /> Play
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon={PackageOpen}
          title="No instances yet"
          description="Create your first instance above to start playing Minecraft with isolated mods, texture packs, and shaders."
        />
      )}
    </section>
  );
}
