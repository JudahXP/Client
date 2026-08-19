import { Download, Loader2, Upload } from 'lucide-react';
import { SkinCard } from '../components/cards';
import { AddSkinArt, PlayerRender } from '../components/Player';
import { CustomSelect, EmptyState, SearchSuggest } from '../components/ui';
import type { Launcher } from '../hooks/useLauncher';
import { SKIN_CATALOG } from '../lib/constants';

export function SkinsScreen({ launcher }: { launcher: Launcher }) {
  const {
    skinModel,
    setSkinModel,
    skinDisplayName,
    setSkinDisplayName,
    usernameSkinQuery,
    setUsernameSkinQuery,
    skinCatalogQuery,
    setSkinCatalogQuery,
    skinCatalog,
    skins,
    account,
    busy,
    importSkin,
    importSkinFromUsername,
    importSkinByUsername,
    wearSkin,
    deleteSkin,
    skinInput,
  } = launcher;

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Skin Library</h2>
          <p>Import skins by username, UUID, or URL — or upload a PNG — then preview and wear them.</p>
        </div>
        <div className="topbar__actions">
          <CustomSelect
            value={skinModel}
            onChange={(v) => setSkinModel(v as 'classic' | 'slim')}
            options={[
              { value: 'classic', label: 'Classic Arms' },
              { value: 'slim', label: 'Slim Arms' },
            ]}
          />
          <button className="btn btn--ghost" onClick={() => skinInput.current?.click()}>
            <Upload size={15} /> Upload Skin
          </button>
          <input ref={skinInput} type="file" accept="image/png" hidden onChange={(e) => importSkin(e.target.files)} />
        </div>
      </div>

      <div className="skin-import-panel">
        <div className="skin-import-form">
          <label>Skin name</label>
          <input
            className="field"
            value={skinDisplayName}
            onChange={(e) => setSkinDisplayName(e.target.value)}
            placeholder="Name this skin..."
          />
          <label>Add from username, UUID, or URL</label>
          <div className="inline-action">
            <SearchSuggest
              value={usernameSkinQuery}
              onChange={setUsernameSkinQuery}
              hints={SKIN_CATALOG}
              placeholder="Username, UUID, or skin URL..."
              onEnter={importSkinFromUsername}
            />
            <button
              className="btn btn--primary"
              onClick={importSkinFromUsername}
              disabled={busy === 'skin-username'}
            >
              {busy === 'skin-username' ? <Loader2 className="spin" size={15} /> : <Download size={15} />} Preview
            </button>
          </div>
          <p className="muted-small">PNG uploads are checked for a valid 64x64 or 64x32 Minecraft layout before saving.</p>
        </div>
        <div className="skin-hero">
          {usernameSkinQuery.trim() ? <PlayerRender username={usernameSkinQuery} /> : <AddSkinArt />}
        </div>
      </div>

      <div className="subhead-row">
        <h3>Skin Catalog</h3>
        <SearchSuggest
          value={skinCatalogQuery}
          onChange={setSkinCatalogQuery}
          hints={SKIN_CATALOG}
          placeholder="Search catalog..."
          onEnter={() => {}}
        />
      </div>
      <div className="skin-catalog-grid">
        {skinCatalog.map((name) => (
          <article key={name} className="skin-catalog-card">
            <div className="skin-catalog-card__preview">
              <PlayerRender username={name} />
            </div>
            <b>{name}</b>
            <button
              className="btn btn--ghost btn--sm"
              onClick={() => importSkinByUsername(name)}
              disabled={busy === `skin-${name}`}
            >
              {busy === `skin-${name}` ? <Loader2 className="spin" size={14} /> : <Download size={14} />} Take Skin
            </button>
          </article>
        ))}
      </div>

      <div className="subhead-row">
        <h3>Saved Skins</h3>
      </div>
      {skins.length ? (
        <div className="skin-grid">
          {skins.map((skin) => (
            <SkinCard
              key={skin.id}
              skin={skin}
              canWear={Boolean(account?.logged_in)}
              onWear={() => wearSkin(skin.id)}
              onDelete={() => deleteSkin(skin.id)}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Upload}
          title="Add New Skin"
          description="Upload a valid Minecraft skin or take one from the catalog."
        />
      )}
    </section>
  );
}
