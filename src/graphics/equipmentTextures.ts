import * as THREE from 'three';
import { valueNoise2D } from './proceduralTextures';

export interface EquipmentTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap?: THREE.CanvasTexture;
  dispose(): void;
}

/**
 * High-detail pro batting pad PBR textures:
 * 7 vertical cane bolsters, stitched channel seams, subtle PU leather pebble grain,
 * ambient occlusion crevices, and realistic matte-satin roughness variation.
 */
export function createBattingPadTextures(baseHex = '#f3f5f8'): EquipmentTextureSet {
  const w = 512;
  const h = 512;
  const aCanvas = document.createElement('canvas');
  const nCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  const aoCanvas = document.createElement('canvas');
  for (const c of [aCanvas, nCanvas, rCanvas, aoCanvas]) {
    c.width = w;
    c.height = h;
  }

  const aCtx = aCanvas.getContext('2d');
  const nCtx = nCanvas.getContext('2d');
  const rCtx = rCanvas.getContext('2d');
  const aoCtx = aoCanvas.getContext('2d');

  const baseCol = new THREE.Color(baseHex);
  const br = baseCol.r * 255;
  const bg = baseCol.g * 255;
  const bb = baseCol.b * 255;

  if (aCtx && nCtx && rCtx && aoCtx) {
    const aImg = aCtx.createImageData(w, h);
    const nImg = nCtx.createImageData(w, h);
    const rImg = rCtx.createImageData(w, h);
    const aoImg = aoCtx.createImageData(w, h);

    const hf = new Float32Array(w * h);
    const canes = 7;

    for (let y = 0; y < h; y++) {
      const v = y / h;
      for (let x = 0; x < w; x++) {
        const u = x / w;
        const grain = valueNoise2D(u * 110, v * 110, 17) * 0.5 + valueNoise2D(u * 220, v * 220, 41) * 0.5;
        const canePhase = u * canes;
        const caneLocal = canePhase - Math.floor(canePhase);
        const distSeam = Math.min(caneLocal, 1 - caneLocal);

        // Rounded bolster puff + deep stitched crease
        const puff = Math.pow(Math.sin(caneLocal * Math.PI), 0.52);
        let seamDip = 0;
        let ao = 0.72 + puff * 0.28;
        if (distSeam < 0.045) {
          seamDip = (1 - distSeam / 0.045) * 0.55;
          ao *= 0.65;
        }

        const height = puff * 0.85 - seamDip + (grain - 0.5) * 0.08;
        hf[y * w + x] = height;

        // Subtle stitch dashes flanking vertical bolster seams
        const onStitch =
          distSeam > 0.04 && distSeam < 0.068 && Math.sin(v * Math.PI * 2 * 44) > 0.4;

        let r = br * (0.86 + puff * 0.14 - seamDip * 0.25) + (grain - 0.5) * 6;
        let g = bg * (0.86 + puff * 0.14 - seamDip * 0.25) + (grain - 0.5) * 6;
        let b = bb * (0.86 + puff * 0.14 - seamDip * 0.25) + (grain - 0.5) * 6;
        if (onStitch) {
          r *= 0.82;
          g *= 0.84;
          b *= 0.88;
        }

        const p = (y * w + x) * 4;
        aImg.data[p] = Math.max(0, Math.min(255, Math.round(r)));
        aImg.data[p + 1] = Math.max(0, Math.min(255, Math.round(g)));
        aImg.data[p + 2] = Math.max(0, Math.min(255, Math.round(b)));
        aImg.data[p + 3] = 255;

        const rough = Math.max(70, Math.min(220, Math.round(108 + (1 - puff) * 58 + (grain - 0.5) * 28)));
        rImg.data[p] = rImg.data[p + 1] = rImg.data[p + 2] = rough;
        rImg.data[p + 3] = 255;

        const aoByte = Math.max(105, Math.min(255, Math.round(ao * 255)));
        aoImg.data[p] = aoImg.data[p + 1] = aoImg.data[p + 2] = aoByte;
        aoImg.data[p + 3] = 255;
      }
    }

    for (let y = 0; y < h; y++) {
      const yU = Math.max(0, y - 1);
      const yD = Math.min(h - 1, y + 1);
      for (let x = 0; x < w; x++) {
        const xL = Math.max(0, x - 1);
        const xR = Math.min(w - 1, x + 1);
        const dx = (hf[y * w + xL] - hf[y * w + xR]) * 3.8;
        const dy = (hf[yU * w + x] - hf[yD * w + x]) * 2.2;
        const dz = 1.0;
        const inv = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
        const p = (y * w + x) * 4;
        nImg.data[p] = Math.round((dx * inv * 0.5 + 0.5) * 255);
        nImg.data[p + 1] = Math.round((dy * inv * 0.5 + 0.5) * 255);
        nImg.data[p + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
        nImg.data[p + 3] = 255;
      }
    }

    aCtx.putImageData(aImg, 0, 0);
    nCtx.putImageData(nImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
    aoCtx.putImageData(aoImg, 0, 0);
  }

  const wrap = (canvas: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(canvas);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const map = wrap(aCanvas, true);
  const normalMap = wrap(nCanvas, false);
  const roughnessMap = wrap(rCanvas, false);
  const aoMap = wrap(aoCanvas, false);

  return {
    map,
    normalMap,
    roughnessMap,
    aoMap,
    dispose() {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
      aoMap.dispose();
    },
  };
}

/**
 * Fine leather & breathable mesh micro-grain PBR texture for batting gloves.
 */
export function createGloveLeatherTextures(baseHex = '#f5f6f8'): EquipmentTextureSet {
  const s = 256;
  const aCanvas = document.createElement('canvas');
  const nCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  for (const c of [aCanvas, nCanvas, rCanvas]) {
    c.width = s;
    c.height = s;
  }
  const aCtx = aCanvas.getContext('2d');
  const nCtx = nCanvas.getContext('2d');
  const rCtx = rCanvas.getContext('2d');

  const base = new THREE.Color(baseHex);
  const br = base.r * 255;
  const bg = base.g * 255;
  const bb = base.b * 255;

  if (aCtx && nCtx && rCtx) {
    const aImg = aCtx.createImageData(s, s);
    const nImg = nCtx.createImageData(s, s);
    const rImg = rCtx.createImageData(s, s);
    const hf = new Float32Array(s * s);

    for (let y = 0; y < s; y++) {
      const v = y / s;
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const pebble = valueNoise2D(u * 90, v * 90, 29);
        const pore = valueNoise2D(u * 180, v * 180, 61);
        const ridge = Math.sin(v * Math.PI * 2 * 6) * 0.5 + 0.5;
        hf[y * s + x] = (pebble * 0.6 + pore * 0.4) * 0.5 + ridge * 0.25;

        const shade = 0.92 + ridge * 0.08 + (pebble - 0.5) * 0.06;
        const p = (y * s + x) * 4;
        aImg.data[p] = Math.min(255, Math.round(br * shade));
        aImg.data[p + 1] = Math.min(255, Math.round(bg * shade));
        aImg.data[p + 2] = Math.min(255, Math.round(bb * shade));
        aImg.data[p + 3] = 255;

        const rough = Math.round(135 + (1 - ridge) * 38 + (pore - 0.5) * 34);
        rImg.data[p] = rImg.data[p + 1] = rImg.data[p + 2] = rough;
        rImg.data[p + 3] = 255;
      }
    }

    for (let y = 0; y < s; y++) {
      const yU = Math.max(0, y - 1);
      const yD = Math.min(s - 1, y + 1);
      for (let x = 0; x < s; x++) {
        const xL = Math.max(0, x - 1);
        const xR = Math.min(s - 1, x + 1);
        const dx = (hf[y * s + xL] - hf[y * s + xR]) * 2.8;
        const dy = (hf[yU * s + x] - hf[yD * s + x]) * 2.8;
        const dz = 1.0;
        const inv = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
        const p = (y * s + x) * 4;
        nImg.data[p] = Math.round((dx * inv * 0.5 + 0.5) * 255);
        nImg.data[p + 1] = Math.round((dy * inv * 0.5 + 0.5) * 255);
        nImg.data[p + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
        nImg.data[p + 3] = 255;
      }
    }

    aCtx.putImageData(aImg, 0, 0);
    nCtx.putImageData(nImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
  }

  const wrap = (canvas: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(canvas);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  };
  const map = wrap(aCanvas, true);
  const normalMap = wrap(nCanvas, false);
  const roughnessMap = wrap(rCanvas, false);

  return {
    map,
    normalMap,
    roughnessMap,
    dispose() {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Matte-satin composite shell texture for cricket batting helmets (with woven cloth/micro-pebble finish).
 */
export function createHelmetShellTextures(baseHex = '#10244a'): EquipmentTextureSet {
  const s = 256;
  const aCanvas = document.createElement('canvas');
  const nCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  for (const c of [aCanvas, nCanvas, rCanvas]) {
    c.width = s;
    c.height = s;
  }
  const aCtx = aCanvas.getContext('2d');
  const nCtx = nCanvas.getContext('2d');
  const rCtx = rCanvas.getContext('2d');

  const base = new THREE.Color(baseHex);
  const br = base.r * 255;
  const bg = base.g * 255;
  const bb = base.b * 255;

  if (aCtx && nCtx && rCtx) {
    const aImg = aCtx.createImageData(s, s);
    const nImg = nCtx.createImageData(s, s);
    const rImg = rCtx.createImageData(s, s);

    for (let y = 0; y < s; y++) {
      const v = y / s;
      for (let x = 0; x < s; x++) {
        const u = x / s;
        // Fine athletic helmet cloth-over-ABS weave
        const weave = (Math.sin(u * Math.PI * 2 * 64) * Math.sin(v * Math.PI * 2 * 64)) * 0.5 + 0.5;
        const n = valueNoise2D(u * 40, v * 40, 77);
        const shade = 0.9 + weave * 0.08 + (n - 0.5) * 0.08;
        const p = (y * s + x) * 4;
        aImg.data[p] = Math.min(255, Math.round(br * shade));
        aImg.data[p + 1] = Math.min(255, Math.round(bg * shade));
        aImg.data[p + 2] = Math.min(255, Math.round(bb * shade));
        aImg.data[p + 3] = 255;

        const nx = (Math.cos(u * Math.PI * 2 * 64) * 0.14);
        const ny = (Math.cos(v * Math.PI * 2 * 64) * 0.14);
        nImg.data[p] = Math.round((nx * 0.5 + 0.5) * 255);
        nImg.data[p + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        nImg.data[p + 2] = 250;
        nImg.data[p + 3] = 255;

        const rough = Math.round(125 + weave * 34 + (n - 0.5) * 24);
        rImg.data[p] = rImg.data[p + 1] = rImg.data[p + 2] = rough;
        rImg.data[p + 3] = 255;
      }
    }
    aCtx.putImageData(aImg, 0, 0);
    nCtx.putImageData(nImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
  }

  const wrap = (canvas: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(canvas);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  };
  const map = wrap(aCanvas, true);
  const normalMap = wrap(nCanvas, false);
  const roughnessMap = wrap(rCanvas, false);

  return {
    map,
    normalMap,
    roughnessMap,
    dispose() {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Crisp white cricket athletic shoe mesh/synthetic leather PBR texture with blue/navy accent stripe.
 */
export function createCricketShoeTextures(accentHex = '#1142a8'): EquipmentTextureSet {
  const s = 256;
  const aCanvas = document.createElement('canvas');
  const nCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  for (const c of [aCanvas, nCanvas, rCanvas]) {
    c.width = s;
    c.height = s;
  }
  const aCtx = aCanvas.getContext('2d');
  const nCtx = nCanvas.getContext('2d');
  const rCtx = rCanvas.getContext('2d');

  if (aCtx && nCtx && rCtx) {
    aCtx.fillStyle = '#f2f4f7';
    aCtx.fillRect(0, 0, s, s);

    // Subtle sport stripe band across side quarter
    aCtx.fillStyle = accentHex;
    aCtx.fillRect(0, s * 0.48, s, s * 0.11);
    aCtx.fillStyle = '#0f172a';
    aCtx.fillRect(0, s * 0.60, s, s * 0.03);

    // Breathable athletic perforations grid
    aCtx.fillStyle = 'rgba(100,116,139,0.22)';
    for (let y = 16; y < s * 0.45; y += 10) {
      for (let x = 8; x < s; x += 10) {
        aCtx.beginPath();
        aCtx.arc(x, y, 1.4, 0, Math.PI * 2);
        aCtx.fill();
      }
    }

    const nImg = nCtx.createImageData(s, s);
    const rImg = rCtx.createImageData(s, s);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const mesh = Math.sin((x / s) * Math.PI * 2 * 48) * Math.sin((y / s) * Math.PI * 2 * 48);
        const p = (y * s + x) * 4;
        nImg.data[p] = Math.round((mesh * 0.12 + 0.5) * 255);
        nImg.data[p + 1] = Math.round((mesh * 0.12 + 0.5) * 255);
        nImg.data[p + 2] = 250;
        nImg.data[p + 3] = 255;

        const rough = y > s * 0.48 && y < s * 0.62 ? 110 : 158;
        rImg.data[p] = rImg.data[p + 1] = rImg.data[p + 2] = rough;
        rImg.data[p + 3] = 255;
      }
    }
    nCtx.putImageData(nImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
  }

  const wrap = (canvas: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(canvas);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const map = wrap(aCanvas, true);
  const normalMap = wrap(nCanvas, false);
  const roughnessMap = wrap(rCanvas, false);

  return {
    map,
    normalMap,
    roughnessMap,
    dispose() {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}
