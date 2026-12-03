/**
 * Whether a page should run WebGL: not with reduced motion, Save-Data or no
 * WebGL. Phones are included. `?scene=still` / `?scene=3d` force a choice.
 */
export function canRun3D(): boolean {
  if (typeof window === 'undefined') return false;
  const force = new URLSearchParams(window.location.search).get('scene');
  if (force === 'still') return false;
  if (force !== '3d') {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
    if (nav.connection?.saveData === true) return false;
  }
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}
