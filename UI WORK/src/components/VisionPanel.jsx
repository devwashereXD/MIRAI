import { useState } from 'react';
import { Camera, Eye } from 'lucide-react';
import { resolveBackendBase } from '../services/miraiApiBase';

// Ultron VisionMode, rebuilt in MIRAI glass style. Capture only:
// shows the real screenshot thumbnail; no vision-model description is faked.
export default function VisionPanel({ apiBase }) {
  const [shot, setShot] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);

  const capture = async () => {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch(`${resolveBackendBase(apiBase)}/api/vision/capture`, { method: 'POST' });
      const data = await res.json().catch(() => null);
      if (data?.ok && data.image_b64) {
        setShot(data);
      } else {
        setShot(null);
        setNote(data?.error || 'Capture unavailable — enable Screen Vision in Permissions.');
      }
    } catch {
      setNote('Backend unreachable for capture.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="system-pulse-card vision-panel-card" id="vision-panel" aria-label="Screen vision">
      <div className="mr-row">
        <div className="system-pulse-head">
          <Eye size={13} />
          <span>Screen Vision</span>
        </div>
        <button type="button" className="presetup-chip active" onClick={capture} disabled={busy}>
          <Camera size={12} />
          <span>{busy ? 'Capturing…' : 'Capture Screen'}</span>
        </button>
      </div>
      {shot && (
        <img className="vision-thumb" src={`data:image/jpeg;base64,${shot.image_b64}`} alt="Captured screen" />
      )}
      {shot && (
        <div className="system-pulse-note">
          {shot.width}×{shot.height} · live screen capture (no local description model attached).
        </div>
      )}
      {note && <div className="system-pulse-note">{note}</div>}
    </div>
  );
}
