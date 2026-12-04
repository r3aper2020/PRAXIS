/**
 * Whether a page should run WebGL: not with reduced motion, Save-Data or no
 * WebGL 2, nor with software-only WebGL. Phones are included. `?scene=still` / `?scene=3d` force a choice.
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
    // Three.js and the fluid texture need WebGL 2.
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return false;
    // Without a GPU the browser renders WebGL in software, which cannot keep
    // the scene smooth and makes scrolling janky: show the still instead.
    if (force !== '3d') {
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
      if (/swiftshader|llvmpipe|softpipe|software/i.test(name)) return false;
    }
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}
