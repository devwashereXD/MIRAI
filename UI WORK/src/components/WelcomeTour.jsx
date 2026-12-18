import { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  FolderKanban,
  MessageSquare,
  Palette,
  ShieldCheck,
  Volume2,
  X,
} from 'lucide-react';

const TOUR_STEPS = [
  {
    icon: MessageSquare,
    title: 'Ask MIRAI',
    body: 'Type a question or start with one of the suggested prompts.',
  },
  {
    icon: Palette,
    title: 'Make it yours',
    body: 'Choose an orb, color theme, and persona in Settings.',
  },
  {
    icon: FolderKanban,
    title: 'Keep work together',
    body: 'Create a Project and add related chats so each topic has its own space.',
  },
  {
    icon: Volume2,
    title: 'Try conversation mode',
    body: 'Open RIYA (MIRAI Voice) to hear spoken replies, tune pace, and watch the orb react.',
  },
  {
    icon: ShieldCheck,
    title: 'Choose device access',
    body: 'Install MIRAI from Settings on each device. Permissions start off, and computer-control options vary by platform.',
  },
];

export default function WelcomeTour({ onComplete }) {
  const [stepIndex, setStepIndex] = useState(0);
  const step = TOUR_STEPS[stepIndex];
  const Icon = step.icon;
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
      >
        <header className="welcome-tour-header">
          <div>
            <span className="welcome-tour-kicker">Quick start · {stepIndex + 1} of {TOUR_STEPS.length}</span>
            <h2 id="welcome-tour-title">Welcome to MIRAI</h2>
          </div>
          <button type="button" className="icon-btn small" onClick={finish} aria-label="Close quick start">
            <X size={15} />
          </button>
        </header>

        <div className="welcome-tour-progress" role="progressbar" aria-label="Quick start progress" aria-valuemin="1" aria-valuemax={TOUR_STEPS.length} aria-valuenow={stepIndex + 1}>
          <span style={{ transform: `scaleX(${(stepIndex + 1) / TOUR_STEPS.length})` }} />
        </div>

        <motion.article
          className="welcome-tour-step"
          key={step.title}
          initial={{ opacity: 0, x: 8 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.16 }}
        >
          <span className="welcome-tour-icon"><Icon size={19} /></span>
          <div>
            <span className="welcome-tour-index">STEP 0{stepIndex + 1}</span>
            <h3>{step.title}</h3>
            <p>{step.body}</p>
          </div>
        </motion.article>

        <footer className="welcome-tour-footer">
          <button type="button" className="welcome-tour-back" onClick={() => setStepIndex((index) => Math.max(0, index - 1))} disabled={stepIndex === 0}>
            <ArrowLeft size={14} />
            <span>Back</span>
          </button>
          <button type="button" className="welcome-tour-continue" onClick={stepIndex === TOUR_STEPS.length - 1 ? finish : () => setStepIndex((index) => Math.min(TOUR_STEPS.length - 1, index + 1))}>
            <span>{stepIndex === TOUR_STEPS.length - 1 ? 'Finish' : 'Next'}</span>
            <ArrowRight size={15} />
          </button>
        </footer>
      </motion.section>
    </motion.div>
  );
}
