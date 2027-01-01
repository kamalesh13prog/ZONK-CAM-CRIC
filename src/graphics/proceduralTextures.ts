import * as THREE from 'three';
import type { TimeOfDayPreset } from '@/core/types';

/** Deterministic PRNG for repeatable, artifact-free procedural textures. */
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

export function valueNoise2D(x: number, y: number, seed = 42): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smoothstep(x - ix);
  const fy = smoothstep(y - iy);

  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);

  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

export function fbm2D(x: number, y: number, octaves = 4, seed = 42): number {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let maxAmp = 0;
  for (let i = 0; i < octaves; i++) {
    value += valueNoise2D(x * frequency, y * frequency, seed + i * 31) * amplitude;
    maxAmp += amplitude;
    amplitude *= 0.5;
    frequency *= 2.02;
  }
  return value / maxAmp;
}

export interface OutfieldTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
}

/**
 * Generates high-detail oval outfield PBR textures:
 * - Mown cross-hatch stripes radiating cleanly across the field
 * - Organic FBM colour variation mimicking lush & slightly drier turf zones
 * - Subtle wear around the inner circle and subtle perimeter darkening (AO)
 */
export function createOutfieldTextures(): OutfieldTextureSet {
  const size = 1024;
  const albedoCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  const aoCanvas = document.createElement('canvas');

  for (const c of [albedoCanvas, bumpCanvas, roughCanvas, aoCanvas]) {
    c.width = size;
    c.height = size;
  }

  const aCtx = albedoCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');
  const oCtx = aoCanvas.getContext('2d');

  if (aCtx && bCtx && rCtx && oCtx) {
    const aImg = aCtx.createImageData(size, size);
    const bImg = bCtx.createImageData(size, size);
    const rImg = rCtx.createImageData(size, size);
    const oImg = oCtx.createImageData(size, size);
    const rand = createSeededRandom(2027);

    const stripes = 22;
    const rings = 14;

    for (let y = 0; y < size; y++) {
      const ny = y / size - 0.5;
      for (let x = 0; x < size; x++) {
        const nx = x / size - 0.5;
        const dist = Math.sqrt(nx * nx + ny * ny) * 2; // 0 center -> 1 rim

        // Classic straight international mowing stripes + subtle concentric ring pattern
        const stripeWave = Math.floor((x / size) * stripes) % 2 === 0 ? 1 : -1;
        const ringWave = Math.floor(dist * rings) % 2 === 0 ? 0.35 : -0.35;
        const mowFactor = stripeWave * 0.65 + ringWave * 0.35;

        // Organic FBM turf variation
        const macro = fbm2D(nx * 6 + 10, ny * 6 + 10, 4, 17);
        const micro = valueNoise2D(nx * 70 + 30, ny * 70 + 30, 99);
        const speckle = (rand() - 0.5) * 0.08;

        // Rich realistic emerald-olive cricket turf
        let r = 42 + mowFactor * 7 + (macro - 0.5) * 24 + (micro - 0.5) * 14 + speckle * 30;
        let g = 112 + mowFactor * 16 + (macro - 0.5) * 30 + (micro - 0.5) * 20 + speckle * 36;
        let b = 38 + mowFactor * 5 + (macro - 0.5) * 12 + (micro - 0.5) * 10 + speckle * 18;

        // Slight yellowing / dryness near very outer perimeter & track apron
        if (dist > 0.88) {
          const edge = Math.min(1, (dist - 0.88) / 0.12);
          r = r * (1 - edge * 0.25) + 86 * (edge * 0.25);
          g = g * (1 - edge * 0.22) + 104 * (edge * 0.22);
          b = b * (1 - edge * 0.18) + 52 * (edge * 0.18);
        }

        const idx = (y * size + x) * 4;
        aImg.data[idx] = Math.max(0, Math.min(255, r));
        aImg.data[idx + 1] = Math.max(0, Math.min(255, g));
        aImg.data[idx + 2] = Math.max(0, Math.min(255, b));
        aImg.data[idx + 3] = 255;

        const bumpVal = Math.max(0, Math.min(255, 128 + (micro - 0.5) * 110 + mowFactor * 22 + speckle * 80));
        bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bumpVal;
        bImg.data[idx + 3] = 255;

        const roughVal = Math.max(150, Math.min(248, 208 - mowFactor * 18 + (macro - 0.5) * 28 + (micro - 0.5) * 16));
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = roughVal;
        rImg.data[idx + 3] = 255;

        // Gentle AO darkening near stadium perimeter wall
        const aoFactor = dist > 0.78 ? 1 - Math.min(1, (dist - 0.78) / 0.22) * 0.34 : 1.0;
        const aoVal = Math.max(120, Math.min(255, Math.round(aoFactor * (238 + (micro - 0.5) * 22))));
        oImg.data[idx] = oImg.data[idx + 1] = oImg.data[idx + 2] = aoVal;
        oImg.data[idx + 3] = 255;
      }
    }

    aCtx.putImageData(aImg, 0, 0);
    bCtx.putImageData(bImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
    oCtx.putImageData(oImg, 0, 0);
  }

  const configure = (canvas: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = 8;
    return tex;
  };

  return {
    map: configure(albedoCanvas, true),
    bumpMap: configure(bumpCanvas, false),
    roughnessMap: configure(roughCanvas, false),
    aoMap: configure(aoCanvas, false),
  };
}

export interface PitchTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  displacementMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

/**
 * Generates a realistic 22-yard cricket pitch with rolled soil variation,
 * green grass remnants on edges, bowler landing footmarks, good-length scuffing,
 * subtle drying cracks, and crisp regulation white crease lines.
 */
export function createPitchTextures(): PitchTextureSet {
  const width = 512;
  const height = 1024;
  const aCanvas = document.createElement('canvas');
  const bCanvas = document.createElement('canvas');
  const dCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');

  for (const c of [aCanvas, bCanvas, dCanvas, rCanvas]) {
    c.width = width;
    c.height = height;
  }

  const aCtx = aCanvas.getContext('2d');
  const bCtx = bCanvas.getContext('2d');
  const dCtx = dCanvas.getContext('2d');
  const rCtx = rCanvas.getContext('2d');

  if (aCtx && bCtx && dCtx && rCtx) {
    const aImg = aCtx.createImageData(width, height);
    const bImg = bCtx.createImageData(width, height);
    const dImg = dCtx.createImageData(width, height);
    const rImg = rCtx.createImageData(width, height);

    const stumpTopY = 0.11;
    const stumpBotY = 0.89;

    for (let y = 0; y < height; y++) {
      const v = y / height;
      for (let x = 0; x < width; x++) {
        const u = x / width;
        const centerDistX = Math.abs(u - 0.5) * 2; // 0 middle -> 1 edge

        const macro = fbm2D(u * 5 + 3, v * 12 + 7, 4, 303);
        const grain = valueNoise2D(u * 60, v * 120, 505);

        // Base warm rolled clay-tan
        let r = 198 + (macro - 0.5) * 28 + (grain - 0.5) * 14;
        let g = 176 + (macro - 0.5) * 24 + (grain - 0.5) * 12;
        let b = 132 + (macro - 0.5) * 20 + (grain - 0.5) * 10;
        let heightVal = 138 + (macro - 0.5) * 28 + (grain - 0.5) * 22;
        let roughVal = 228 + (grain - 0.5) * 18;

        // Subtle live grass tint along outer edges of strip
        const edgeGrass = Math.max(0, (centerDistX - 0.72) / 0.28);
        if (edgeGrass > 0) {
          const tint = edgeGrass * (0.35 + macro * 0.35);
          r = r * (1 - tint) + 108 * tint;
          g = g * (1 - tint) + 140 * tint;
          b = b * (1 - tint) + 84 * tint;
        }

        // Bowler footmark & good-length rough wear patches at both ends
        const patchTop = Math.exp(-(((u - 0.38) / 0.16) ** 2 + ((v - (stumpTopY + 0.085)) / 0.045) ** 2));
        const patchTopR = Math.exp(-(((u - 0.62) / 0.16) ** 2 + ((v - (stumpTopY + 0.085)) / 0.045) ** 2));
        const patchBot = Math.exp(-(((u - 0.38) / 0.16) ** 2 + ((v - (stumpBotY - 0.085)) / 0.045) ** 2));
        const patchBotR = Math.exp(-(((u - 0.62) / 0.16) ** 2 + ((v - (stumpBotY - 0.085)) / 0.045) ** 2));
        const goodLenTop = Math.exp(-(((u - 0.5) / 0.24) ** 2 + ((v - 0.28) / 0.06) ** 2)) * 0.55;
        const goodLenBot = Math.exp(-(((u - 0.5) / 0.24) ** 2 + ((v - 0.72) / 0.06) ** 2)) * 0.55;

        const wear = Math.min(1, (patchTop + patchTopR + patchBot + patchBotR) * 0.8 + goodLenTop + goodLenBot);
        if (wear > 0.05) {
          r -= wear * 34;
          g -= wear * 36;
          b -= wear * 30;
          heightVal -= wear * 46;
          roughVal = Math.min(255, roughVal + wear * 24);
        }

        // Fine rolling streak lines
        const streak = valueNoise2D(u * 140, v * 10, 777) - 0.5;
        r += streak * 10;
        g += streak * 9;
        b += streak * 7;

        const idx = (y * width + x) * 4;
        aImg.data[idx] = Math.max(0, Math.min(255, r));
        aImg.data[idx + 1] = Math.max(0, Math.min(255, g));
        aImg.data[idx + 2] = Math.max(0, Math.min(255, b));
        aImg.data[idx + 3] = 255;

        const bh = Math.max(0, Math.min(255, heightVal + streak * 24));
        bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bh;
        bImg.data[idx + 3] = 255;

        dImg.data[idx] = dImg.data[idx + 1] = dImg.data[idx + 2] = Math.max(0, Math.min(255, heightVal));
        dImg.data[idx + 3] = 255;

        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = Math.max(160, Math.min(255, roughVal));
        rImg.data[idx + 3] = 255;
      }
    }

    aCtx.putImageData(aImg, 0, 0);
    bCtx.putImageData(bImg, 0, 0);
    dCtx.putImageData(dImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);

    // Subtle drying cracks
    const rand = createSeededRandom(9001);
    aCtx.strokeStyle = 'rgba(110, 90, 62, 0.35)';
    aCtx.lineWidth = 1.1;
    bCtx.strokeStyle = 'rgba(40, 40, 40, 0.55)';
    bCtx.lineWidth = 1.4;
    for (let i = 0; i < 65; i++) {
      let cx = width * (0.18 + rand() * 0.64);
      let cy = height * (0.14 + rand() * 0.72);
      aCtx.beginPath();
      bCtx.beginPath();
      aCtx.moveTo(cx, cy);
      bCtx.moveTo(cx, cy);
      for (let s = 0; s < 5; s++) {
        cx += (rand() - 0.5) * 18;
        cy += (rand() - 0.5) * 26;
        aCtx.lineTo(cx, cy);
        bCtx.lineTo(cx, cy);
      }
      aCtx.stroke();
      bCtx.stroke();
    }

    // Crisp regulation white creases
    aCtx.fillStyle = 'rgba(248, 250, 252, 0.94)';
    const drawCreaseSet = (stumpY: number, dir: number) => {
      // Bowling crease (2.64 m wide)
      aCtx.fillRect(width * 0.07, stumpY - 3, width * 0.86, 6);
      // Popping crease (1.22 m ahead of stumps)
      const popY = stumpY + dir * 50;
      aCtx.fillRect(0, popY - 4, width, 8);
      // Return creases
      aCtx.fillRect(width * 0.07, stumpY - dir * 48, 7, dir * 102);
      aCtx.fillRect(width * 0.93 - 7, stumpY - dir * 48, 7, dir * 102);
      // Wide guideline ticks (17 in inside return crease)
      aCtx.fillRect(width * 0.21, popY - dir * 24, 5, dir * 24);
      aCtx.fillRect(width * 0.79 - 5, popY - dir * 24, 5, dir * 24);
    };

    drawCreaseSet(Math.round(height * stumpTopY), 1);
    drawCreaseSet(Math.round(height * stumpBotY), -1);
  }

  const configure = (canvas: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = 8;
    return tex;
  };

  return {
    map: configure(aCanvas, true),
    bumpMap: configure(bCanvas, false),
    displacementMap: configure(dCanvas, false),
    roughnessMap: configure(rCanvas, false),
  };
}

/** Alpha-masked grass tuft texture for instanced field blades. */
export function createGrassTuftTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const rand = createSeededRandom(444);
    const bladeCount = 11;
    for (let i = 0; i < bladeCount; i++) {
      const bx = 18 + (i / (bladeCount - 1)) * (size - 36) + (rand() - 0.5) * 10;
      const tipX = bx + (rand() - 0.5) * 28;
      const tipY = 12 + rand() * 44;
      const width = 5 + rand() * 5;
      const grad = ctx.createLinearGradient(bx, size, tipX, tipY);
      grad.addColorStop(0, '#1e5022');
      grad.addColorStop(0.55, '#3b8c3d');
      grad.addColorStop(1, '#79bd56');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(bx - width * 0.5, size);
      ctx.quadraticCurveTo(bx + (tipX - bx) * 0.45, (size + tipY) * 0.5, tipX, tipY);
      ctx.quadraticCurveTo(bx + (tipX - bx) * 0.55 + width * 0.35, (size + tipY) * 0.5, bx + width * 0.5, size);
      ctx.closePath();
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Architectural precast concrete texture for seating bowls and structural piers. */
export function createConcreteTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const aCanvas = document.createElement('canvas');
  const bCanvas = document.createElement('canvas');
  aCanvas.width = bCanvas.width = size;
  aCanvas.height = bCanvas.height = size;
  const aCtx = aCanvas.getContext('2d');
  const bCtx = bCanvas.getContext('2d');

  if (aCtx && bCtx) {
    aCtx.fillStyle = '#303b48';
    aCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    // Tier step stripes mimicking individual seating rows & aisles
    const rows = 16;
    const rowH = size / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rowH;
      // Riser shadow
      aCtx.fillStyle = '#202933';
      aCtx.fillRect(0, y, size, rowH * 0.38);
      // Colored seat strip (deep stadium blue & teal accents)
      aCtx.fillStyle = r % 3 === 0 ? '#245280' : r % 2 === 0 ? '#1b3f63' : '#22486d';
      aCtx.fillRect(0, y + rowH * 0.38, size, rowH * 0.48);
      // Concrete lip
      aCtx.fillStyle = '#4c5968';
      aCtx.fillRect(0, y + rowH * 0.86, size, rowH * 0.14);

      bCtx.fillStyle = '#404040';
      bCtx.fillRect(0, y, size, rowH * 0.38);
      bCtx.fillStyle = '#c8c8c8';
      bCtx.fillRect(0, y + rowH * 0.38, size, rowH * 0.62);
    }

    // Radial concrete staircases (bright grey bands)
    for (let x = 0; x < size; x += 128) {
      aCtx.fillStyle = '#7b8794';
      aCtx.fillRect(x, 0, 12, size);
      aCtx.fillStyle = 'rgba(20,26,34,0.35)';
      aCtx.fillRect(x + 12, 0, 4, size);
    }

    // Subtle concrete grime grain
    const rand = createSeededRandom(1234);
    for (let i = 0; i < 4000; i++) {
      const gx = rand() * size;
      const gy = rand() * size;
      aCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.06)';
      aCtx.fillRect(gx, gy, 3, 2);
    }
  }

  const map = new THREE.CanvasTexture(aCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(16, 1);
  map.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(16, 1);

  return { map, bumpMap };
}

