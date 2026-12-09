import { motion } from 'motion/react';
import { ArrowRight, MessageSquare, Palette, ShieldCheck, X } from 'lucide-react';

const TOUR_STEPS = [
  {
    icon: MessageSquare,
    title: 'Start with a message',
    body: 'Ask MIRAI anything from the chat box, or pick a prompt to get moving.',
  },
  {
    icon: Palette,
    title: 'Make it yours',
    body: 'Choose an orb, color theme, and persona from Settings whenever you like.',
  },
  {
    icon: ShieldCheck,
    title: 'You stay in control',
    body: 'Device and workspace tools begin off. Turn on only the permissions you want to use.',
  },
];

export default function WelcomeTour({ onComplete }) {
  const finish = () => {
    try {
      localStorage.setItem('mirai_tour_completed_v1', '1');
    } catch {}
    onComplete?.();
  };

  return (
    <motion.div
      className="cmd-backdrop welcome-tour-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={finish}
    >
      <motion.section
        className="welcome-tour-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-tour-title"
        initial={{ opacity: 0, y: 14, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 8, scale: 0.985 }}
        transition={{ duration: 0.24 }}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="welcome-tour-header">
          <div>
            <span className="welcome-tour-kicker">A quick start</span>
            <h2 id="welcome-tour-title">Welcome to MIRAI</h2>
          </div>
          <button type="button" className="icon-btn small" onClick={finish} aria-label="Close quick start">
            <X size={15} />
          </button>
        </header>
        <div className="welcome-tour-steps">
          {TOUR_STEPS.map(({ icon: Icon, title, body }, index) => (
            <article className="welcome-tour-step" key={title}>
              <span className="welcome-tour-icon"><Icon size={16} /></span>
              <div>
                <span className="welcome-tour-index">0{index + 1}</span>
                <h3>{title}</h3>
                <p>{body}</p>
              </div>
            </article>
          ))}
        </div>
        <footer className="welcome-tour-footer">
          <span>Shown once on this device</span>
          <button type="button" className="welcome-tour-continue" onClick={finish}>
            <span>Got it</span>
            <ArrowRight size={15} />
          </button>
        </footer>
      </motion.section>
    </motion.div>
  );
}
