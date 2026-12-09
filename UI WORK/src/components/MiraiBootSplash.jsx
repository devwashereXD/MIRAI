import React, { useEffect } from 'react';
import { motion } from 'motion/react';

export default function MiraiBootSplash({ theme = 'red', onComplete }) {
  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const timer = setTimeout(() => {
      onComplete?.();
    }, reduced ? 280 : 1250);
    return () => clearTimeout(timer);
  }, [onComplete]);

  return (
    <motion.div
      className="mirai-boot-splash"
      data-theme={theme}
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      onClick={() => onComplete?.()}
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
          CORE ONLINE · SYNCING GATEWAYS
        </motion.div>

        <div className="mirai-boot-track" aria-hidden="true">
          <motion.div
            className="mirai-boot-bar"
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 0.92, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
          />
        </div>
      </div>
    </motion.div>
  );
}
