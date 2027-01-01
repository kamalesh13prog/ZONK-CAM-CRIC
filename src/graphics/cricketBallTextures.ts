import * as THREE from 'three';
import { createSeededRandom, valueNoise2D } from './proceduralTextures';

export type CricketBallVariant = 'red' | 'white';

export interface CricketBallTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  displacementMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
  dispose(): void;
}

/**
 * Generates high-detail 1024×512 equirectangular PBR texture maps for a real leather cricket ball:
 *  - Deep glossy crimson-cherry Test leather (`red`) OR crisp ivory limited-overs (`white`)
 *  - Six raised braided primary seam rows along the equator (3 pairs flanking center)
 *  - High-contrast dark-slate/ivory seam stitching on the white ball so it reads vividly up close
 *  - Perpendicular quarter-seam leather join with pressed stitch indentations
 *  - Dedicated albedo, normal, bump, displacement, roughness, and ambient occlusion maps
 */
export function createCricketBallTextures(variant: CricketBallVariant = 'red'): CricketBallTextureSet {
  const w = 1024;
  const h = 512;

  const aCanvas = document.createElement('canvas');
  const nCanvas = document.createElement('canvas');
  const bCanvas = document.createElement('canvas');
  const dCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  const aoCanvas = document.createElement('canvas');
  for (const c of [aCanvas, nCanvas, bCanvas, dCanvas, rCanvas, aoCanvas]) {
    c.width = w;
    c.height = h;
  }

  const aCtx = aCanvas.getContext('2d');
  const nCtx = nCanvas.getContext('2d');
  const bCtx = bCanvas.getContext('2d');
  const dCtx = dCanvas.getContext('2d');
  const rCtx = rCanvas.getContext('2d');
  const aoCtx = aoCanvas.getContext('2d');

  if (aCtx && nCtx && bCtx && dCtx && rCtx && aoCtx) {
    const aImg = aCtx.createImageData(w, h);
    const nImg = nCtx.createImageData(w, h);
    const bImg = bCtx.createImageData(w, h);
    const dImg = dCtx.createImageData(w, h);
    const rImg = rCtx.createImageData(w, h);
    const aoImg = aoCtx.createImageData(w, h);

    // 6-row primary seam bands centered around v = 0.5 (equator)
    const seamRowsV = [0.415, 0.440, 0.465, 0.535, 0.560, 0.585];
    const stitchCount = 86;

    const heightField = new Float32Array(w * h);

    for (let y = 0; y < h; y++) {
      const v = y / h;
      for (let x = 0; x < w; x++) {
        const u = x / w;

        const grain = valueNoise2D(u * 130, v * 65, 19) * 0.5 + valueNoise2D(u * 260, v * 130, 47) * 0.5;
        const macro = valueNoise2D(u * 9, v * 6, 73);
        let height = (grain - 0.5) * 0.14;
        let ao = 1.0;

        let r: number;
        let g: number;
        let b: number;
        let rough = 48 + Math.round((grain - 0.5) * 20 + (macro - 0.5) * 16);

        if (variant === 'red') {
          const shade = 0.86 + macro * 0.24 - Math.abs(v - 0.5) * 0.28;
          r = 148 * shade + (grain - 0.5) * 14;
          g = 18 * shade + (grain - 0.5) * 6;
          b = 26 * shade + (grain - 0.5) * 8;
        } else {
          // Crisp ivory-white Kookaburra/Dukes-inspired limited-overs leather
          const shade = 0.92 + macro * 0.08 - Math.abs(v - 0.5) * 0.06;
          r = 242 * shade + (grain - 0.5) * 10;
          g = 241 * shade + (grain - 0.5) * 10;
          b = 232 * shade + (grain - 0.5) * 10;
          rough = 52 + Math.round((grain - 0.5) * 22 + (macro - 0.5) * 14);
        }

        // Darkened center seam equator groove
        const eqDist = Math.abs(v - 0.5);
        if (eqDist < 0.022) {
          const groove = 1 - eqDist / 0.022;
          height -= groove * 0.44;
          ao -= groove * 0.42;
          r *= 1 - groove * (variant === 'white' ? 0.26 : 0.34);
          g *= 1 - groove * (variant === 'white' ? 0.26 : 0.34);
          b *= 1 - groove * (variant === 'white' ? 0.26 : 0.34);
          rough += Math.round(groove * 45);
        }

        // Raised leather welt under seam rows
        if (eqDist > 0.02 && eqDist < 0.105) {
          const welt = Math.sin(((eqDist - 0.02) / 0.085) * Math.PI);
          height += welt * 0.24;
          if (variant === 'red') {
            r *= 0.92;
            g *= 0.9;
            b *= 0.9;
          } else {
            // Subtle warm cream leather welt under white-ball seam
            r *= 0.96;
            g *= 0.96;
            b *= 0.93;
          }
          rough += Math.round(welt * 32);
        }

        // Perpendicular quarter-seam leather join
        if (eqDist > 0.105) {
          const qDist = Math.min(Math.abs(u - 0.25), Math.abs(u - 0.75));
          if (qDist < 0.0022) {
            const cut = 1 - qDist / 0.0022;
            height -= cut * 0.65;
            ao -= cut * 0.38;
            r *= 1 - cut * 0.38;
            g *= 1 - cut * 0.38;
            b *= 1 - cut * 0.38;
            rough += Math.round(cut * 75);
          } else if (qDist < 0.026) {
            const diagWave = Math.sin(v * 210 + (u > 0.25 && u < 0.5 ? 1 : -1) * qDist * 140);
            if (diagWave > 0.58) {
              const indent = ((diagWave - 0.58) / 0.42) * (1 - qDist / 0.026);
              height -= indent * 0.36;
              ao -= indent * 0.22;
              r *= 1 - indent * 0.22;
              g *= 1 - indent * 0.22;
              b *= 1 - indent * 0.22;
              rough += Math.round(indent * 40);
            }
          }
        }

        // 6 raised braided primary seam rows
        let onStitch = false;
        let stitchShade = 1.0;
        for (let rowIdx = 0; rowIdx < seamRowsV.length; rowIdx++) {
          const rv = seamRowsV[rowIdx];
          const dv = Math.abs(v - rv);
          if (dv < 0.0115) {
            const slantDir = rowIdx % 2 === 0 ? 1 : -1;
            const phase = (u * stitchCount + slantDir * (v - rv) * 145) * Math.PI * 2;
            const braid = Math.sin(phase) * 0.5 + 0.5;
            const cross = Math.cos((dv / 0.0115) * (Math.PI * 0.5));
            const profile = cross * (0.45 + 0.55 * braid);

            if (profile > 0.28) {
              onStitch = true;
              height = Math.max(height, 0.28 + profile * 0.98);
              stitchShade = 0.65 + profile * 0.46;
            } else {
              height -= (1 - profile) * 0.24;
              ao -= (1 - profile) * 0.45;
              r *= 0.62;
              g *= 0.62;
              b *= 0.62;
            }
          }
        }

        if (onStitch) {
          if (variant === 'red') {
            // Classic aged cream-linen thread
            r = 216 * stitchShade;
            g = 198 * stitchShade;
            b = 166 * stitchShade;
          } else {
            // Classic high-contrast dark forest/slate cotton match thread on white ball
            r = 58 * stitchShade;
            g = 82 * stitchShade;
            b = 64 * stitchShade;
          }
          rough = 228 + Math.round((1 - stitchShade) * 24);
        }

        const idx = y * w + x;
        heightField[idx] = height;

        const p = idx * 4;
        aImg.data[p] = Math.max(0, Math.min(255, Math.round(r)));
        aImg.data[p + 1] = Math.max(0, Math.min(255, Math.round(g)));
        aImg.data[p + 2] = Math.max(0, Math.min(255, Math.round(b)));
        aImg.data[p + 3] = 255;

        const hByte = Math.max(0, Math.min(255, Math.round(128 + height * 92)));
        bImg.data[p] = bImg.data[p + 1] = bImg.data[p + 2] = hByte;
        bImg.data[p + 3] = 255;

        // Displacement emphasizes the 6 braided seam cords
        const dByte = Math.max(0, Math.min(255, Math.round(120 + height * 105)));
        dImg.data[p] = dImg.data[p + 1] = dImg.data[p + 2] = dByte;
        dImg.data[p + 3] = 255;

        const rvByte = Math.max(32, Math.min(252, rough));
        rImg.data[p] = rImg.data[p + 1] = rImg.data[p + 2] = rvByte;
        rImg.data[p + 3] = 255;

        const aoByte = Math.max(90, Math.min(255, Math.round(ao * 255)));
        aoImg.data[p] = aoImg.data[p + 1] = aoImg.data[p + 2] = aoByte;
        aoImg.data[p + 3] = 255;
      }
    }

    aCtx.putImageData(aImg, 0, 0);

    // Subtle organic leather micro-scuffs
    const rand = createSeededRandom(variant === 'red' ? 1877 : 1992);
    aCtx.strokeStyle = variant === 'red' ? 'rgba(220, 175, 160, 0.08)' : 'rgba(92, 98, 86, 0.09)';
    for (let i = 0; i < 42; i++) {
      const sx = rand() * w;
      const sy = rand() * h;
      if (Math.abs(sy / h - 0.5) < 0.12) continue;
      aCtx.lineWidth = 0.8 + rand() * 1.1;
      aCtx.beginPath();
      aCtx.moveTo(sx, sy);
      aCtx.lineTo(sx + (rand() - 0.5) * 34, sy + (rand() - 0.5) * 18);
      aCtx.stroke();
    }

    // Build crisp tangent-space normal map from heightField
    for (let y = 0; y < h; y++) {
      const yU = Math.max(0, y - 1);
      const yD = Math.min(h - 1, y + 1);
      for (let x = 0; x < w; x++) {
        const xL = (x - 1 + w) % w;
        const xR = (x + 1) % w;
        const dx = (heightField[y * w + xL] - heightField[y * w + xR]) * 4.6;
        const dy = (heightField[yU * w + x] - heightField[yD * w + x]) * 4.6;
        const dz = 1.0;
        const inv = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
        const p = (y * w + x) * 4;
        nImg.data[p] = Math.round((dx * inv * 0.5 + 0.5) * 255);
        nImg.data[p + 1] = Math.round((dy * inv * 0.5 + 0.5) * 255);
        nImg.data[p + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
        nImg.data[p + 3] = 255;
      }
    }
    nCtx.putImageData(nImg, 0, 0);
    bCtx.putImageData(bImg, 0, 0);
    dCtx.putImageData(dImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
    aoCtx.putImageData(aoImg, 0, 0);
  }

  const map = new THREE.CanvasTexture(aCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const normalMap = new THREE.CanvasTexture(nCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.ClampToEdgeWrapping;
  normalMap.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.anisotropy = 4;

  const displacementMap = new THREE.CanvasTexture(dCanvas);
  displacementMap.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.anisotropy = 8;

  const aoMap = new THREE.CanvasTexture(aoCanvas);
  aoMap.anisotropy = 4;

  return {
    map,
    normalMap,
    bumpMap,
    displacementMap,
    roughnessMap,
    aoMap,
    dispose() {
      map.dispose();
      normalMap.dispose();
      bumpMap.dispose();
      displacementMap.dispose();
      roughnessMap.dispose();
      aoMap.dispose();
    },
  };
}
