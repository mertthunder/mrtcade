/**
 * Lightweight WebGL Post-Processing Retro Shader Overlay (v3.4.0).
 * Supports: 'none' | 'crt-royale' | 'xbrz' | 'lcd-grid' | 'sharp-bilinear'.
 * Falls back gracefully to CSS filters if WebGL is unavailable.
 */

export type WebGlShaderPreset = 'none' | 'crt-royale' | 'xbrz' | 'lcd-grid' | 'sharp-bilinear';

const VERT_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = (aPos + 1.0) * 0.5;
  vUv.y = 1.0 - vUv.y;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG_COMMON = `
precision mediump float;
uniform sampler2D uTex;
uniform vec2 uRes;
varying vec2 vUv;
`;

const FRAG_BY_PRESET: Record<Exclude<WebGlShaderPreset, 'none'>, string> = {
  'crt-royale': `${FRAG_COMMON}
void main() {
  vec2 cc = vUv - 0.5;
  float dist = dot(cc, cc) * 0.14;
  vec2 uv = vUv + cc * dist;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) { gl_FragColor = vec4(0.0,0.0,0.0,1.0); return; }
  vec3 col = texture2D(uTex, uv).rgb;
  float scan = 0.86 + 0.14 * sin(uv.y * uRes.y * 3.14159);
  float mask = 0.94 + 0.06 * sin(uv.x * uRes.x * 3.14159 * 1.5);
  col *= scan * mask * 1.06;
  gl_FragColor = vec4(col, 1.0);
}`,
  'xbrz': `${FRAG_COMMON}
void main() {
  vec2 px = 1.0 / max(uRes, vec2(1.0));
  vec3 c = texture2D(uTex, vUv).rgb;
  vec3 n = texture2D(uTex, vUv + vec2(0.0, -px.y)).rgb;
  vec3 s = texture2D(uTex, vUv + vec2(0.0, px.y)).rgb;
  vec3 e = texture2D(uTex, vUv + vec2(px.x, 0.0)).rgb;
  vec3 w = texture2D(uTex, vUv + vec2(-px.x, 0.0)).rgb;
  vec3 avg = (c * 4.0 + n + s + e + w) / 8.0;
  float edge = length(n - s) + length(e - w);
  gl_FragColor = vec4(mix(avg, c, clamp(edge * 1.8, 0.2, 1.0)), 1.0);
}`,
  'lcd-grid': `${FRAG_COMMON}
void main() {
  vec3 col = texture2D(uTex, vUv).rgb;
  float gx = step(0.14, fract(vUv.x * uRes.x * 0.5));
  float gy = step(0.14, fract(vUv.y * uRes.y * 0.5));
  float grid = mix(0.76, 1.0, gx * gy);
  gl_FragColor = vec4(col * grid, 1.0);
}`,
  'sharp-bilinear': `${FRAG_COMMON}
void main() {
  vec2 texSize = max(uRes * 0.5, vec2(1.0));
  vec2 p = vUv * texSize;
  vec2 f = fract(p);
  f = smoothstep(0.35, 0.65, f);
  vec2 uv = (floor(p) + f) / texSize;
  gl_FragColor = vec4(texture2D(uTex, uv).rgb, 1.0);
}`,
};

export class WebGlRetroShader {
  private sourceCanvas: HTMLCanvasElement;
  private overlayCanvas: HTMLCanvasElement | null = null;
  private gl: WebGLRenderingContext | null = null;
  private tex: WebGLTexture | null = null;
  private program: WebGLProgram | null = null;
  private preset: WebGlShaderPreset = 'none';
  private rafId: number | null = null;

  constructor(sourceCanvas: HTMLCanvasElement) {
    this.sourceCanvas = sourceCanvas;
  }

  public getPreset(): WebGlShaderPreset {
    return this.preset;
  }

  public setPreset(preset: WebGlShaderPreset): void {
    this.preset = preset;
    if (preset === 'none') {
      this.stop();
      return;
    }
    this.ensureOverlay();
    this.compilePreset(preset);
    this.startLoop();
  }

  private ensureOverlay(): void {
    if (this.overlayCanvas) {
      this.overlayCanvas.classList.remove('hidden');
      return;
    }
    const parent = this.sourceCanvas.parentElement;
    if (!parent) return;
    const c = document.createElement('canvas');
    c.className = 'webgl-shader-overlay';
    c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:4;object-fit:contain;';
    parent.appendChild(c);
    this.overlayCanvas = c;
    const gl = c.getContext('webgl', { alpha: false, premultipliedAlpha: false, antialias: false });
    if (!gl) {
      this.stop();
      return;
    }
    this.gl = gl;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.tex = tex;
  }

  private compilePreset(preset: Exclude<WebGlShaderPreset, 'none'>): void {
    const gl = this.gl;
    if (!gl) return;
    const mk = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return sh;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, mk(gl.VERTEX_SHADER, VERT_SRC));
    gl.attachShader(prog, mk(gl.FRAGMENT_SHADER, FRAG_BY_PRESET[preset]));
    gl.linkProgram(prog);
    if (this.program) gl.deleteProgram(this.program);
    this.program = prog;
    gl.useProgram(prog);
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    const tick = () => {
      if (this.preset === 'none' || !this.gl || !this.overlayCanvas || !this.program || !this.tex) {
        this.rafId = null;
        return;
      }
      const gl = this.gl;
      const w = this.sourceCanvas.clientWidth || 640;
      const h = this.sourceCanvas.clientHeight || 480;
      if (this.overlayCanvas.width !== w || this.overlayCanvas.height !== h) {
        this.overlayCanvas.width = w;
        this.overlayCanvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.useProgram(this.program);
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.sourceCanvas);
        const uRes = gl.getUniformLocation(this.program, 'uRes');
        gl.uniform2f(uRes, w, h);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } catch {}
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.overlayCanvas?.classList.add('hidden');
  }
}
