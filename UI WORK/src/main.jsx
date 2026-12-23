import React, { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './neo-glass.css'
import App from './App.jsx'
import TeamAccessGate from './components/TeamAccessGate.jsx'

// Paired-device auth: attach the saved device token to backend API calls.
const _origFetch = window.fetch.bind(window);
window.fetch = (input, init = {}) => {
  try {
    const token = localStorage.getItem('mirai_device_token');
    const url = typeof input === 'string' ? input : input?.url || '';
    if (token && (url.includes('/api/') || url.includes('/tts') || url.includes('/health'))) {
      const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined));
      if (!headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`);
      return _origFetch(input, { ...init, headers });
    }
  } catch {}
  return _origFetch(input, init);
};

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false, error: '' };
  }
  static getDerivedStateFromError(error) {
    return { failed: true, error: String(error?.message || error || '').slice(0, 220) };
  }
  componentDidCatch(error) {
    // eslint-disable-next-line no-console
    console.error('[MIRAI] render error:', error);
  }
  render() {
    if (this.state.failed) {
      return (
        <div style={{ minHeight: '100vh', background: '#000', color: '#fff', display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center', fontFamily: 'system-ui, sans-serif' }}>
          <div style={{ fontSize: 20, fontWeight: 700 }}>MIRAI hit a glitch</div>
          <div style={{ opacity: 0.8, maxWidth: 340 }}>Your chats are saved. Tap below to restart MIRAI.</div>
          {this.state.error && (
            <div style={{ opacity: 0.55, maxWidth: 340, fontSize: 11, fontFamily: 'monospace', wordBreak: 'break-word' }}>{this.state.error}</div>
          )}
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{ background: '#ff2a5f', color: '#fff', border: 'none', borderRadius: 999, padding: '10px 22px', fontWeight: 700, cursor: 'pointer' }}
          >
            Restart MIRAI
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const app = import.meta.env.VITE_MIRAI_TEAM_MODE === 'true'
  ? <TeamAccessGate><AppErrorBoundary><App /></AppErrorBoundary></TeamAccessGate>
  : <AppErrorBoundary><App /></AppErrorBoundary>

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {app}
  </StrictMode>,
)

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