/** Ribbed white tensile PTFE canopy texture for stadium roofs. */
export function createRoofTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#c8d3df');
    grad.addColorStop(0.5, '#edf2f7');
    grad.addColorStop(1, '#dce4ee');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Panel seam ribs
    ctx.strokeStyle = 'rgba(72, 92, 118, 0.35)';
    ctx.lineWidth = 3;
    for (let x = 0; x <= width; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    ctx.lineWidth = 2;
    for (let y = 0; y <= height; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(18, 1);
  tex.anisotropy = 8;
  return tex;
}

/** Original fictional LED perimeter advertising ribbon texture. */
export function createAdvertisingBoardTexture(): THREE.CanvasTexture {
  const width = 2048;
  const height = 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const sponsors = [
      { bg: '#091f17', fg: '#b8ff38', accent: '#ffffff', label: 'ZONK CAM' },
      { bg: '#0d261a', fg: '#ffffff', accent: '#2de2a6', label: 'APEX TURF' },
      { bg: '#091f17', fg: '#b8ff38', accent: '#58c4ff', label: 'ZONK 3D' },
      { bg: '#102b1d', fg: '#ffffff', accent: '#b8ff38', label: 'CRICKET LIVE' },
      { bg: '#091f17', fg: '#b8ff38', accent: '#ffffff', label: 'ZONK CAM' },
      { bg: '#112921', fg: '#2de2a6', accent: '#ffffff', label: 'NOVA PRO' },
      { bg: '#091f17', fg: '#ffffff', accent: '#b8ff38', label: 'PRIME PLAY' },
      { bg: '#10242c', fg: '#b8ff38', accent: '#ffffff', label: 'MATCH DAY' },
    ];
    const segW = width / sponsors.length;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    sponsors.forEach((s, i) => {
      const x = i * segW;
      ctx.fillStyle = s.bg;
      ctx.fillRect(x, 0, segW, height);

      // Sleek diagonal stripe accent
      ctx.fillStyle = s.accent;
      ctx.globalAlpha = 0.16;
      ctx.beginPath();
      ctx.moveTo(x + segW * 0.72, 0);
      ctx.lineTo(x + segW * 0.9, 0);
      ctx.lineTo(x + segW * 0.76, height);
      ctx.lineTo(x + segW * 0.58, height);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;

      // Top & bottom LED trim lines
      ctx.fillStyle = s.fg;
      ctx.fillRect(x, 0, segW, 6);
      ctx.fillStyle = s.accent;
      ctx.fillRect(x, height - 6, segW, 6);

      ctx.fillStyle = s.fg;
      ctx.font = '800 40px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(s.label, x + segW * 0.5, height * 0.52);

      // Divider
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(x + segW - 2, 0, 4, height);
    });
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(4, 1);
  tex.anisotropy = 8;
  return tex;
}

export interface ScoreboardDisplayData {
  runs: number;
  wickets: number;
  oversText: string;
  formatLabel: string;
  statusLine?: string;
}

/** Crisp giant stadium video scoreboard display texture (supports live match score updates!). */
export function drawScoreboardCanvas(
  canvas: HTMLCanvasElement,
  preset: TimeOfDayPreset,
  score?: ScoreboardDisplayData,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;

  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#0a121b');
  grad.addColorStop(0.5, '#13202e');
  grad.addColorStop(1, '#081018');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle LED border
  ctx.strokeStyle = '#b8ff38';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  // Header strip
  ctx.fillStyle = '#a3b8cc';
  ctx.font = '700 30px "Cascadia Mono", Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ZONK CAM INTERNATIONAL OVAL', w * 0.5, h * 0.16);

  const runsVal = score ? `${score.runs}/${score.wickets}` : '0';
  const formatTxt = score?.formatLabel ?? 'T20I';
  const oversTxt = score ? `${score.oversText} OVERS` : '0.0 OVERS';
  const wktTxt = score ? `${score.wickets} WICKET${score.wickets === 1 ? '' : 'S'}` : '0 WICKETS';

  // Big bold numeric score panel
  ctx.fillStyle = '#ffffff';
  ctx.font = score ? '900 120px "Segoe UI", system-ui, sans-serif' : '900 164px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(runsVal, w * 0.07, h * 0.52);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '800 46px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('RUNS', score ? w * 0.44 : w * 0.36, h * 0.43);

  ctx.fillStyle = '#94a3b8';
  ctx.font = score ? '600 22px "Cascadia Mono", Consolas, monospace' : '600 28px "Cascadia Mono", Consolas, monospace';
  ctx.fillText(`${formatTxt} · ${oversTxt} · ${wktTxt}`, score ? w * 0.44 : w * 0.36, h * 0.58);

  // Bottom bar
  const label =
    score?.statusLine ??
    (preset === 'morning'
      ? 'MORNING SESSION · FRESH CONDITIONS'
      : preset === 'afternoon'
        ? 'AFTERNOON SESSION · CLEAR SKIES'
        : 'NIGHT MATCH · FLOODLIGHTS ON · LIVE');
  ctx.fillStyle = '#b8ff38';
  ctx.textAlign = 'center';
  ctx.font = '700 28px "Cascadia Mono", Consolas, monospace';
  ctx.fillText(label, w * 0.5, h * 0.84);
}

