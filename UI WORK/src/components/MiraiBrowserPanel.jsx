import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ExternalLink,
  Globe,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import { resolveBackendBase } from '../services/miraiApiBase';

import { BROWSER_CONNECTORS } from './ConnectorsPanel';

function normalizeUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return 'https://example.com';
  if (/^https?:\/\//i.test(s)) return s;
  if (s.includes('.') && !s.includes(' ')) return `https://${s}`;
  return `https://duckduckgo.com/?q=${encodeURIComponent(s)}`;
}

export default function MiraiBrowserPanel({
  open,
  onClose,
  apiBase,
  onAskMirai,
  initialUrl = '',
  initialMode = 'embed',
}) {
  const base = resolveBackendBase(apiBase);
  const [history, setHistory] = useState(['https://en.wikipedia.org/wiki/Main_Page']);
  const [index, setIndex] = useState(0);
  const [urlInput, setUrlInput] = useState('https://en.wikipedia.org/wiki/Main_Page');
  const [mode, setMode] = useState('embed'); // 'embed' | 'reader'
  const [readerData, setReaderData] = useState(null);
  const [readerBusy, setReaderBusy] = useState(false);
  const [frameKey, setFrameKey] = useState(0);

  const currentUrl = history[index] || 'https://example.com';

  const loadReader = useCallback(
    async (targetUrl) => {
      setReaderBusy(true);
      try {
        const res = await fetch(`${base}/api/browser/fetch`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: targetUrl }),
        });
        const data = await res.json().catch(() => null);
        setReaderData(
          data || { ok: false, error: 'Could not reach backend Reader endpoint.' }
        );
      } catch {
        setReaderData({
          ok: false,
          error: 'Backend offline — start MIRAI server or open the site in a new tab.',
        });
      } finally {
        setReaderBusy(false);
      }
    },
    [base]
  );

  const navigate = useCallback(
    (raw, nextMode) => {
      const target = normalizeUrl(raw);
      setUrlInput(target);
      setHistory((prev) => {
        const trimmed = prev.slice(0, index + 1);
        return [...trimmed, target];
      });
      setIndex((i) => i + 1);
      setFrameKey((k) => k + 1);
      if ((nextMode || mode) === 'reader') {
        void loadReader(target);
      }
    },
    [index, mode, loadReader]
  );

  useEffect(() => {
    if (!open || !initialUrl) return;
    setUrlInput(initialUrl);
    setMode(initialMode === 'reader' ? 'reader' : 'embed');
    setHistory([initialUrl]);
    setIndex(0);
    setFrameKey((k) => k + 1);
    if (initialMode === 'reader') void loadReader(initialUrl);
  }, [open, initialUrl, initialMode, loadReader]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const goBack = () => {
    if (index <= 0) return;
    const ni = index - 1;
    setIndex(ni);
    setUrlInput(history[ni]);
    if (mode === 'reader') void loadReader(history[ni]);
  };

  const goForward = () => {
    if (index >= history.length - 1) return;
    const ni = index + 1;
    setIndex(ni);
    setUrlInput(history[ni]);
    if (mode === 'reader') void loadReader(history[ni]);
  };

  const switchMode = (next) => {
    setMode(next);
    if (next === 'reader') void loadReader(currentUrl);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="cmd-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            className="mirai-browser-modal"
            role="dialog"
            aria-label="MIRAI Built-in Browser"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mirai-tool-head">
              <div className="mirai-tool-title">
                <Globe size={16} />
                <span>MIRAI Browser</span>
              </div>
              <div className="mirai-tool-actions">
                <button
                  type="button"
                  className={`presetup-chip ${mode === 'embed' ? 'active' : ''}`}
                  onClick={() => switchMode('embed')}
                >
                  Live Frame
                </button>
                <button
                  type="button"
                  className={`presetup-chip ${mode === 'reader' ? 'active' : ''}`}
                  onClick={() => switchMode('reader')}
                >
                  <BookOpen size={12} /> Reader
                </button>
                <button
                  type="button"
                  className="presetup-chip"
                  onClick={() => {
                    const snippet =
                      mode === 'reader' && readerData?.text
                        ? `\n\nExcerpt:\n${String(readerData.text).slice(0, 700)}`
                        : '';
                    onAskMirai?.(`Summarize this page (${currentUrl})${snippet}`);
                    onClose?.();
                  }}
                >
                  <Sparkles size={12} /> Ask MIRAI
                </button>
                <button
                  type="button"
                  className="icon-btn small"
                  onClick={onClose}
                  aria-label="Close built-in browser"
                >
                  <X size={14} />
                </button>
              </div>
            </div>

            <form
              className="mirai-browser-bar"
              onSubmit={(e) => {
                e.preventDefault();
                navigate(urlInput);
              }}
            >
              <button type="button" className="icon-btn small" onClick={goBack} disabled={index <= 0} aria-label="Back">
                <ArrowLeft size={14} />
              </button>
              <button type="button" className="icon-btn small" onClick={goForward} disabled={index >= history.length - 1} aria-label="Forward">
                <ArrowRight size={14} />
              </button>
              <button
                type="button"
                className="icon-btn small"
                onClick={() => (mode === 'reader' ? loadReader(currentUrl) : setFrameKey((k) => k + 1))}
                aria-label="Reload page"
              >
                <RefreshCw size={13} />
              </button>
              <input
                className="mr-input mirai-browser-url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="Enter URL or search query…"
                aria-label="Browser address bar"
              />
              <button type="submit" className="mr-mini-btn">Go</button>
              <a
                className="icon-btn small"
                href={currentUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open in new tab"
                title="Open in new tab (for sites that block embedded frames)"
              >
                <ExternalLink size={13} />
              </a>
            </form>

            <div className="mirai-browser-bookmarks">
              {BROWSER_CONNECTORS.map((bc) => (
                <button
                  key={bc.id}
                  type="button"
                  className="presetup-chip"
                  onClick={() => {
                    if (bc.mode === 'New Tab') {
                      window.open(bc.home, '_blank', 'noopener,noreferrer');
                      return;
                    }
                    const nextM = bc.mode === 'Live Frame' ? 'embed' : 'reader';
                    setMode(nextM);
                    navigate(bc.home, nextM);
                  }}
                >
                  {bc.name}
                </button>
              ))}
              <span className="install-hint mirai-browser-note">
                10 everyday browser connectors · auth sites open in a new tab.
              </span>
            </div>

            <div className="mirai-browser-viewport">
              {mode === 'embed' ? (
                <iframe
                  key={`${currentUrl}-${frameKey}`}
                  src={currentUrl}
                  title="MIRAI built-in browser preview"
                  sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                  referrerPolicy="no-referrer"
                  className="mirai-browser-frame"
                />
              ) : (
                <div className="mirai-browser-reader">
                  {readerBusy ? (
                    <p className="install-hint">Fetching page text safely…</p>
                  ) : readerData?.ok ? (
                    <>
                      <h3>{readerData.title || currentUrl}</h3>
                      <pre className="mirai-reader-pre">{String(readerData.text || '').slice(0, 6000)}</pre>
                    </>
                  ) : (
                    <div className="mirai-reader-empty">
                      <p>{readerData?.error || 'Enable Browser Automation in Settings → Permissions to use Reader mode.'}</p>
                      <a href={currentUrl} target="_blank" rel="noopener noreferrer" className="mr-mini-btn">
                        Open in New Tab <ExternalLink size={11} />
                      </a>
                    </div>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
