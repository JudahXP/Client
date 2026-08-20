import { Loader2, PackageOpen, RefreshCw } from 'lucide-react';
import { CustomSelect, EmptyState } from '../components/ui';
import type { Launcher } from '../hooks/useLauncher';

function logClass(line: string): 'error' | 'warn' | 'info' | '' {
  const lower = line.toLowerCase();
  if (lower.includes('error') || lower.includes('exception') || lower.includes('crash') || lower.includes('failed')) {
    return 'error';
  }
  if (lower.includes('warn')) return 'warn';
  if (lower.includes('info')) return 'info';
  return '';
}

function filteredLogs(lines: string[], filter: 'all' | 'error' | 'warn' | 'info'): string[] {
  if (filter === 'all') return lines;
  return lines.filter((line) => logClass(line) === filter);
}

export function LogsScreen({ launcher }: { launcher: Launcher }) {
  const {
    logFilter,
    setLogFilter,
    logLines,
    logFiles,
    selectedLogFile,
    setSelectedLogFile,
    refreshLogs,
    busy,
  } = launcher;

  const visible = filteredLogs(logLines, logFilter);

  return (
    <section className="panel logs-page">
      <div className="panel-head">
        <div>
          <h2>Launch Logs</h2>
          <p>Live Minecraft output from the selected instance. Updates automatically while this page is open.</p>
        </div>
        <div className="topbar__actions">
          <CustomSelect
            value={selectedLogFile}
            onChange={setSelectedLogFile}
            options={[
              { value: 'latest', label: 'Latest Log' },
              ...logFiles.map((file) => ({ value: file.name, label: file.name })),
            ]}
          />
          <CustomSelect
            value={logFilter}
            onChange={(v) => setLogFilter(v as 'all' | 'error' | 'warn' | 'info')}
            options={[
              { value: 'all', label: 'All' },
              { value: 'error', label: 'Errors' },
              { value: 'warn', label: 'Warnings' },
              { value: 'info', label: 'Info' },
            ]}
          />
          <button className="btn btn--ghost" onClick={() => refreshLogs()}>
            {busy === 'logs' ? <Loader2 className="spin" size={16} /> : <RefreshCw size={16} />} Refresh
          </button>
        </div>
      </div>

      {visible.length ? (
        <div className="log-view">
          {visible.map((line, i) => (
            <pre key={`${i}-${line.slice(0, 20)}`} className={logClass(line)}>
              {line}
            </pre>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={PackageOpen}
          title="No logs loaded"
          description="Launch the game or click Refresh after selecting an instance."
        />
      )}
    </section>
  );
}
