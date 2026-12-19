import { useCallback, useEffect, useState } from 'react';
import { Download, FileArchive, FileText, RefreshCw } from 'lucide-react';
import { resolveBackendBase } from '../services/miraiApiBase';

export default function ObsidianDownloader({ apiBase }) {
  const base = resolveBackendBase(apiBase);
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');

  const loadNotes = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const res = await fetch(`${base}/api/obsidian/notes`);
      const data = await res.json().catch(() => null);
      if (data?.ok) {
        setNotes(data.notes || []);
      } else {
        setErr(data?.error || 'Could not load Obsidian notes.');
      }
    } catch {
      setErr('Backend offline — start MIRAI backend to download Obsidian notes.');
    } finally {
      setLoading(false);
    }
  }, [base]);

  useEffect(() => {
    void loadNotes();
  }, [loadNotes]);

  return (
    <section className="settings-section-card" aria-label="Obsidian MD downloader">
      <div className="mr-row">
        <div>
          <div className="sidebar-section-label">
            <FileText size={12} /> Obsidian Vault Downloader ({notes.length})
          </div>
          <p className="install-hint">
            Download individual <code>.md</code> logs or the full vault <code>.zip</code> (<code>personal/</code> excluded, secrets redacted).
          </p>
        </div>
        <div className="mirai-tool-actions">
          <button
            type="button"
            className="icon-btn small"
            onClick={() => void loadNotes()}
            aria-label="Refresh Obsidian notes"
            title="Refresh"
          >
            <RefreshCw size={13} />
          </button>
          <a
            className="presetup-chip active"
            href={`${base}/api/obsidian/export.zip`}
            download="mirai-obsidian-vault.zip"
          >
            <FileArchive size={12} /> Download Vault (.zip)
          </a>
        </div>
      </div>

      {err && <p className="install-hint">{err}</p>}
      {loading && !notes.length && <p className="install-hint">Loading notes…</p>}

      <div className="system-pulse-apps hub-scroll-list">
        {notes.map((n) => (
          <div key={n.path} className="system-pulse-app mr-row">
            <span>
              <strong>{n.path}</strong> · {Math.max(1, Math.round((n.size_bytes || 0) / 1024))} KB
            </span>
            <a
              className="mr-mini-btn"
              href={`${base}/api/obsidian/download?note=${encodeURIComponent(n.path)}`}
              download={n.name}
            >
              <Download size={11} /> .md
            </a>
          </div>
        ))}
        {!loading && !err && !notes.length && (
          <p className="install-hint">No notes logged yet — say &quot;memorize it: ...&quot; in chat to create entries.</p>
        )}
      </div>
    </section>
  );
}
