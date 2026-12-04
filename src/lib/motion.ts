/**
 * Site-wide motion: smoothed scrolling (Lenis), reveal-on-scroll and the
 * header's scrolled state. Respects prefers-reduced-motion.
 */
export const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let started = false;

export function initMotion() {
  if (started) return;
  started = true;

  // Header scrolled state, with hysteresis so it cannot flicker around the threshold.
  const header = document.querySelector<HTMLElement>('[data-header]');
  let scrolled = false;
  const onScroll = () => {
    if (!header) return;
    const y = window.scrollY;
    if (!scrolled && y > 48) scrolled = true;
    else if (scrolled && y < 8) scrolled = false;
    header.dataset.scrolled = String(scrolled);
  };
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  // Reveal on scroll
  const revealEls = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]:not([data-reveal="load"])'));
  // Anything already in the viewport is shown at once, without waiting for the observer.
  const vh = window.innerHeight;
  revealEls.forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.top < vh * 0.95 && r.bottom > 0) el.classList.add('is-visible');
  });
  if (reducedMotion() || !('IntersectionObserver' in window)) {
    revealEls.forEach((el) => el.classList.add('is-visible'));
  } else {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            (e.target as HTMLElement).classList.add('is-visible');
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    );
    revealEls.forEach((el) => !el.classList.contains('is-visible') && io.observe(el));
  }

  // Smooth scrolling (skipped for reduced motion and coarse pointers)
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  if (!reducedMotion() && !coarse) {
    import('lenis').then(({ default: Lenis }) => {
      const lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 0.9, smoothWheel: true, anchors: { offset: -80 } });
      window.__lenis = lenis;
      const raf = (t: number) => {
        lenis.raf(t);
        requestAnimationFrame(raf);
      };
      requestAnimationFrame(raf);
      // Jump to hash on load
      if (location.hash) {
        setTimeout(() => lenis.scrollTo(location.hash, { offset: -80, immediate: true }), 50);
      }
    });
  }
}
