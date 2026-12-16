// OMEGA · procedural "law atlas" — 2048 × 1024, transparent ground, white ink.
// Rendered with Canvas2D only (no image assets). Consumed by omega.frag.ts through uLawTex:
// eight horizontal equation lanes, read from the inside of the photon ring outward.
// Row 0 is the Einstein field equation; row 7 collects glyphs, constants and a small
// embedding diagram. Everything is laid out inside a safe margin so horizontal wrap
// (RepeatWrapping) never cuts a glyph in half.

type PieceKind = 'b' | 'sub' | 'sup';
interface Piece { t: string; k: PieceKind }

interface EqItem { t: string; s: number }

interface RowSpec {
  label: string;
  sub: string;
  eqs: EqItem[];
}

const MATH_FONT = '"Cambria Math", "STIX Two Math", "Times New Roman", Georgia, serif';
const MONO_FONT = '"JetBrains Mono", "Cascadia Mono", Consolas, "Courier New", monospace';

const ROWS: RowSpec[] = [
  {
    label: '01 — EINSTEIN FIELD EQUATIONS · GENERAL RELATIVITY',
    sub: 'SPACETIME TELLS MATTER HOW TO MOVE · MATTER TELLS SPACETIME HOW TO CURVE — J. A. WHEELER',
    eqs: [
      { t: 'R_{μν} − ½R g_{μν} + Λ g_{μν} = (8πG/c⁴) T_{μν}', s: 56 },
      { t: 'R = g^{μν} R_{μν}', s: 42 },
      { t: '∇^{μ} T_{μν} = 0', s: 42 },
    ],
  },
  {
    label: '02 — SCHWARZSCHILD METRIC · SPHERICALLY SYMMETRIC VACUUM',
    sub: 'EVENT HORIZON  r = r_{s}   /   PHOTON SPHERE  r = 1.5 r_{s}   /   ISCO  r = 3 r_{s}   /   r_{s} = 2GM/c²',
    eqs: [
      { t: 'ds² = −(1 − r_{s}/r)c²dt² + (1 − r_{s}/r)⁻¹dr² + r²(dθ² + sin²θ dφ²)', s: 48 },
      { t: 'r_{s} = 2GM/c²', s: 44 },
      { t: 'dτ = √(1 − r_{s}/r) dt', s: 38 },
    ],
  },
  {
    label: '03 — NULL GEODESICS · THE PATH OF LIGHT',
    sub: 'EINSTEIN RING  θ_{E} = √(4GM D_{LS}/c²D_{L}D_{S})   /   CRITICAL IMPACT PARAMETER  b_{c} = 3√3 r_{s}/2',
    eqs: [
      { t: 'd²x^{μ}/dλ² + Γ^{μ}_{αβ} (dx^{α}/dλ)(dx^{β}/dλ) = 0', s: 43 },
      { t: 'd²u/dφ² + u = (3/2) r_{s} u²', s: 46 },
      { t: 'b_{c} = (3√3/2) r_{s} ≈ 2.598 r_{s}', s: 38 },
    ],
  },
  {
    label: '04 — BLACK HOLE THERMODYNAMICS · THE INFORMATION PARADOX',
    sub: 'BEKENSTEIN–HAWKING ENTROPY   /   AREA THEOREM   /   FIRST LAW  dM = (κ/8π) dA + Ω_{H} dJ   /   δA ≥ 0',
    eqs: [
      { t: 'S_{BH} = k_{B} c³ A / 4Għ', s: 50 },
      { t: 'T_{H} = ħc³ / 8πGMk_{B}', s: 46 },
      { t: 'S = A / 4ℓ_{P}²', s: 44 },
      { t: 'δA ≥ 0', s: 40 },
    ],
  },
  {
    label: '05 — QUANTUM MECHANICS · THE UNCERTAIN FOUNDATION',
    sub: 'SCHRÖDINGER · HEISENBERG · DIRAC · THE OBSERVER IS PART OF THE EQUATION',
    eqs: [
      { t: 'iħ ∂ψ/∂t = Ĥψ', s: 52 },
      { t: '[x̂, p̂] = iħ', s: 44 },
      { t: '(iγ^{μ}∂_{μ} − mc/ħ)ψ = 0', s: 42 },
      { t: 'Δx Δp ≥ ħ/2', s: 40 },
    ],
  },
  {
    label: '06 — ACTION PRINCIPLE · THE SUM OVER HISTORIES',
    sub: 'EINSTEIN–HILBERT ACTION   /   FEYNMAN PATH INTEGRAL   /   LEAST ACTION   /   EULER\'S IDENTITY',
    eqs: [
      { t: 'S = ∫ (R/16πG + L_{m}) √−g d⁴x', s: 46 },
      { t: 'Z = ∫ D[g] e^{iS/ħ}', s: 44 },
      { t: 'δS = 0', s: 42 },
      { t: 'e^{iπ} + 1 = 0', s: 44 },
    ],
  },
  {
    label: '07 — KERR METRIC · ROTATING SPACETIME',
    sub: 'FRAME DRAGGING   /   ERGOSPHERE  r_{E} = M + √(M² − a²cos²θ)   /   a* = J/M²c = 0.94',
    eqs: [
      { t: 'Σ = r² + a²cos²θ', s: 42 },
      { t: 'Δ = r² − r_{s}r + a²', s: 42 },
      { t: 'Ω_{H} = a / (r_{+}² + a²)', s: 38 },
      { t: 'S_{BH} = 2π M r_{+}', s: 38 },
      { t: 'a = J/Mc', s: 38 },
    ],
  },
];

