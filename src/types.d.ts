import type Lenis from 'lenis';

declare global {
  interface Window {
    /** The site's smooth-scroll instance, when running (see lib/motion.ts). */
    __lenis?: Lenis;
  }
}

export {};
