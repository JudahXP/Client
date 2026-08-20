import { Download, Loader2, LogIn, Trash2, Upload } from 'lucide-react';
import { SkinCard } from '../components/cards';
import { AddSkinArt, FlatPlayer, PlayerHead, PlayerRender, SkinViewer3D } from '../components/Player';
import { AccentPicker, CustomSelect, EmptyState, ThemeSelect } from '../components/ui';
import type { Launcher } from '../hooks/useLauncher';
import { BACKGROUND_EFFECTS } from '../lib/constants';
import { sortCapes, titleCaseHint } from '../lib/format';

export function AccountScreen({ launcher }: { launcher: Launcher }) {
  const {
    account,
    accountName,
    displayName,
    playerSkinUrl,
    loginSetupOpen,
    setLoginSetupOpen,
    msClientId,
    setMsClientId,
    startLogin,
    logout,
    saveLoginSetup,
    busy,
    accounts,
    switchAccount,
    removeAccount,
    theme,
    setTheme,
    accent,
    setAccent,
    backgroundEffect,
    setBackgroundEffect,
    skinModel,
    setSkinModel,
    usernameSkinQuery,
    setUsernameSkinQuery,
    skins,
    importSkin,
    importSkinFromUsername,
    wearSkin,
    deleteSkin,
    skinInput,
    capes,
    importCape,
    toggleCapeFavorite,
    deleteCape,
    installCapeSupport,
    capeInput,
  } = launcher;

  const isDefault = playerSkinUrl.includes('default-steve-full');

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Account</h2>
          <p>Manage Microsoft accounts, skins, capes, and launcher appearance.</p>
        </div>
      </div>

      <div className="account-grid">
        <div className="card account-main">
          <span className="chip">Microsoft</span>
          <h3>{accountName ?? 'Not signed in'}</h3>
          <p>
            {account?.note ??
              'Sign in with a Microsoft/Xbox-approved application ID to launch with your real Minecraft profile.'}
          </p>
          <div className="row" style={{ marginTop: 4 }}>
            <button className="btn btn--primary" onClick={startLogin} disabled={busy === 'login'}>
              {busy === 'login' ? <Loader2 className="spin" size={16} /> : <LogIn size={16} />} Microsoft Login
            </button>
            <button className="btn btn--ghost" onClick={() => setLoginSetupOpen((v) => !v)}>
              Login Setup
            </button>
            <button className="btn btn--ghost" onClick={logout}>
              Sign Out
            </button>
          </div>
          {loginSetupOpen && (
            <div className="login-setup">
              <b>Microsoft Application ID</b>
              <p>Required for Microsoft device-code login. Use your Azure public-client app ID.</p>
              <input
                className="field"
                value={msClientId}
                onChange={(e) => setMsClientId(e.target.value)}
                placeholder="Paste Application / Client ID"
              />
              <button className="btn btn--primary" onClick={saveLoginSetup}>
                Save Login Setup
              </button>
            </div>
          )}
        </div>

        <div className="card player-card">
          <h3 style={{ marginBottom: 8 }}>{displayName}</h3>
          <div className="mini-player">
            {isDefault ? (
              <FlatPlayer className="stage__render" />
            ) : (
              <SkinViewer3D skinUrl={playerSkinUrl} model="classic" size="large" />
            )}
          </div>
        </div>
      </div>

      <section className="profile-theme">
        <div className="box-head">
          <h3>Profile Theme</h3>
          <span className="badge">Launcher Colors</span>
        </div>
        <div className="profile-theme-grid">
          <div>
            <label>Theme</label>
            <ThemeSelect value={theme} onChange={setTheme} />
          </div>
          <div>
            <label>Accent</label>
            <AccentPicker value={accent} onChange={setAccent} />
          </div>
          <div>
            <label>Background</label>
            <CustomSelect
              value={backgroundEffect}
              onChange={setBackgroundEffect}
              options={BACKGROUND_EFFECTS.map((effect) => ({
                value: effect,
                label: titleCaseHint(effect),
              }))}
            />
          </div>
        </div>
      </section>

      <div className="account-sections">
        <section className="account-box">
          <div className="box-head">
            <h3>Accounts</h3>
            <button className="btn btn--ghost btn--sm" onClick={startLogin}>
              <LogIn size={14} /> Add Account
            </button>
          </div>
          {accounts.length ? (
            <div className="account-list">
              {accounts.map((a) => (
                <article
                  key={a.uuid}
                  className={`account-row ${a.active ? 'active' : ''}`}
                  onClick={() => switchAccount(a.uuid)}
                >
                  <div className="account-row__avatar">
                    <PlayerHead username={a.username} />
                  </div>
                  <div>
                    <b>{a.username}</b>
                    <span>{a.active ? 'Active account' : 'Click to switch'}</span>
                  </div>
                  <button
                    className="btn btn--danger btn--icon btn--sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeAccount(a.uuid);
                    }}
                    aria-label={`Remove ${a.username}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </article>
              ))}
            </div>
          ) : (
            <p>No saved accounts yet.</p>
          )}
        </section>

        <section className="account-box skin-box">
          <div className="box-head">
            <h3>Skin Library</h3>
            <div className="row">
              <CustomSelect
                value={skinModel}
                onChange={(v) => setSkinModel(v as 'classic' | 'slim')}
                options={[
                  { value: 'classic', label: 'Classic Arms' },
                  { value: 'slim', label: 'Slim Arms' },
                ]}
              />
              <button className="btn btn--ghost btn--sm" onClick={() => skinInput.current?.click()}>
                <Upload size={14} /> Add Skin
              </button>
              <input ref={skinInput} type="file" accept="image/png" hidden onChange={(e) => importSkin(e.target.files)} />
            </div>
          </div>
          <div className="skin-lookup">
            <label className="search">
              <input
                value={usernameSkinQuery}
                onChange={(e) => setUsernameSkinQuery(e.target.value)}
                placeholder="Username, UUID, or skin URL..."
              />
            </label>
            <button
              className="btn btn--ghost"
              onClick={importSkinFromUsername}
              disabled={busy === 'skin-username'}
            >
              {busy === 'skin-username' ? <Loader2 className="spin" size={14} /> : <Download size={14} />} Take Skin
            </button>
            <div className="lookup-preview">
              {usernameSkinQuery.trim() ? <PlayerRender username={usernameSkinQuery} /> : <AddSkinArt />}
            </div>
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
              description="Upload a 64x64 or 64x32 PNG skin or search a username to take one."
            />
          )}
        </section>

        <section className="account-box cape-box">
          <div className="box-head">
            <h3>Cape Library</h3>
            <div className="row">
              <button className="btn btn--ghost btn--sm" onClick={installCapeSupport} disabled={busy === 'cape-support'}>
                {busy === 'cape-support' ? <Loader2 className="spin" size={14} /> : <Download size={14} />} Install Capes Support
              </button>
              <button className="btn btn--ghost btn--sm" onClick={() => capeInput.current?.click()}>
                <Upload size={14} /> Add Cape
              </button>
              <input ref={capeInput} type="file" accept="image/png" hidden onChange={(e) => importCape(e.target.files)} />
            </div>
          </div>
          {capes.length ? (
            <div className="cape-grid">
              {sortCapes(capes).map((cape) => (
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
              title="Add New Cape"
              description="Upload PNG capes, favorite them, and keep them ready for your client cape system."
            />
          )}
        </section>
      </div>
    </section>
  );
}