/** Split a compact formula string into base / subscript / superscript runs. */
function parsePieces(text: string): Piece[] {
  const out: Piece[] = [];
  let buf = '';
  let i = 0;
  const flush = (): void => {
    if (buf.length) { out.push({ t: buf, k: 'b' }); buf = ''; }
  };
  while (i < text.length) {
    const ch = text[i];
    if (ch === '_' || ch === '^') {
      flush();
      const k: PieceKind = ch === '_' ? 'sub' : 'sup';
      i += 1;
      if (text[i] === '{') {
        i += 1;
        let depth = 1;
        let inner = '';
        while (i < text.length && depth > 0) {
          const c = text[i];
          if (c === '{') depth += 1;
          else if (c === '}') { depth -= 1; if (depth === 0) { i += 1; break; } }
          if (depth > 0) inner += c;
          i += 1;
        }
        out.push({ t: inner, k });
      } else if (i < text.length) {
        out.push({ t: text[i], k });
        i += 1;
      }
    } else {
      buf += ch;
      i += 1;
    }
  }
  flush();
  return out;
}

function pieceSize(p: Piece, size: number): number {
  return p.k === 'b' ? size : size * 0.62;
}

function measurePieces(ctx: CanvasRenderingContext2D, pieces: Piece[], size: number, family: string): number {
  let w = 0;
  for (const p of pieces) {
    const s = pieceSize(p, size);
    ctx.font = `${s}px ${family}`;
    w += ctx.measureText(p.t).width;
    if (p.k !== 'b') w += size * 0.025;
  }
  return w;
}

function drawPieces(
  ctx: CanvasRenderingContext2D,
  pieces: Piece[],
  x: number,
  baseline: number,
  size: number,
  family: string,
  alpha: number,
): number {
  let cx = x;
  ctx.fillStyle = `rgba(255,255,255,${alpha})`;
  for (const p of pieces) {
    const s = pieceSize(p, size);
    ctx.font = `${s}px ${family}`;
    let by = baseline;
    if (p.k === 'sup') by -= size * 0.40;
    else if (p.k === 'sub') by += size * 0.23;
    ctx.fillText(p.t, cx, by);
    cx += ctx.measureText(p.t).width + (p.k === 'b' ? 0 : size * 0.025);
  }
  return cx - x;
}

/** Tiny tracked-out mono caption (manual letter spacing for stable Canvas2D support). */
function drawTracked(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  spacing: number,
  alpha: number,
): number {
  ctx.font = `${size}px ${MONO_FONT}`;
  ctx.fillStyle = `rgba(255,255,255,${alpha})`;
  let cx = x;
  for (const ch of text) {
    ctx.fillText(ch, cx, y);
    cx += ctx.measureText(ch).width + spacing;
  }
  return cx - x;
}

