import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import TeamAccessGate from './components/TeamAccessGate.jsx'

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
