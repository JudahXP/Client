import { Loader2, RefreshCw, Search, Server } from 'lucide-react';
import { ServerCard } from '../components/cards';
import { CustomSelect, EmptyState, SearchSuggest } from '../components/ui';
import type { Launcher } from '../hooks/useLauncher';
import { SERVER_HINTS, SERVER_TAGS } from '../lib/constants';

export function ServersScreen({ launcher }: { launcher: Launcher }) {
  const {
    serverQuery,
    setServerQuery,
    serverTag,
    setServerTag,
    serverOffset,
    setServerOffset,
    servers,
    busy,
    searchServers,
    launchServer,
    copyText,
  } = launcher;

  const goPage = (next: number) => {
    setServerOffset(next);
    setTimeout(() => searchServers(true, next), 0);
  };

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Server Browser</h2>
          <p>Browse Minecraft servers with live status, tags, regions, and quick join.</p>
        </div>
        <button className="btn btn--ghost" onClick={() => searchServers()}>
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      <div className="filters server-filters">
        <SearchSuggest
          value={serverQuery}
          onChange={setServerQuery}
          hints={SERVER_HINTS}
          placeholder="Search servers..."
          onEnter={() => searchServers()}
        />
        <CustomSelect
          value={serverTag}
          onChange={(v) => {
            setServerTag(v);
            setServerOffset(0);
            setTimeout(() => searchServers(true, 0), 0);
          }}
          options={SERVER_TAGS.map((tag) => ({ value: tag, label: tag === 'all' ? 'All tags' : tag }))}
        />
        <button className="btn btn--primary" onClick={() => searchServers()} disabled={busy === 'servers'}>
          {busy === 'servers' ? <Loader2 className="spin" size={16} /> : <Search size={16} />} Search
        </button>
      </div>

      <div className="pager">
        <button className="btn btn--ghost btn--sm" disabled={serverOffset === 0} onClick={() => goPage(Math.max(0, serverOffset - 20))}>
          Previous
        </button>
        <span>Page {Math.floor(serverOffset / 20) + 1}</span>
        <button className="btn btn--ghost btn--sm" onClick={() => goPage(serverOffset + 20)}>
          Next
        </button>
      </div>

      {servers.length ? (
        <div className="server-grid">
          {servers.map((server) => (
            <ServerCard
              key={server.id}
              server={server}
              busy={busy === `server-${server.id}`}
              onPlay={() => launchServer(server)}
              onCopy={(value, label) => copyText(value, label)}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Server}
          title="No servers loaded"
          description="Search or refresh to load the server browser."
          action={
            <button className="btn btn--primary" onClick={() => searchServers()}>
              <Search size={15} /> Load Servers
            </button>
          }
        />
      )}
    </section>
  );
}