function drawDot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, alpha: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(255,255,255,${alpha})`;
  ctx.fill();
}

function drawFunnel(ctx: CanvasRenderingContext2D, cx: number, top: number): void {
  // Schwarzschild embedding diagram: Flamm's paraboloid rendered as a wire funnel.
  ctx.lineWidth = 1.15;
  const rings = 7;
  const steps = 26;
  const rTop = 47;
  const rBot = 5.5;
  const height = 82;
  for (let i = 0; i < rings; i++) {
    const f = i / (rings - 1);
    const rx = rTop + (rBot - rTop) * Math.pow(f, 0.72);
    const cy = top + 5 + f * height;
    ctx.beginPath();
    for (let k = 0; k <= steps; k++) {
      const a = (k / steps) * Math.PI * 2;
      const px = cx + Math.cos(a) * rx;
      const py = cy + Math.sin(a) * rx * 0.30;
      if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = `rgba(255,255,255,${0.32 + 0.42 * (1 - f)})`;
    ctx.stroke();
  }
  for (let m = 0; m < 10; m++) {
    const a = (m / 10) * Math.PI * 2;
    ctx.beginPath();
    for (let i = 0; i < rings; i++) {
      const f = i / (rings - 1);
      const rx = rTop + (rBot - rTop) * Math.pow(f, 0.72);
      const cy = top + 5 + f * height;
      const px = cx + Math.cos(a) * rx;
      const py = cy + Math.sin(a) * rx * 0.30 + 1.5;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.30)';
    ctx.stroke();
  }
  // throat tick + caption
  drawTracked(ctx, 'EMBEDDING', cx - 40, top - 5, 11, 2.0, 0.55);
  drawTracked(ctx, 'r → ∞', cx - 17, top + height + 19, 11, 0.8, 0.55);
}

/** Compose rows 0–6. */
function drawEquationRow(
  ctx: CanvasRenderingContext2D,
  top: number,
  spec: RowSpec,
): void {
  const left = 38;
  const right = 2010;
  const labelBase = top + 25;
  const mainBase = top + 82;

  drawTracked(ctx, spec.label, left, labelBase, 13.5, 2.25, 0.58);

  // measure the formula line and shrink to fit the lane
  const parsed = spec.eqs.map((e) => parsePieces(e.t));
  const sizes = spec.eqs.map((e) => e.s);
  const sepW = 58;
  let total = 0;
  for (let i = 0; i < parsed.length; i++) {
    total += measurePieces(ctx, parsed[i], sizes[i], MATH_FONT);
    if (i < parsed.length - 1) total += sepW;
  }
  const avail = right - left;
  const k = total > avail ? avail / total : 1;
  let cx = left;
  for (let i = 0; i < parsed.length; i++) {
    const s = sizes[i] * k;
    cx += drawPieces(ctx, parsed[i], cx, mainBase - (56 - s) * 0.22, s, MATH_FONT, 0.94);
    if (i < parsed.length - 1) {
      drawDot(ctx, cx + sepW * 0.5 - 3, mainBase - s * 0.26, 2.1, 0.34);
      cx += sepW;
    }
  }

  // caption / secondary line
  const subPieces = parsePieces(spec.sub);
  const subSize = 19.5;
  const sw = measurePieces(ctx, subPieces, subSize, MONO_FONT);
  const sk = sw > avail ? avail / sw : 1;
  drawPieces(ctx, subPieces, left, top + 114, subSize * sk, MONO_FONT, 0.54);
}

function drawSymbolRow(ctx: CanvasRenderingContext2D, top: number): void {
  const left = 38;
  const labelBase = top + 25;
  drawTracked(ctx, '08 — SYMBOLS · CONSTANTS · THE UNWRITTEN LAW', left, labelBase, 13.5, 2.25, 0.58);

  // glyph procession, mathematical script
  const glyphs = '∂  ∇  ∫  ∮  Σ  ħ  ∞  ≡  ≈  →  π  α  β  γ  δ  θ  φ  λ  μ  ν  ρ  σ  τ  ω  Ω  Λ  Ψ  Φ  ⟨T_{μν}⟩';
  const gp = parsePieces(glyphs);
  let gs = 40;
  const gw = measurePieces(ctx, gp, gs, MATH_FONT);
  if (gw > 1530) gs *= 1530 / gw;
  drawPieces(ctx, gp, left, top + 70, gs, MATH_FONT, 0.9);

  // constants strip
  const consts = parsePieces(
    'c = 2.99792458×10⁸ m/s   ·   G = 6.67430×10⁻¹¹ m³kg⁻¹s⁻²   ·   ħ = 1.054571817×10⁻³⁴ J·s   ·   k_{B} = 1.380649×10⁻²³ J/K',
  );
  let cs = 18.5;
  const cw = measurePieces(ctx, consts, cs, MONO_FONT);
  if (cw > 1530) cs *= 1530 / cw;
  drawPieces(ctx, consts, left, top + 94, cs, MONO_FONT, 0.6);

  const sym = parsePieces('SU(3) × SU(2) × U(1)   ·   SO(3,1)   ·   NOETHER   ·   E = mc²   ·   S = k_{B} log W');
  let ss = 22;
  const syw = measurePieces(ctx, sym, ss, MONO_FONT);
  if (syw > 1530) ss *= 1530 / syw;
  drawPieces(ctx, sym, left, top + 120, ss, MONO_FONT, 0.62);

  drawFunnel(ctx, 1828, top + 22);
}

export function createFormulaAtlas(): HTMLCanvasElement {
  const W = 2048;
  const H = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.clearRect(0, 0, W, H);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const lane = H / 8;
  for (let i = 0; i < ROWS.length; i++) {
    drawEquationRow(ctx, i * lane, ROWS[i]);
  }
  drawSymbolRow(ctx, 7 * lane);

  // quietly mark the safe area: a hairline at the left edge of every lane, used
  // by the shader as a natural tick when the atlas is sampled at grazing angles.
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 8; i++) {
    const y = i * lane + 8;
    ctx.beginPath();
    ctx.moveTo(38, y);
    ctx.lineTo(38 + 26, y);
    ctx.stroke();
  }

  return canvas;
}
