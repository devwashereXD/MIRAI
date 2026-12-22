import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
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

const app = import.meta.env.VITE_MIRAI_TEAM_MODE === 'true'
  ? <TeamAccessGate><App /></TeamAccessGate>
  : <App />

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
