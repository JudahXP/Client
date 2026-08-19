import { Download, Loader2, Trash2, Upload } from 'lucide-react';
import { EmptyState, SegmentedTabs } from '../components/ui';
import type { Launcher } from '../hooks/useLauncher';
import { VANILLA_CAPES } from '../lib/constants';

export function CapesScreen({ launcher }: { launcher: Launcher }) {
  const {
    capeTab,
    setCapeTab,
    visibleCapes,
    importCape,
    toggleCapeFavorite,
    deleteCape,
    installCapeSupport,
    busy,
    capeInput,
  } = launcher;

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Cape Library</h2>
          <p>Upload and favorite capes, browse vanilla styles, and install cape support for your instance.</p>
        </div>
        <div className="topbar__actions">
          <button className="btn btn--ghost" onClick={installCapeSupport} disabled={busy === 'cape-support'}>
            {busy === 'cape-support' ? <Loader2 className="spin" size={15} /> : <Download size={15} />} Install Cape Support
          </button>
          <button className="btn btn--ghost" onClick={() => capeInput.current?.click()}>
            <Upload size={15} /> Upload Cape
          </button>
          <input ref={capeInput} type="file" accept="image/png" hidden onChange={(e) => importCape(e.target.files)} />
        </div>
      </div>

      <div className="cape-tabs">
        <SegmentedTabs
          value={capeTab}
          onChange={setCapeTab}
          options={[
            { value: 'all', label: 'All' },
            { value: 'my', label: 'My Capes' },
            { value: 'favorites', label: 'Favorites' },
            { value: 'vanilla', label: 'Vanilla' },
          ]}
        />
      </div>

      {(capeTab === 'all' || capeTab === 'vanilla') && (
        <>
          <div className="subhead-row">
            <h3>Vanilla Styles</h3>
          </div>
          <div className="vanilla-cape-grid">
            {VANILLA_CAPES.map((cape) => (
              <article key={cape.name} className="vanilla-cape-card">
                <div
                  className="cape-texture"
                  style={{ background: `linear-gradient(135deg, ${cape.colors[0]}, ${cape.colors[1]})` }}
                />
                <b>{cape.name}</b>
                <span>Vanilla style</span>
              </article>
            ))}
          </div>
        </>
      )}

      {(capeTab === 'all' || capeTab === 'my' || capeTab === 'favorites') && (
        <>
          <div className="subhead-row">
            <h3>{capeTab === 'favorites' ? 'Favorite Capes' : 'Custom Capes'}</h3>
          </div>
          {visibleCapes.length ? (
            <div className="cape-grid">
              {visibleCapes.map((cape) => (
                <article className="cape-card" key={cape.id}>
                  <img src={cape.data_url} alt="" />
                  <b>{cape.name}</b>
                  <div className="row">
                    <button className="btn btn--ghost btn--sm" onClick={() => toggleCapeFavorite(cape.id)}>
                      {cape.favorite ? 'Favorited' : 'Favorite'}
                    </button>
                    <button className="btn btn--danger btn--sm" onClick={() => deleteCape(cape.id)} aria-label={`Delete ${cape.name}`}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={Upload}
              title="No custom capes yet"
              description="Upload a valid 2:1 PNG cape texture such as 64x32, 128x64, or 256x128."
            />
          )}
        </>
      )}
    </section>
  );
}