export function createScoreboardTexture(preset: TimeOfDayPreset): {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  drawScoreboardCanvas(canvas, preset);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return { canvas, texture };
}

/** Vertical slatted sight screen texture behind both batting ends. */
export function createSightScreenTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Sleek deep-navy broadcast sight screen (high ball contrast under floodlights)
    ctx.fillStyle = '#182b47';
    ctx.fillRect(0, 0, width, height);
    for (let x = 0; x < width; x += 32) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.fillRect(x, 0, 2, height);
    }
    ctx.strokeStyle = 'rgba(180, 210, 255, 0.22)';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, width - 8, height - 8);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
    ctx.fillRect(0, height * 0.5 - 2, width, 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Pavilion curtain wall glass with glowing interior rooms for night lighting. */
export function createPavilionGlassTextures(): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const width = 512;
  const height = 256;
  const aCanvas = document.createElement('canvas');
  const eCanvas = document.createElement('canvas');
  aCanvas.width = eCanvas.width = width;
  aCanvas.height = eCanvas.height = height;
  const aCtx = aCanvas.getContext('2d');
  const eCtx = eCanvas.getContext('2d');

  if (aCtx && eCtx) {
    aCtx.fillStyle = '#18324c';
    aCtx.fillRect(0, 0, width, height);
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, width, height);

    const rand = createSeededRandom(808);
    const cols = 16;
    const rows = 4;
    const cw = width / cols;
    const ch = height / rows;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const lit = rand() > 0.22;
        const x = c * cw + 3;
        const y = r * ch + 4;
        const w = cw - 6;
        const h = ch - 8;

        const g = aCtx.createLinearGradient(x, y, x, y + h);
        g.addColorStop(0, lit ? '#3e77a8' : '#142a40');
        g.addColorStop(1, lit ? '#1e4266' : '#0b1826');
        aCtx.fillStyle = g;
        aCtx.fillRect(x, y, w, h);

        if (lit) {
          const eg = eCtx.createLinearGradient(x, y, x, y + h);
          const warm = rand() > 0.35;
          eg.addColorStop(0, warm ? '#ffe0a8' : '#c6e5ff');
          eg.addColorStop(1, warm ? '#d89b4d' : '#639dd1');
          eCtx.fillStyle = eg;
          eCtx.fillRect(x + 1, y + 1, w - 2, h - 2);
        }
      }
    }

    // Mullions
    aCtx.fillStyle = '#2d3b4d';
    for (let r = 0; r <= rows; r++) {
      aCtx.fillRect(0, r * ch - 2, width, 4);
    }
    for (let c = 0; c <= cols; c++) {
      aCtx.fillRect(c * cw - 1.5, 0, 3, height);
    }
  }

  const map = new THREE.CanvasTexture(aCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.repeat.set(3, 1);

  const emissiveMap = new THREE.CanvasTexture(eCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.repeat.set(3, 1);

  return { map, emissiveMap };
}

/** Soft starburst flare texture for additive floodlight bloom halos. */
export function createFloodlightFlareTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 4, half, half, half);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.18, 'rgba(235, 245, 255, 0.72)');
    grad.addColorStop(0.45, 'rgba(175, 215, 255, 0.22)');
    grad.addColorStop(1.0, 'rgba(120, 180, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle horizontal flare streak
    const streak = ctx.createLinearGradient(0, half, size, half);
    streak.addColorStop(0, 'rgba(255,255,255,0)');
    streak.addColorStop(0.5, 'rgba(255,255,255,0.45)');
    streak.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = streak;
    ctx.fillRect(0, half - 4, size, 8);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Gradient alpha texture for additive volumetric floodlight shafts. */
export function createVolumetricBeamTexture(): THREE.CanvasTexture {
  const width = 128;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const vGrad = ctx.createLinearGradient(0, 0, 0, height);
    vGrad.addColorStop(0.0, 'rgba(230, 244, 255, 0.55)');
    vGrad.addColorStop(0.32, 'rgba(205, 228, 255, 0.22)');
    vGrad.addColorStop(0.72, 'rgba(180, 215, 255, 0.05)');
    vGrad.addColorStop(1.0, 'rgba(180, 215, 255, 0.0)');
    ctx.fillStyle = vGrad;
    ctx.fillRect(0, 0, width, height);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft circular dust/mist particle texture. */
export function createParticleSoftTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.4, 'rgba(255,255,255,0.38)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Sky dome gradient + procedural soft clouds + stars for Night mode. */
export function createSkyDomeTexture(preset: TimeOfDayPreset): THREE.CanvasTexture {
  const width = 1024;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    if (preset === 'morning') {
      grad.addColorStop(0.0, '#244d82');
      grad.addColorStop(0.28, '#5f90c0');
      grad.addColorStop(0.47, '#f2b98a');
      grad.addColorStop(0.55, '#ffe0b3');
      grad.addColorStop(0.65, '#8c9fb3');
      grad.addColorStop(1.0, '#1c2a38');
    } else if (preset === 'afternoon') {
      grad.addColorStop(0.0, '#154685');
      grad.addColorStop(0.28, '#3d82c4');
      grad.addColorStop(0.48, '#8ec2ec');
      grad.addColorStop(0.56, '#d9ebf9');
      grad.addColorStop(0.68, '#7ba2c4');
      grad.addColorStop(1.0, '#1a2f42');
    } else {
      grad.addColorStop(0.0, '#02060f');
      grad.addColorStop(0.32, '#071429');
      grad.addColorStop(0.50, '#102442');
      grad.addColorStop(0.58, '#1a3357');
      grad.addColorStop(0.70, '#0a1626');
      grad.addColorStop(1.0, '#030810');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    const rand = createSeededRandom(preset === 'night' ? 77 : preset === 'morning' ? 33 : 55);

    if (preset === 'night') {
      // Crisp twinkling starfield in upper hemisphere
      for (let i = 0; i < 420; i++) {
        const sx = rand() * width;
        const sy = rand() * height * 0.38;
        const alpha = 0.2 + rand() * 0.55;
        const r = rand() > 0.92 ? 1.6 : 1.0;
        ctx.fillStyle = `rgba(220, 236, 255, ${alpha})`;
        ctx.fillRect(sx, sy, r, r);
      }
      // Realistic soft drifting night clouds catching stadium floodlight bounce!
      for (let i = 0; i < 34; i++) {
        const cx = rand() * width;
        const cy = height * (0.24 + rand() * 0.26);
        const rw = 65 + rand() * 165;
        const rh = 12 + rand() * 26;
        const alpha = 0.08 + rand() * 0.14;
        const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rw);
        cg.addColorStop(0, `rgba(122, 148, 184, ${alpha})`);
        cg.addColorStop(1, 'rgba(30, 52, 82, 0.0)');
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(1, rh / rw);
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(0, 0, rw, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      // Stadium floodlight atmospheric horizon haze
      const glow = ctx.createLinearGradient(0, height * 0.38, 0, height * 0.58);
      glow.addColorStop(0, 'rgba(130, 175, 235, 0.0)');
      glow.addColorStop(1, 'rgba(145, 185, 235, 0.22)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, height * 0.38, width, height * 0.2);
    } else {
      // Soft wispy FBM clouds
      const cloudColor = preset === 'morning' ? '255, 232, 205' : '255, 255, 255';
      for (let i = 0; i < 36; i++) {
        const cx = rand() * width;
        const cy = height * (0.14 + rand() * 0.30);
        const rw = 50 + rand() * 140;
        const rh = 10 + rand() * 24;
        const alpha = 0.12 + rand() * 0.22;
        const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rw);
        cg.addColorStop(0, `rgba(${cloudColor}, ${alpha})`);
        cg.addColorStop(1, `rgba(${cloudColor}, 0.0)`);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(1, rh / rw);
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(0, 0, rw, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Alpha-masked soft foliage leaf cluster texture for stadium outer trees. */
export function createFoliageTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const rand = createSeededRandom(321);
    for (let i = 0; i < 55; i++) {
      const lx = 26 + rand() * 76;
      const ly = 26 + rand() * 76;
      const rx = 10 + rand() * 14;
      const ry = 7 + rand() * 10;
      const shade = rand();
      ctx.fillStyle = shade > 0.65 ? '#4c8e3c' : shade > 0.3 ? '#346c2b' : '#234c1f';
      ctx.beginPath();
      ctx.ellipse(lx, ly, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
