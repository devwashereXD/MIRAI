import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Search } from 'lucide-react';

// Unified sorted MIRAI Command Palette (Ctrl/Cmd+K) in Obsidian Glass.
export default function CommandPalette({ open, onClose, actions }) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const t = setTimeout(() => {
      setQuery('');
      setIndex(0);
      inputRef.current?.focus();
    }, 30);
    return () => clearTimeout(t);
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (actions || []).filter(
      (a) =>
        !q ||
        a.label.toLowerCase().includes(q) ||
        String(a.group || '').toLowerCase().includes(q) ||
        String(a.hint || '').toLowerCase().includes(q)
    );
    return list.slice(0, 14);
  }, [actions, query]);

  const choose = (action) => {
    if (!action) return;
    onClose();
    action.onSelect();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="command-palette-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          onClick={onClose}
          role="presentation"
        >
          <motion.div
            className="command-palette"
            initial={{ opacity: 0, scale: 0.985, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.985, y: -8 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Command palette"
          >
            <div className="command-palette-search">
              <Search size={15} />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setIndex(0);
                }}
                placeholder="Search commands, brains, tools, or settings..."
                aria-label="Command search"
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    onClose();
                  } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setIndex((i) => Math.min(i + 1, Math.max(0, filtered.length - 1)));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setIndex((i) => Math.max(i - 1, 0));
                  } else if (e.key === 'Enter') {
                    choose(filtered[index]);
                  }
                }}
              />
            </div>
            <div className="command-palette-list">
              {filtered.map((action, i) => {
                const showGroup =
                  action.group && (i === 0 || filtered[i - 1]?.group !== action.group);
                return (
                  <div key={action.id}>
                    {showGroup && <div className="command-palette-group">{action.group}</div>}
                    <button
                      type="button"
                      className={`command-palette-item ${i === index ? 'active' : ''}`}
                      onMouseEnter={() => setIndex(i)}
                      onClick={() => choose(action)}
                    >
                      <span>{action.label}</span>
                      {action.hint ? <span className="command-palette-hint">{action.hint}</span> : null}
                    </button>
                  </div>
                );
              })}
              {!filtered.length && <div className="command-palette-empty">No commands match.</div>}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
