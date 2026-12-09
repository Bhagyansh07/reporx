'use client';

import type { ReactNode } from 'react';
import { motion, useReducedMotion, type Variants } from 'motion/react';

const entrance: Variants = {
  ready: { '--atelier-reveal': '0px', '--atelier-stage-reveal': '0px' },
  start: { '--atelier-reveal': '13px', '--atelier-stage-reveal': '36px' },
};

export function AtelierReveal({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();

  return (
    <motion.div
      className="atelier-entrance"
      variants={entrance}
      initial={reduce ? false : 'start'}
      animate="ready"
      transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}
