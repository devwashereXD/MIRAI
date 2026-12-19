import React from 'react';

/** Visual wrapper only. Persona choices live in Settings; holding the orb does nothing. */
export default function OrbPersonaController({ isGenerating = false, children }) {
  return (
    <div className="orb-persona-host">
      <div className={`hero-orb-wrap ${isGenerating ? 'active' : ''}`}>
        <div className="orb-breath-halo" aria-hidden="true" />
        <div className="orb-hud-reticle" aria-hidden="true" />
        {children}
      </div>
    </div>
  );
}
