import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';

export default function MiraiBootSplash({ theme = 'red', onComplete }) {
  const [progress, setProgress] = useState(0);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    const startedAt = performance.now();
    const duration = 6000;
    const timer = window.setInterval(() => {
      const next = Math.min(100, Math.floor(((performance.now() - startedAt) / duration) * 100));
      setProgress(next);
      if (next >= 100) {
        window.clearInterval(timer);
        onCompleteRef.current?.();
      }
    }, 50);
    return () => window.clearInterval(timer);
  }, []);

  const status = progress < 28
    ? 'Preparing your workspace'
    : progress < 56
      ? 'Loading your preferences'
      : progress < 84
        ? 'Checking available connections'
        : 'Opening your home screen';

  return (
    <motion.div
      className="mirai-boot-splash"
      data-theme={theme}
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      role="status"
      aria-label="Starting MIRAI"
    >
      <div className="mirai-boot-center">
        <motion.div
          className="mirai-boot-orb"
          initial={{ scale: 0.68, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
        >
          <span className="mirai-boot-ring outer" aria-hidden="true" />
          <span className="mirai-boot-ring inner" aria-hidden="true" />
          <span className="mirai-boot-core" aria-hidden="true" />
        </motion.div>

        <motion.div
          className="mirai-boot-wordmark"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
        >
          MIRAI
        </motion.div>

        <motion.div
          className="mirai-boot-status"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.3, delay: 0.28 }}
        >
          {status}
        </motion.div>

        <div className="mirai-boot-progress-row">
          <div
            className="mirai-boot-track"
            role="progressbar"
            aria-label="MIRAI startup progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
          >
            <motion.div className="mirai-boot-bar" animate={{ scaleX: progress / 100 }} />
          </div>
          <span className="mirai-boot-percent">{progress}%</span>
        </div>
      </div>
    </motion.div>
  );
}
