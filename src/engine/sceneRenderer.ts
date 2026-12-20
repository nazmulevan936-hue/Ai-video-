import { resolvePalette } from '../constants/presets';
import { CustomStylePalette, SceneItem } from '../types/studio';

export interface RenderFrameOptions {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  scene: SceneItem;
  sceneTime: number; // seconds elapsed within scene
  sceneDuration: number;
  includeCaptions: boolean;
  mediaSource?: CanvasImageSource | null;
  mediaNaturalWidth?: number;
  mediaNaturalHeight?: number;
  previousFrameCanvas?: HTMLCanvasElement | null;
  safeGuides?: boolean;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, v));
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}

function easeOutCubic(t: number): number {
  const x = clamp(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeInOutQuad(t: number): number {
  const x = clamp(t);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

interface PromptMotifs {
  mountains: boolean;
  ocean: boolean;
  city: boolean;
  forest: boolean;
  desert: boolean;
  space: boolean;
  temple: boolean;
  night: boolean;
  sunset: boolean;
}

function analyzePrompt(prompt: string): PromptMotifs {
  const p = prompt.toLowerCase();
  const mountains = /mountain|andes|peak|ridge|volcano|snow|alps|cliff|canyon|valley|hill/.test(p);
  const ocean = /ocean|sea|water|river|lake|beach|coast|wave|island/.test(p);
  const city = /city|building|street|skyline|tower|urban|town|village|bridge/.test(p);
  const forest = /forest|tree|jungle|wood|pine|nature|meadow|garden/.test(p);
  const desert = /desert|dune|sand|sahara|canyon|arid/.test(p);
  const space = /space|star|planet|galaxy|moon|nebula|orbit|cosmos/.test(p);
  const temple = /ancient|temple|citadel|ruin|castle|pyramid|stone|machu|history/.test(p);
  const night = /night|midnight|dark|moonlight|starry/.test(p);
  const sunset = /sunset|sunrise|dawn|golden|dusk|amber|evening/.test(p);

  const hasAnyScene = mountains || ocean || city || forest || desert || space || temple;
  return {
    mountains: mountains || !hasAnyScene,
    ocean,
    city,
    forest,
    desert,
    space,
    temple,
    night,
    sunset,
  };
}

function computeCameraTransform(scene: SceneItem, progress: number) {
  const { zoom, pan, tilt } = scene.animation;
  const eased = easeInOutQuad(progress);

  let scale = 1.0;
  if (zoom === 'in') scale = 1.0 + eased * 0.16;
  else if (zoom === 'out') scale = 1.18 - eased * 0.18;
  else if (zoom === 'pulse') scale = 1.06 + Math.sin(progress * Math.PI * 2) * 0.06;

  // Ensure enough overscan when panning/tilting so edges never show black gaps
  if (pan !== 'none' || tilt !== 'none') {
    scale = Math.max(scale, 1.16);
  }

  let panX = 0;
  if (pan === 'left') panX = (0.5 - eased) * 0.09;
  else if (pan === 'right') panX = (eased - 0.5) * 0.09;

  let tiltY = 0;
  if (tilt === 'up') tiltY = (0.5 - eased) * 0.08;
  else if (tilt === 'down') tiltY = (eased - 0.5) * 0.08;

  return { scale, panX, tiltY };
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  w: number,
  h: number
) {
  if (!srcW || !srcH) return;
  const imgRatio = srcW / srcH;
  const canvasRatio = w / h;
  let drawW = w;
  let drawH = h;
  let offsetX = 0;
  let offsetY = 0;

  if (imgRatio > canvasRatio) {
    drawH = h;
    drawW = h * imgRatio;
    offsetX = (w - drawW) / 2;
  } else {
    drawW = w;
    drawH = w / imgRatio;
    offsetY = (h - drawH) / 2;
  }
  ctx.drawImage(source, offsetX, offsetY, drawW, drawH);
}

function drawStyleFilterTint(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  style: SceneItem['style'],
  palette: CustomStylePalette,
  hasMedia: boolean
) {
  if (!hasMedia) return;
  ctx.save();
  if (style === 'historical-doc') {
    ctx.fillStyle = 'rgba(130, 88, 38, 0.24)';
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'saturation';
    ctx.fillStyle = 'rgba(128,128,128,0.45)';
    ctx.fillRect(0, 0, w, h);
  } else if (style === 'cinematic-doc') {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, 'rgba(6, 22, 46, 0.24)');
    grad.addColorStop(1, 'rgba(245, 185, 66, 0.14)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else if (style === 'anime') {
    ctx.globalCompositeOperation = 'overlay';
    ctx.fillStyle = 'rgba(232, 111, 81, 0.18)';
    ctx.fillRect(0, 0, w, h);
  } else if (style === 'watercolor') {
    ctx.fillStyle = 'rgba(242, 232, 215, 0.25)';
    ctx.fillRect(0, 0, w, h);
  } else if (style === 'sketch') {
    ctx.globalCompositeOperation = 'color';
    ctx.fillStyle = '#c8beae';
    ctx.fillRect(0, 0, w, h);
  } else if (style === 'pixar-3d') {
    const grad = ctx.createRadialGradient(w * 0.65, h * 0.25, 0, w * 0.5, h * 0.5, w * 0.75);
    grad.addColorStop(0, 'rgba(255, 211, 117, 0.22)');
    grad.addColorStop(1, 'rgba(24, 40, 77, 0.28)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else if (style === '2d-cartoon' || style === '3d-cartoon') {
    ctx.fillStyle = `${palette.accent}18`;
    ctx.fillRect(0, 0, w, h);
  } else if (style === 'isometric-info') {
    ctx.fillStyle = 'rgba(8, 22, 42, 0.42)';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

function drawProceduralLandscape(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: SceneItem,
  palette: CustomStylePalette,
  t: number
) {
  const rand = mulberry32(scene.seed || 1234);
  const motifs = analyzePrompt(scene.visualPrompt);

  // Sky backdrop
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
  skyGrad.addColorStop(0, motifs.night ? '#040711' : palette.skyTop);
  skyGrad.addColorStop(0.65, motifs.sunset ? '#c96f32' : palette.skyBottom);
  skyGrad.addColorStop(1, palette.primary);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  // Celestial sun / moon / warm atmospheric halo
  const sunX = w * (0.28 + rand() * 0.44);
  const sunY = h * (motifs.sunset ? 0.52 : 0.28);
  const sunR = Math.min(w, h) * (motifs.space ? 0.16 : 0.085);

  const halo = ctx.createRadialGradient(sunX, sunY, sunR * 0.2, sunX, sunY, sunR * 5.2);
  halo.addColorStop(0, motifs.night ? 'rgba(220,232,255,0.45)' : `${palette.accent}80`);
  halo.addColorStop(0.35, motifs.night ? 'rgba(130,165,220,0.16)' : `${palette.accent}24`);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  if (motifs.space || motifs.night) {
    for (let i = 0; i < 90; i++) {
      const sx = rand() * w;
      const sy = rand() * h * 0.72;
      const sr = (0.7 + rand() * 1.9) * (w / 1280);
      const twinkle = 0.45 + 0.55 * Math.sin(t * (1.2 + rand() * 2.5) + i);
      ctx.fillStyle = `rgba(255,248,230,${twinkle.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(0.8, sr), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.save();
  if (scene.style === 'watercolor') {
    // Organic watercolor clouds & washes
    for (let i = 0; i < 7; i++) {
      const bx = rand() * w;
      const by = rand() * h * 0.6;
      const br = Math.min(w, h) * (0.14 + rand() * 0.18);
      const wg = ctx.createRadialGradient(bx, by, 0, bx, by, br);
      wg.addColorStop(0, i % 2 === 0 ? `${palette.accent}28` : `${palette.secondary}2a`);
      wg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Sun disk / planet
  ctx.fillStyle = motifs.night ? '#e8eef8' : palette.accent;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
  ctx.fill();
  if (motifs.space) {
    ctx.strokeStyle = `${palette.accent}88`;
    ctx.lineWidth = Math.max(2, h * 0.008);
    ctx.beginPath();
    ctx.ellipse(sunX, sunY, sunR * 1.9, sunR * 0.42, -0.22, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Isometric Grid special scene background
  if (scene.style === 'isometric-info') {
    drawIsometricWorld(ctx, w, h, palette, t, rand);
    return;
  }

  // Volumetric light beams for cinematic/historical/pixar styles
  if (scene.style === 'cinematic-doc' || scene.style === 'historical-doc' || scene.style === 'pixar-3d') {
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const angle = 0.25 + i * 0.22 + Math.sin(t * 0.25 + i) * 0.03;
      ctx.beginPath();
      ctx.moveTo(sunX, sunY);
      ctx.lineTo(sunX + Math.cos(angle) * w * 1.2, sunY + Math.sin(angle) * h * 1.4);
      ctx.lineTo(sunX + Math.cos(angle + 0.08) * w * 1.2, sunY + Math.sin(angle + 0.08) * h * 1.4);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 224, 152, 0.045)';
      ctx.fill();
    }
    ctx.restore();
  }

  // Soft drifting clouds
  ctx.save();
  for (let i = 0; i < 5; i++) {
    const base = rand() * w * 1.3;
    const speed = 8 + i * 4;
    const cx = ((base + t * speed) % (w * 1.4)) - w * 0.2;
    const cy = h * (0.14 + rand() * 0.24);
    const cw = w * (0.14 + rand() * 0.14);
    const ch = h * (0.025 + rand() * 0.025);
    ctx.fillStyle = scene.style === 'sketch' ? 'rgba(90,82,70,0.08)' : 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw, ch, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Multi-layer Mountains / Desert / City / Forest / Ocean
  if (motifs.mountains || motifs.desert) {
    const layers = motifs.desert ? 3 : 4;
    for (let l = 0; l < layers; l++) {
      const ratio = l / (layers - 1);
      const baseY = h * (0.52 + ratio * 0.24);
      const amp = h * (motifs.desert ? 0.08 : 0.22 - ratio * 0.045);
      const layerSeed = mulberry32(scene.seed + l * 991);
      const pts: Array<[number, number]> = [];
      const segments = motifs.desert ? 10 : 12;
      for (let i = 0; i <= segments; i++) {
        const px = (i / segments) * (w + 60) - 30;
        const wave = motifs.desert
          ? Math.sin(i * 0.9 + l * 1.7) * amp * 0.7
          : (Math.abs(Math.sin(i * 1.15 + layerSeed() * 2.5)) * amp * 0.95 + layerSeed() * amp * 0.2);
        pts.push([px, baseY - wave]);
      }

      ctx.beginPath();
      ctx.moveTo(-40, h + 20);
      pts.forEach(([px, py]) => ctx.lineTo(px, py));
      ctx.lineTo(w + 40, h + 20);
      ctx.closePath();

      const shadeGrad = ctx.createLinearGradient(0, baseY - amp, 0, h);
      if (l === 0) {
        shadeGrad.addColorStop(0, palette.secondary);
        shadeGrad.addColorStop(1, palette.primary);
      } else if (l === layers - 1) {
        shadeGrad.addColorStop(0, '#070c17');
        shadeGrad.addColorStop(1, '#04060c');
      } else {
        shadeGrad.addColorStop(0, palette.primary);
        shadeGrad.addColorStop(1, '#0a101d');
      }
      ctx.fillStyle = shadeGrad;
      ctx.fill();

      // Sunlit rim highlight along mountain ridge
      ctx.strokeStyle = scene.style === '2d-cartoon' || scene.style === 'anime' || scene.style === 'sketch'
        ? (scene.style === 'sketch' ? 'rgba(35,32,28,0.65)' : 'rgba(10,14,24,0.8)')
        : `${palette.accent}${l === 0 ? '4a' : l === 1 ? '32' : '1c'}`;
      ctx.lineWidth = palette.outline ? Math.max(2, h * 0.004) : Math.max(1.2, h * 0.0025);
      ctx.beginPath();
      pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
      ctx.stroke();

      // Sketch cross-hatching
      if (scene.style === 'sketch') {
        ctx.save();
        ctx.strokeStyle = 'rgba(40,36,30,0.22)';
        ctx.lineWidth = 1;
        for (let hx = 0; hx < w; hx += Math.max(12, w / 48)) {
          ctx.beginPath();
          ctx.moveTo(hx, baseY + amp * 0.15);
          ctx.lineTo(hx - 24, baseY + amp * 0.9);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Ancient stone citadel silhouette on ridge 1
      if (motifs.temple && l === 1) {
        drawTempleSilhouette(ctx, w * 0.56, baseY - amp * 0.55, Math.min(w, h) * 0.16, palette);
      }
    }
  }

  if (motifs.city) {
    const crand = mulberry32(scene.seed + 505);
    const count = 20;
    const bw = w / count;
    for (let i = 0; i < count; i++) {
      const bh = h * (0.14 + crand() * 0.34);
      const bx = i * bw;
      const by = h - bh;
      ctx.fillStyle = i % 2 === 0 ? '#091020' : palette.primary;
      ctx.fillRect(bx, by, bw - 2, bh);
      // Warm lit windows
      ctx.fillStyle = `${palette.accent}90`;
      const cols = 3;
      const rows = Math.floor(bh / (h * 0.04));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (crand() > 0.62) {
            ctx.fillRect(bx + (c + 0.3) * (bw / cols), by + 10 + r * (h * 0.036), bw * 0.14, h * 0.015);
          }
        }
      }
    }
  }

  if (motifs.forest) {
    const trand = mulberry32(scene.seed + 303);
    for (let i = 0; i < 24; i++) {
      const tx = trand() * w;
      const th = h * (0.12 + trand() * 0.18);
      const tw = th * 0.42;
      const base = h * (0.86 + trand() * 0.16);
      ctx.fillStyle = i % 2 === 0 ? '#071117' : palette.primary;
      ctx.beginPath();
      ctx.moveTo(tx, base - th);
      ctx.lineTo(tx - tw / 2, base);
      ctx.lineTo(tx + tw / 2, base);
      ctx.closePath();
      ctx.fill();
    }
  }

  if (motifs.ocean) {
    const waterTop = h * 0.68;
    const wg = ctx.createLinearGradient(0, waterTop, 0, h);
    wg.addColorStop(0, '#0f2947');
    wg.addColorStop(1, '#050b16');
    ctx.fillStyle = wg;
    ctx.fillRect(0, waterTop, w, h - waterTop);
    ctx.strokeStyle = `${palette.accent}55`;
    ctx.lineWidth = Math.max(1, h * 0.003);
    for (let i = 0; i < 12; i++) {
      const wy = waterTop + (i / 12) * (h - waterTop);
      const waveLen = w * (0.1 + (i % 3) * 0.06);
      const wx = ((sunX - waveLen / 2) + Math.sin(t * 1.4 + i) * w * 0.04);
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx + waveLen, wy);
      ctx.stroke();
    }
  }

  // Stylized bokeh circles for Pixar / 3D Cartoon
  if (scene.style === 'pixar-3d' || scene.style === '3d-cartoon') {
    ctx.save();
    for (let i = 0; i < 12; i++) {
      const bx = ((rand() * w) + t * (6 + i * 2)) % w;
      const by = h * (0.2 + rand() * 0.65);
      const br = Math.min(w, h) * (0.02 + rand() * 0.05);
      ctx.fillStyle = `${palette.accent}${Math.floor((0.06 + rand() * 0.09) * 255).toString(16).padStart(2, '0')}`;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawTempleSilhouette(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  palette: CustomStylePalette
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#0c1322';
  for (let tier = 0; tier < 3; tier++) {
    const tw = size * (1.2 - tier * 0.3);
    const th = size * 0.18;
    ctx.fillRect(-tw / 2, tier * -th, tw, th + 2);
    ctx.strokeStyle = `${palette.accent}44`;
    ctx.lineWidth = 1.2;
    ctx.strokeRect(-tw / 2, tier * -th, tw, th + 2);
  }
  ctx.fillRect(-size * 0.14, -size * 0.72, size * 0.28, size * 0.2);
  ctx.restore();
}

function drawIsometricWorld(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  palette: CustomStylePalette,
  t: number,
  rand: () => number
) {
  ctx.save();
  // Isometric floor grid
  ctx.strokeStyle = 'rgba(100, 155, 220, 0.14)';
  ctx.lineWidth = Math.max(1, h * 0.0018);
  const step = Math.min(w, h) * 0.09;
  for (let i = -20; i < 20; i++) {
    ctx.beginPath();
    ctx.moveTo(w / 2 + i * step, h * 0.2);
    ctx.lineTo(w / 2 + i * step + h, h * 0.2 + h * 0.58);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(w / 2 + i * step, h * 0.2);
    ctx.lineTo(w / 2 + i * step - h, h * 0.2 + h * 0.58);
    ctx.stroke();
  }

  // Animated extruded bars / infographic blocks
  const count = 7;
  for (let i = 0; i < count; i++) {
    const cx = w * 0.22 + i * (w * 0.092);
    const maxBh = h * (0.14 + rand() * 0.3);
    const pulse = 0.85 + 0.15 * Math.sin(t * 2 + i * 0.8);
    const bh = maxBh * pulse;
    const bw = Math.min(w, h) * 0.05;
    const baseY = h * 0.78 - (i % 2) * h * 0.04;

    // Top diamond
    ctx.fillStyle = i === 3 ? palette.accent : '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(cx, baseY - bh - bw * 0.45);
    ctx.lineTo(cx + bw, baseY - bh);
    ctx.lineTo(cx, baseY - bh + bw * 0.45);
    ctx.lineTo(cx - bw, baseY - bh);
    ctx.closePath();
    ctx.fill();

    // Left face
    ctx.fillStyle = i === 3 ? '#c98a1c' : '#1b496e';
    ctx.beginPath();
    ctx.moveTo(cx - bw, baseY - bh);
    ctx.lineTo(cx, baseY - bh + bw * 0.45);
    ctx.lineTo(cx, baseY + bw * 0.45);
    ctx.lineTo(cx - bw, baseY);
    ctx.closePath();
    ctx.fill();

    // Right face
    ctx.fillStyle = i === 3 ? '#9a5f12' : '#112f4a';
    ctx.beginPath();
    ctx.moveTo(cx + bw, baseY - bh);
    ctx.lineTo(cx, baseY - bh + bw * 0.45);
    ctx.lineTo(cx, baseY + bw * 0.45);
    ctx.lineTo(cx + bw, baseY);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawCharacterAndWalk(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: SceneItem,
  palette: CustomStylePalette,
  t: number,
  progress: number
) {
  const { character, walking } = scene.animation;
  if (character === 'none' && walking === 'none') return;

  const isWalking = walking !== 'none';
  let x = w * 0.5;
  let dir = 1;
  if (walking === 'left-to-right') {
    x = w * (0.12 + progress * 0.76);
    dir = 1;
  } else if (walking === 'right-to-left') {
    x = w * (0.88 - progress * 0.76);
    dir = -1;
  }

  const baseScale = Math.min(w, h) * 0.0022;
  const bob = isWalking ? Math.abs(Math.sin(t * 7.5)) * 10 * baseScale : Math.sin(t * 2.4) * 3 * baseScale;
  const groundY = h * 0.84;

  ctx.save();
  ctx.translate(x, groundY - bob);
  ctx.scale(dir * baseScale, baseScale);

  // Soft ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, bob + 4, 24, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  const stride = isWalking ? Math.sin(t * 7.5) * 0.55 : 0;
  const waveAngle = character === 'wave' ? -2.2 + Math.sin(t * 6.5) * 0.45 : character === 'present' ? -0.9 : 0.15;

  const strokeColor = palette.outline ? '#0b101b' : 'transparent';
  const fillBody = scene.style === 'cinematic-doc' || scene.style === 'historical-doc' ? '#1a2538' : palette.accent;
  const fillLeg = '#0d1526';
  const fillSkin = scene.style === '2d-cartoon' || scene.style === '3d-cartoon' ? '#f1c27d' : '#dfb08c';

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Legs
  const drawLimb = (ox: number, oy: number, len: number, angle: number, width: number, color: string) => {
    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(angle);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, len);
    ctx.stroke();
    ctx.restore();
  };

  drawLimb(-6, -42, 42, -stride, 9, fillLeg);
  drawLimb(6, -42, 42, stride, 9, fillLeg);

  // Coat / Torso
  ctx.fillStyle = fillBody;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 2.5;
  roundRectPath(ctx, -16, -88, 32, 50, 9);
  ctx.fill();
  if (palette.outline) ctx.stroke();

  // Scarf accent
  ctx.fillStyle = '#ea7c1e';
  roundRectPath(ctx, -14, -88, 28, 9, 4);
  ctx.fill();

  // Arms
  drawLimb(-15, -80, 32, isWalking ? stride * 0.8 : 0.18, 7, fillBody);
  drawLimb(15, -80, 32, character === 'wave' || character === 'present' ? waveAngle : -stride * 0.8, 7, fillBody);

  // Head
  ctx.fillStyle = fillSkin;
  ctx.beginPath();
  ctx.arc(0, -106, 15, 0, Math.PI * 2);
  ctx.fill();
  if (palette.outline) ctx.stroke();

  // Stylized hat / hair rim
  ctx.fillStyle = '#121926';
  ctx.beginPath();
  ctx.arc(0, -110, 15, Math.PI, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawObjectMotion(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: SceneItem,
  palette: CustomStylePalette,
  t: number,
  progress: number
) {
  const mode = scene.animation.objectMotion;
  if (mode === 'none') return;

  ctx.save();
  if (mode === 'birds') {
    for (let i = 0; i < 4; i++) {
      const bx = ((w * (0.05 + i * 0.11)) + progress * w * (0.55 + i * 0.08)) % (w * 1.15) - w * 0.08;
      const by = h * (0.22 + i * 0.045) + Math.sin(t * 2.2 + i * 1.3) * h * 0.02;
      const span = Math.min(w, h) * (0.026 - i * 0.002);
      const flap = Math.sin(t * 5.8 + i * 1.8) * span * 0.52;
      ctx.strokeStyle = scene.style === 'sketch' ? '#1f1d1a' : '#090e1a';
      ctx.lineWidth = Math.max(1.8, span * 0.12);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx - span, by - flap);
      ctx.quadraticCurveTo(bx - span * 0.4, by - span * 0.25, bx, by);
      ctx.quadraticCurveTo(bx + span * 0.4, by - span * 0.25, bx + span, by - flap);
      ctx.stroke();
    }
  } else if (mode === 'orbit') {
    const cx = w * 0.5;
    const cy = h * 0.45;
    const rx = Math.min(w, h) * 0.28;
    const ry = rx * 0.38;
    ctx.strokeStyle = `${palette.accent}44`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, -0.15, 0, Math.PI * 2);
    ctx.stroke();

    const angle = t * 1.1;
    const ox = cx + Math.cos(angle) * rx;
    const oy = cy + Math.sin(angle) * ry;
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(ox, oy, Math.min(w, h) * 0.018, 0, Math.PI * 2);
    ctx.fill();
  } else if (mode === 'float') {
    for (let i = 0; i < 5; i++) {
      const fx = w * (0.18 + i * 0.16);
      const fy = h * (0.34 + (i % 2) * 0.14) + Math.sin(t * 1.7 + i) * h * 0.035;
      const r = Math.min(w, h) * (0.016 + (i % 3) * 0.008);
      ctx.fillStyle = `${palette.accent}cc`;
      ctx.strokeStyle = '#ffffff44';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(fx, fy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (mode === 'cross') {
    const x = -w * 0.1 + progress * w * 1.2;
    const y = h * 0.36;
    const len = Math.min(w, h) * 0.14;
    const grad = ctx.createLinearGradient(x - len, y, x, y);
    grad.addColorStop(0, 'rgba(245,185,66,0)');
    grad.addColorStop(1, palette.accent);
    ctx.strokeStyle = grad;
    ctx.lineWidth = Math.max(2, h * 0.006);
    ctx.beginPath();
    ctx.moveTo(x - len, y);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.fillStyle = '#fff8e0';
    ctx.beginPath();
    ctx.arc(x, y, Math.max(3, h * 0.008), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawMapAnimation(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: SceneItem,
  palette: CustomStylePalette,
  t: number,
  progress: number
) {
  const mode = scene.animation.mapAnimation;
  if (mode === 'none') return;

  ctx.save();
  if (mode === 'route-draw') {
    const points: Array<[number, number]> = [
      [w * 0.16, h * 0.66],
      [w * 0.34, h * 0.56],
      [w * 0.52, h * 0.44],
      [w * 0.68, h * 0.48],
      [w * 0.84, h * 0.32],
    ];
    // Subtle dark panel backing for legibility
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = Math.max(2, h * 0.003);
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    points.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.stroke();
    ctx.setLineDash([]);

    // Active gold route reveal
    const totalSegs = points.length - 1;
    const drawPos = clamp(progress * 1.15) * totalSegs;
    const whole = Math.floor(drawPos);
    const frac = drawPos - whole;
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = Math.max(3, h * 0.006);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i <= whole; i++) {
      ctx.lineTo(points[i][0], points[i][1]);
    }
    if (whole < totalSegs) {
      const [ax, ay] = points[whole];
      const [bx, by] = points[whole + 1];
      ctx.lineTo(ax + (bx - ax) * frac, ay + (by - ay) * frac);
    }
    ctx.stroke();

    // Waypoint pins
    points.forEach(([px, py], i) => {
      if (i <= whole + 0.15) {
        ctx.fillStyle = '#060911';
        ctx.strokeStyle = palette.accent;
        ctx.lineWidth = Math.max(2, h * 0.004);
        ctx.beginPath();
        ctx.arc(px, py, Math.max(6, h * 0.012), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    });
  } else if (mode === 'radar-ping') {
    const cx = w * 0.5;
    const cy = h * 0.5;
    const maxR = Math.min(w, h) * 0.36;
    for (let i = 0; i < 3; i++) {
      const p = (t * 0.45 + i * 0.33) % 1;
      ctx.strokeStyle = `${palette.accent}${Math.floor((1 - p) * 180).toString(16).padStart(2, '0')}`;
      ctx.lineWidth = Math.max(1.5, h * 0.004);
      ctx.beginPath();
      ctx.arc(cx, cy, p * maxR, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(4, h * 0.01), 0, Math.PI * 2);
    ctx.fill();
  } else if (mode === 'globe-grid') {
    const cx = w * 0.78;
    const cy = h * 0.32;
    const r = Math.min(w, h) * 0.16;
    ctx.fillStyle = 'rgba(6, 12, 24, 0.55)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `${palette.accent}90`;
    ctx.lineWidth = Math.max(1.5, h * 0.0025);
    ctx.stroke();
    // Rotating latitude/longitude curves
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.ellipse(cx, cy + i * r * 0.28, Math.sqrt(Math.max(0, r * r - Math.pow(i * r * 0.28, 2))), r * 0.08, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `${palette.accent}42`;
      ctx.stroke();
    }
    for (let i = 0; i < 4; i++) {
      const phase = ((t * 0.35 + i * 0.25) % 1) * Math.PI;
      ctx.beginPath();
      ctx.ellipse(cx, cy, Math.abs(Math.cos(phase)) * r, r, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `${palette.accent}52`;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawParticles(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: SceneItem,
  t: number
) {
  const mode = scene.animation.particles;
  if (mode === 'none') return;

  const rand = mulberry32(scene.seed + 77);
  ctx.save();

  if (mode === 'dust') {
    for (let i = 0; i < 42; i++) {
      const x = ((rand() * w) + Math.sin(t * 0.5 + i) * 28 + w) % w;
      const y = ((rand() * h) - t * (12 + rand() * 14) + h * 10) % h;
      const r = (1.2 + rand() * 2.4) * (w / 1280);
      ctx.fillStyle = `rgba(252, 211, 120, ${(0.22 + rand() * 0.45).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1, r), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (mode === 'snow') {
    for (let i = 0; i < 65; i++) {
      const speed = 35 + rand() * 55;
      const x = ((rand() * w) + Math.sin(t + i) * 24 + w) % w;
      const y = ((rand() * h) + t * speed) % h;
      const r = (1.5 + rand() * 2.8) * (w / 1280);
      ctx.fillStyle = `rgba(240, 246, 255, ${(0.4 + rand() * 0.5).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.1, r), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (mode === 'rain') {
    ctx.strokeStyle = 'rgba(180, 210, 245, 0.36)';
    ctx.lineWidth = Math.max(1, w / 1280);
    for (let i = 0; i < 75; i++) {
      const speed = 320 + rand() * 220;
      const x = ((rand() * w) - t * 65 + w * 20) % w;
      const y = ((rand() * h) + t * speed) % h;
      const len = h * 0.045;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 6, y + len);
      ctx.stroke();
    }
  } else if (mode === 'embers') {
    for (let i = 0; i < 40; i++) {
      const x = ((rand() * w) + Math.sin(t * 1.8 + i) * 32 + w) % w;
      const y = ((rand() * h) - t * (45 + rand() * 45) + h * 20) % h;
      const r = (1.4 + rand() * 2.8) * (w / 1280);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 160, 48, 0.78)' : 'rgba(255, 224, 122, 0.72)';
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.2, r), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (mode === 'stars') {
    for (let i = 0; i < 65; i++) {
      const x = rand() * w;
      const y = rand() * h * 0.75;
      const alpha = 0.25 + 0.75 * Math.abs(Math.sin(t * (1.5 + rand() * 2) + i));
      const r = (1 + rand() * 2) * (w / 1280);
      ctx.fillStyle = `rgba(255, 250, 232, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0.8, r), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (mode === 'mist') {
    for (let i = 0; i < 8; i++) {
      const mx = ((rand() * w * 1.5) + t * (14 + i * 3)) % (w * 1.5) - w * 0.25;
      const my = h * (0.55 + (i % 4) * 0.11);
      const mr = w * (0.18 + rand() * 0.16);
      const mg = ctx.createRadialGradient(mx, my, 0, mx, my, mr);
      mg.addColorStop(0, 'rgba(218, 230, 246, 0.13)');
      mg.addColorStop(1, 'rgba(218, 230, 246, 0)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.ellipse(mx, my, mr, mr * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawAnimatedTitle(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: SceneItem,
  palette: CustomStylePalette,
  t: number
) {
  const mode = scene.animation.animatedText;
  const text = scene.animation.titleText.trim();
  if (mode === 'none' || !text) return;

  const intro = easeOutCubic(clamp(t / 1.1));
  const outro = clamp((scene.duration - t) / 0.8);
  const alpha = Math.min(intro, outro);
  if (alpha <= 0.01) return;

  const fontSize = Math.round(Math.min(w, h) * (w < h ? 0.058 : 0.068));
  ctx.save();
  ctx.font = `700 ${fontSize}px "Outfit", "Noto Sans Bengali", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let display = text;
  let tx = w * 0.5;
  let ty = h * 0.22;
  let scale = 1;

  if (mode === 'fade-up') {
    ty = h * 0.22 + (1 - intro) * fontSize * 0.55;
  } else if (mode === 'typewriter') {
    const count = Math.max(1, Math.floor(clamp(t / 1.8) * text.length));
    display = text.slice(0, count);
  } else if (mode === 'slide') {
    tx = w * 0.5 - (1 - intro) * w * 0.18;
  } else if (mode === 'zoom') {
    scale = 0.84 + intro * 0.16;
  }

  ctx.globalAlpha = alpha;
  ctx.translate(tx, ty);
  ctx.scale(scale, scale);

  // Subtle shadow backing for crisp contrast over bright skies
  ctx.shadowColor = 'rgba(0,0,0,0.68)';
  ctx.shadowBlur = fontSize * 0.35;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(display, 0, 0, w * 0.88);

  // Delicate gold underline rule beneath title
  ctx.shadowBlur = 0;
  ctx.fillStyle = palette.accent;
  const lineW = Math.min(w * 0.26, ctx.measureText(display).width * 0.48) * intro;
  ctx.fillRect(-lineW / 2, fontSize * 0.72, lineW, Math.max(2, fontSize * 0.06));
  ctx.restore();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const next = `${current} ${words[i]}`;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function drawCaptions(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: SceneItem,
  t: number,
  duration: number
) {
  const script = scene.voiceover.trim();
  if (!script) return;

  const words = script.split(/\s+/);
  const progress = clamp(t / Math.max(0.1, duration));
  // Display concise sliding caption window (~12 words on landscape, ~8 words on portrait)
  const windowSize = w < h ? 8 : 13;
  const activeWordIdx = Math.min(words.length - 1, Math.floor(progress * words.length));
  const chunkIndex = Math.floor(activeWordIdx / windowSize);
  const start = chunkIndex * windowSize;
  const slice = words.slice(start, start + windowSize).join(' ');

  const fontSize = Math.round(Math.min(w, h) * (w < h ? 0.036 : 0.034));
  ctx.save();
  ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", "Noto Sans Bengali", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const maxLineWidth = w * 0.84;
  const lines = wrapText(ctx, slice, maxLineWidth).slice(0, 2);
  const lineHeight = fontSize * 1.38;
  const blockHeight = lines.length * lineHeight;
  const padX = fontSize * 0.72;
  const padY = fontSize * 0.36;

  let maxMeasured = 0;
  for (const l of lines) maxMeasured = Math.max(maxMeasured, ctx.measureText(l).width);
  const boxW = maxMeasured + padX * 2;
  const boxH = blockHeight + padY * 2;
  const bottomOffset = scene.style === 'cinematic-doc' || scene.style === 'historical-doc' ? h * 0.13 : h * 0.085;
  const boxX = (w - boxW) / 2;
  const boxY = h - bottomOffset - boxH;

  ctx.fillStyle = 'rgba(6, 9, 17, 0.78)';
  roundRectPath(ctx, boxX, boxY, boxW, boxH, Math.max(6, fontSize * 0.32));
  ctx.fill();

  ctx.fillStyle = '#f8fafc';
  lines.forEach((line, idx) => {
    const ly = boxY + padY + lineHeight * (idx + 0.5);
    ctx.fillText(line, w / 2, ly);
  });
  ctx.restore();
}

function drawGrainAndVignette(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  palette: CustomStylePalette,
  sceneTime: number
) {
  if (palette.vignette > 0.02) {
    const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.32, w / 2, h / 2, Math.max(w, h) * 0.74);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, `rgba(0,0,0,${clamp(palette.vignette, 0, 0.85).toFixed(2)})`);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);
  }

  if (palette.grain > 0.02) {
    ctx.save();
    const gRand = mulberry32(Math.floor(sceneTime * 16) + 99);
    const specks = Math.min(260, Math.floor((w * h) / 4800) * palette.grain * 2.4);
    ctx.fillStyle = `rgba(255,248,230,${clamp(palette.grain * 0.25, 0.02, 0.14).toFixed(3)})`;
    for (let i = 0; i < specks; i++) {
      ctx.fillRect(gRand() * w, gRand() * h, 2, 2);
    }
    ctx.restore();
  }

  if (palette.letterbox && w > h) {
    const barH = h * 0.085;
    ctx.fillStyle = '#03050a';
    ctx.fillRect(0, 0, w, barH);
    ctx.fillRect(0, h - barH, w, barH);
  }
}

function drawTransitionOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: SceneItem,
  t: number,
  prevCanvas?: HTMLCanvasElement | null
) {
  const { transitionIn, transitionDuration } = scene.animation;
  const dur = Math.max(0.2, transitionDuration || 0.7);
  if (transitionIn === 'cut' || t >= dur) return;

  const p = clamp(t / dur);
  const eased = easeOutCubic(p);

  ctx.save();
  if (transitionIn === 'fade') {
    ctx.fillStyle = `rgba(6, 9, 17, ${(1 - eased).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
  } else if (transitionIn === 'dissolve') {
    if (prevCanvas) {
      ctx.globalAlpha = 1 - eased;
      ctx.drawImage(prevCanvas, 0, 0, w, h);
    } else {
      ctx.fillStyle = `rgba(6, 9, 17, ${(1 - eased).toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }
  } else if (transitionIn === 'wipe-left') {
    const wipeX = w * eased;
    if (prevCanvas) {
      ctx.drawImage(prevCanvas, wipeX, 0, w - wipeX, h, wipeX, 0, w - wipeX, h);
    } else {
      ctx.fillStyle = '#060911';
      ctx.fillRect(wipeX, 0, w - wipeX, h);
    }
    ctx.fillStyle = 'rgba(245, 185, 66, 0.65)';
    ctx.fillRect(wipeX - 2, 0, 4, h);
  } else if (transitionIn === 'iris') {
    const maxR = Math.sqrt(w * w + h * h) * 0.55;
    const r = maxR * eased;
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.arc(w / 2, h / 2, Math.max(1, r), 0, Math.PI * 2, true);
    ctx.fillStyle = '#060911';
    ctx.fill();
  } else if (transitionIn === 'zoom-blur') {
    ctx.fillStyle = `rgba(6, 9, 17, ${((1 - eased) * 0.65).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

function drawSafeGuides(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.save();
  ctx.strokeStyle = 'rgba(245, 185, 66, 0.35)';
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 6]);
  ctx.strokeRect(w * 0.05, h * 0.05, w * 0.9, h * 0.9);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.strokeRect(w * 0.1, h * 0.1, w * 0.8, h * 0.8);
  ctx.restore();
}

export function renderSceneFrame(opts: RenderFrameOptions): void {
  const {
    ctx,
    width: w,
    height: h,
    scene,
    sceneTime,
    sceneDuration,
    includeCaptions,
    mediaSource,
    mediaNaturalWidth,
    mediaNaturalHeight,
    previousFrameCanvas,
    safeGuides,
  } = opts;

  const dur = Math.max(0.5, sceneDuration);
  const t = clamp(sceneTime, 0, dur);
  const progress = t / dur;
  const palette = resolvePalette(scene);

  ctx.save();
  ctx.fillStyle = '#060911';
  ctx.fillRect(0, 0, w, h);

  // Camera zoom / pan / tilt applied cleanly around scene content
  const cam = computeCameraTransform(scene, progress);
  ctx.save();
  ctx.translate(w / 2 + cam.panX * w, h / 2 + cam.tiltY * h);
  ctx.scale(cam.scale, cam.scale);
  ctx.translate(-w / 2, -h / 2);

  const hasMedia = Boolean(mediaSource && mediaNaturalWidth && mediaNaturalHeight);
  if (hasMedia && mediaSource) {
    drawCoverImage(ctx, mediaSource, mediaNaturalWidth!, mediaNaturalHeight!, w, h);
    drawStyleFilterTint(ctx, w, h, scene.style, palette, true);
  } else {
    drawProceduralLandscape(ctx, w, h, scene, palette, t);
  }

  // Animated overlays integrated into camera world
  drawCharacterAndWalk(ctx, w, h, scene, palette, t, progress);
  drawObjectMotion(ctx, w, h, scene, palette, t, progress);
  ctx.restore();

  // Screen-space layers
  drawMapAnimation(ctx, w, h, scene, palette, t, progress);
  drawParticles(ctx, w, h, scene, t);
  drawGrainAndVignette(ctx, w, h, palette, t);
  drawAnimatedTitle(ctx, w, h, scene, palette, t);

  if (includeCaptions && scene.showCaptions) {
    drawCaptions(ctx, w, h, scene, t, dur);
  }

  drawTransitionOverlay(ctx, w, h, scene, t, previousFrameCanvas);

  if (safeGuides) {
    drawSafeGuides(ctx, w, h);
  }

  ctx.restore();
}
