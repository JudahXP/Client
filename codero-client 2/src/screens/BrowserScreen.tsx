import { KeyRound, Loader2, PackageOpen, Search } from 'lucide-react';
import { CurseCard, ResultCard } from '../components/cards';
import { CustomSelect, EmptyState, SearchSuggest, SegmentedTabs } from '../components/ui';
import type { Launcher } from '../hooks/useLauncher';
import { CONTENT_HINTS, LOADERS, PROJECT_TYPES } from '../lib/constants';
import { niceLoader } from '../lib/format';

export function BrowserScreen({ launcher }: { launcher: Launcher }) {
  const {
    source,
    setSource,
    query,
    setQuery,
    gameVersion,
    setGameVersion,
    projectType,
    setProjectType,
    loader,
    setLoader,
    versionOptions,
    contentType,
    busy,
    searchContent,
    pageOffset,
    setPageOffset,
    modrinthResults,
    curseResults,
    installing,
    setPendingProject,
  } = launcher;

  const goPage = (next: number) => {
    setPageOffset(next);
    setTimeout(() => searchContent(true, next), 0);
  };

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Content Browser</h2>
          <p>Install mods, texture packs, and shaders into any instance.</p>
        </div>
        <SegmentedTabs
          value={source}
          onChange={(v) => {
            setSource(v);
            setPageOffset(0);
          }}
          options={[
            { value: 'modrinth', label: 'Modrinth' },
            { value: 'curseforge', label: 'CurseForge' },
          ]}
        />
      </div>

      <div className="filters">
        <SearchSuggest
          value={query}
          onChange={setQuery}
          hints={CONTENT_HINTS}
          placeholder="Search content..."
          onEnter={() => searchContent()}
        />
        <CustomSelect
          value={gameVersion}
          onChange={setGameVersion}
          options={versionOptions.map((v) => ({ value: v, label: v }))}
        />
        <CustomSelect
          value={projectType}
          onChange={(v) => {
            setProjectType(v);
            setPageOffset(0);
          }}
          options={PROJECT_TYPES.map((p) => ({ value: p.value, label: p.label }))}
        />
        <CustomSelect
          disabled={projectType !== 'mod'}
          value={loader}
          onChange={setLoader}
          options={LOADERS.filter((l) => l !== 'vanilla').map((l) => ({ value: l, label: niceLoader(l) }))}
        />
        <button className="btn btn--primary" onClick={() => searchContent()} disabled={busy === 'search'}>
          {busy === 'search' ? <Loader2 className="spin" size={16} /> : <Search size={16} />} Search
        </button>
      </div>

      <div className="pager">
        <button className="btn btn--ghost btn--sm" disabled={pageOffset === 0} onClick={() => goPage(Math.max(0, pageOffset - 30))}>
          Previous
        </button>
        <span>Page {Math.floor(pageOffset / 30) + 1}</span>
        <button className="btn btn--ghost btn--sm" onClick={() => goPage(pageOffset + 30)}>
          Next
        </button>
      </div>

      <div className="results">
        {source === 'modrinth' ? (
          modrinthResults.length ? (
            modrinthResults.map((project) => (
              <ResultCard
                key={project.project_id}
                project={project}
                state={installing[project.project_id]}
                onInstall={() => setPendingProject(project)}
              />
            ))
          ) : (
            <EmptyState
              icon={PackageOpen}
              title="Browse content"
              description={`Start with a search, or look for a specific ${contentType.label.toLowerCase()} to install into your instance.`}
              action={
                <button className="btn btn--primary" onClick={() => searchContent()}>
                  <Search size={15} /> Start Search
                </button>
              }
            />
          )
        ) : curseResults.length ? (
          curseResults.map((project) => <CurseCard key={project.id} project={project} />)
        ) : (
          <EmptyState
            icon={KeyRound}
            title="CurseForge is not connected"
            description="CurseForge browsing needs a CurseForge API key. Set the CURSEFORGE_API_KEY environment variable before launching Codero Client, then restart the app. Modrinth is fully available in the meantime."
          />
        )}
      </div>
    </section>
  );
}
