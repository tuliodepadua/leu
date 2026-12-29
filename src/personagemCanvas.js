import { SIL, P_BASE, P_EYES, P_NOSE, P_MOUTH } from './personagemPaths.js';

// Mesmas 6 cores/"instrumentos" (VOICES do audioEngine)
export const COLORS = ['#ff3c8c', '#ff7a45', '#ffc850', '#9dff7a', '#78e6ff', '#b78cff'];
const ZB = 560;
const ZT = 23;

// Recorte simétrico ao redor de x=512 (centro do viewBox 1024x575) contendo toda a personagem (347..677)
const CROP_X = 336;
const CROP_Y = 0;
const CROP_W = 352;
const CROP_H = 575;

// Caixas delimitadoras com folga para pré-rasterizar cada camada móvel do rosto
const EYES_BOX = { x: 456, y: 156, w: 118, h: 46 };
const NOSE_BOX = { x: 490, y: 204, w: 50, h: 30 };
const MOUTH_BOX = { x: 487, y: 231, w: 57, h: 40 };

let paths = null;
function getPaths() {
  if (!paths) {
    paths = {
      sil: new Path2D(SIL),
      base: new Path2D(P_BASE),
      eyes: new Path2D(P_EYES),
      nose: new Path2D(P_NOSE),
      mouth: new Path2D(P_MOUTH),
    };
  }
  return paths;
}

function makeLayer(w, h, drawFn) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  const g = c.getContext('2d');
  drawFn(g);
  return c;
}

/**
 * Renderizador em Canvas com cache offscreen para a personagem e o preenchimento líquido.
 * Evita re-rasterizar ~1.000 curvas Bézier e <clipPath> SVG no Skia/Chrome a cada frame.
 */
export function createPersonagemRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const p = getPaths();

  let scale = 1;
  let W = 0;
  let H = 0;
  let silMask = null;
  let baseLayer = null;
  let eyesLayer = null;
  let noseLayer = null;
  let mouthLayer = null;
  let liquidBuf = null;
  let liquidCtx = null;
  let liquidGrad = null;

  function rasterPath(path, boxX, boxY, boxW, boxH) {
    return makeLayer(boxW * scale, boxH * scale, (g) => {
      g.scale(scale, scale);
      g.translate(-boxX, -boxY);
      g.fillStyle = '#fff';
      g.fill(path);
    });
  }

  function resize() {
    const svgW = Math.min(window.innerWidth * 0.98, window.innerHeight * 1.75);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const nextScale = (svgW / 1024) * dpr;
    const nextW = Math.max(1, Math.round(CROP_W * nextScale));
    const nextH = Math.max(1, Math.round(CROP_H * nextScale));
    if (nextW === W && nextH === H && baseLayer) return;

    scale = nextScale;
    W = nextW;
    H = nextH;
    canvas.width = W;
    canvas.height = H;

    // Pré-rasteriza todas as formas complexas uma única vez (só refaz no resize)
    silMask = rasterPath(p.sil, CROP_X, CROP_Y, CROP_W, CROP_H);
    baseLayer = rasterPath(p.base, CROP_X, CROP_Y, CROP_W, CROP_H);
    eyesLayer = rasterPath(p.eyes, EYES_BOX.x, EYES_BOX.y, EYES_BOX.w, EYES_BOX.h);
    noseLayer = rasterPath(p.nose, NOSE_BOX.x, NOSE_BOX.y, NOSE_BOX.w, NOSE_BOX.h);
    mouthLayer = rasterPath(p.mouth, MOUTH_BOX.x, MOUTH_BOX.y, MOUTH_BOX.w, MOUTH_BOX.h);

    liquidBuf = document.createElement('canvas');
    liquidBuf.width = W;
    liquidBuf.height = H;
    liquidCtx = liquidBuf.getContext('2d');

    liquidGrad = liquidCtx.createLinearGradient(0, (ZB - CROP_Y) * scale, 0, (ZT - CROP_Y) * scale);
    COLORS.forEach((c, i) => liquidGrad.addColorStop(i / (COLORS.length - 1), c));
  }

  function drawWave(ph, a, top, t) {
    const s = scale;
    const bottomY = (ZB + 20 - CROP_Y) * s;
    liquidCtx.beginPath();
    liquidCtx.moveTo((320 - CROP_X) * s, bottomY);
    liquidCtx.lineTo((320 - CROP_X) * s, (top - CROP_Y) * s);
    for (let x = 320; x <= 700; x += 20) {
      const y = top + Math.sin(x * 0.035 + t * 2.2 + ph) * a;
      liquidCtx.lineTo((x - CROP_X) * s, (y - CROP_Y) * s);
    }
    liquidCtx.lineTo((700 - CROP_X) * s, bottomY);
    liquidCtx.closePath();
    liquidCtx.fill();
  }

  function draw(cx, cy, level, bassSm, t) {
    if (!W || !H) return;

    const top = ZB - level * (ZB - ZT);
    const amp = 3 + bassSm * 10;

    // 1) Desenha as duas ondas do líquido e aplica a máscara cacheada da silhueta
    liquidCtx.globalCompositeOperation = 'source-over';
    liquidCtx.clearRect(0, 0, W, H);
    liquidCtx.fillStyle = liquidGrad;
    liquidCtx.globalAlpha = 0.55;
    drawWave(2.1, amp * 0.8, top, t);
    liquidCtx.globalAlpha = 1;
    drawWave(0, amp, top, t);

    liquidCtx.globalCompositeOperation = 'destination-in';
    liquidCtx.drawImage(silMask, 0, 0);

    // 2) Compõe líquido + corpo estático + rosto com parallax (apenas blits GPU)
    ctx.clearRect(0, 0, W, H);
    ctx.globalAlpha = 0.9;
    ctx.drawImage(liquidBuf, 0, 0);
    ctx.globalAlpha = 1;
    ctx.drawImage(baseLayer, 0, 0);
    ctx.drawImage(eyesLayer, (EYES_BOX.x - CROP_X + cx * 8) * scale, (EYES_BOX.y - CROP_Y + cy * 8 * 0.55) * scale);
    ctx.drawImage(noseLayer, (NOSE_BOX.x - CROP_X + cx * 10) * scale, (NOSE_BOX.y - CROP_Y + cy * 10 * 0.55) * scale);
    ctx.drawImage(mouthLayer, (MOUTH_BOX.x - CROP_X + cx * 8) * scale, (MOUTH_BOX.y - CROP_Y + cy * 8 * 0.55) * scale);
  }

  resize();
  return { resize, draw };
}
