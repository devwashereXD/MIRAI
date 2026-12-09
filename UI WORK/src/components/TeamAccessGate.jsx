import { useEffect, useState } from 'react';
import TransformingHexOrb from './TransformingHexOrb';

export default function TeamAccessGate({ children }) {
  const [status, setStatus] = useState('checking');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function checkAccess() {
    setStatus('checking');
    setMessage('');
    try {
      const response = await fetch('/api/access', { credentials: 'same-origin', cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || data.configured === false) {
        setStatus('unavailable');
        setMessage('Team access is still being prepared. Try again shortly.');
        return;
      }
      setStatus(data.authenticated ? 'unlocked' : 'locked');
    } catch {
      setStatus('unavailable');
      setMessage('MIRAI could not connect. Check your internet and try again.');
    }
  }

  useEffect(() => {
    checkAccess();
  }, []);

  async function unlock(event) {
    event.preventDefault();
    if (!code.trim() || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/access', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = await response.json();
      if (!response.ok || !data.authenticated) {
        setMessage(data.body || 'That access key was not recognized.');
        return;
      }
      setCode('');
      setStatus('unlocked');
    } catch {
      setMessage('MIRAI could not connect. Check your internet and try again.');
    } finally {
      setBusy(false);
    }
  }

  if (status === 'unlocked') return children;

  return (
    <main className="mirai-team-gate">
      <section className="mirai-team-card" aria-labelledby="team-gate-title">
        <div className="mirai-team-orb">
          <TransformingHexOrb size={92} theme="red" isActive={busy} />
        </div>
        <p className="mirai-team-eyebrow">MIRAI · TEAM</p>
        <h1 id="team-gate-title">Welcome back</h1>
        <p className="mirai-team-copy">Enter the shared team key to open MIRAI.</p>
        {status === 'unavailable' ? (
          <div className="mirai-team-message" role="status">
            <p>{message}</p>
            <button className="mirai-team-submit" type="button" onClick={checkAccess}>Try again</button>
          </div>
        ) : status === 'checking' ? (
          <p className="mirai-team-checking" role="status">Checking access…</p>
        ) : (
          <form className="mirai-team-form" onSubmit={unlock}>
            <label className="mirai-team-label" htmlFor="mirai-team-key">Team access key</label>
            <input
              id="mirai-team-key"
              className="mirai-team-input"
              type="password"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck="false"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="Paste your team key"
              disabled={busy}
              required
            />
            {message && <p className="mirai-team-error" role="alert">{message}</p>}
            <button className="mirai-team-submit" type="submit" disabled={busy || !code.trim()}>
              {busy ? 'Unlocking…' : 'Unlock MIRAI'}
            </button>
          </form>
        )}
        <p className="mirai-team-footnote">The shared key is for your team of 10.</p>
      </section>
    </main>
  );
}
