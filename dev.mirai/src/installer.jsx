import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import InstallerPage from './components/InstallerPage.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <InstallerPage />
  </StrictMode>
);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
