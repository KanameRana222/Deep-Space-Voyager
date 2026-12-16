export interface WebGLSupport {
  ok: boolean;
  reason?: string;
}

/** A conservative WebGL2 probe run before React mounts the real engine. */
export function detectWebGL2(): WebGLSupport {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { ok: false, reason: '当前环境不支持浏览器图形上下文。' };
  }
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      failIfMajorPerformanceCaveat: false,
    });
    if (!gl) return { ok: false, reason: '浏览器未提供 WebGL 2 上下文。' };
    const lose = gl.getExtension('WEBGL_lose_context');
    lose?.loseContext();
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : 'WebGL 2 初始化失败。' };
  }
}

export function getWebGLRendererName(): string {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return 'WebGL 2';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  } catch {
    return 'WebGL 2';
  }
}
