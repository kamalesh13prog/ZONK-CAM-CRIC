import * as THREE from 'three';
import { createSeededRandom, valueNoise2D } from './proceduralTextures';

export interface BatTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  displacementMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
  dispose(): void;
}

/**
 * Generates high-resolution procedural English willow wood textures
 * matching a clean pale cream willow blade with straight vertical growth grains,
 * warm heartwood V-splice shading near the collar, and full PBR maps
 * (albedo, normal, bump, displacement, roughness, and ambient occlusion).
 */
export function createWillowBladeTextures(): BatTextureSet {
  const width = 512;
  const height = 1024;

  const albedoCanvas = document.createElement('canvas');
  const normalCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  const dispCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  const aoCanvas = document.createElement('canvas');
  for (const c of [albedoCanvas, normalCanvas, bumpCanvas, dispCanvas, roughCanvas, aoCanvas]) {
    c.width = width;
    c.height = height;
  }

  const aCtx = albedoCanvas.getContext('2d');
  const nCtx = normalCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const dCtx = dispCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');
  const aoCtx = aoCanvas.getContext('2d');

  if (aCtx && nCtx && bCtx && dCtx && rCtx && aoCtx) {
    const aImg = aCtx.createImageData(width, height);
    const nImg = nCtx.createImageData(width, height);
    const bImg = bCtx.createImageData(width, height);
    const dImg = dCtx.createImageData(width, height);
    const rImg = rCtx.createImageData(width, height);
    const aoImg = aoCtx.createImageData(width, height);

    const rand = createSeededRandom(1983);
    const grainPositions: number[] = [];
    for (let i = 0; i < 16; i++) {
      grainPositions.push(0.03 + (i / 15) * 0.94 + (rand() - 0.5) * 0.025);
    }

    const grainHeight = (u: number, v: number): number => {
      let g = 0;
      const sway = (valueNoise2D(u * 4, v * 2.5, 31) - 0.5) * 0.012;
      for (let i = 0; i < grainPositions.length; i++) {
        const dist = Math.abs(u + sway - grainPositions[i]);
        const band = Math.exp(-((dist / 0.0085) ** 2));
        g += band * (0.45 + 0.55 * valueNoise2D(u * 12, v * 4, i * 17 + 7));
      }
      const microPore = valueNoise2D(u * 140, v * 36, 91) * 0.25;
      return Math.min(1, g * 0.68 + microPore);
    };

    for (let y = 0; y < height; y++) {
      const v = 1 - y / height; // 0 = toe, 1 = shoulder/splice
      for (let x = 0; x < width; x++) {
        const u = x / width;
        const g = grainHeight(u, v);

        const edgeDist = Math.abs(u - 0.5) * 2;
        const toeDark = Math.pow(Math.max(0, 1 - v * 5.2), 1.7) * 0.14;
        const edgeWarm = Math.pow(edgeDist, 2.2) * 0.08;

        const spliceWidth = Math.max(0, (v - 0.72) / 0.28) * 0.16;
        const spliceDist = Math.abs(u - 0.5);
        const spliceFactor =
          spliceWidth > 0 && spliceDist < spliceWidth
            ? Math.pow(1 - spliceDist / spliceWidth, 1.35) * 0.55
            : 0;

        const macro = (valueNoise2D(u * 6, v * 3, 55) - 0.5) * 10;

        let r = 240 - g * 18 - edgeWarm * 26 - toeDark * 48 - spliceFactor * 42 + macro;
        let gr = 231 - g * 22 - edgeWarm * 30 - toeDark * 56 - spliceFactor * 54 + macro * 0.9;
        let b = 207 - g * 28 - edgeWarm * 34 - toeDark * 66 - spliceFactor * 66 + macro * 0.75;

        const sideAO = 1 - Math.pow(edgeDist, 5.0) * 0.12;
        const collarAO = v > 0.94 ? 1 - ((v - 0.94) / 0.06) * 0.22 : 1.0;
        const toeAO = v < 0.06 ? 0.86 + (v / 0.06) * 0.14 : 1.0;
        const ao = sideAO * collarAO * toeAO * (1 - g * 0.08);
        r *= sideAO;
        gr *= sideAO;
        b *= sideAO;

        const idx = (y * width + x) * 4;
        aImg.data[idx] = Math.max(0, Math.min(255, Math.round(r)));
        aImg.data[idx + 1] = Math.max(0, Math.min(255, Math.round(gr)));
        aImg.data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
        aImg.data[idx + 3] = 255;

        const dx = (grainHeight(u - 1 / width, v) - grainHeight(u + 1 / width, v)) * 1.9;
        const dy = (grainHeight(u, v - 1 / height) - grainHeight(u, v + 1 / height)) * 0.45;
        const dz = 1.0;
        const inv = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
        nImg.data[idx] = Math.round((dx * inv * 0.5 + 0.5) * 255);
        nImg.data[idx + 1] = Math.round((dy * inv * 0.5 + 0.5) * 255);
        nImg.data[idx + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
        nImg.data[idx + 3] = 255;

        const hByte = Math.max(0, Math.min(255, Math.round(128 - g * 58)));
        bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = hByte;
        bImg.data[idx + 3] = 255;

        const dByte = Math.max(0, Math.min(255, Math.round(135 - g * 44)));
        dImg.data[idx] = dImg.data[idx + 1] = dImg.data[idx + 2] = dByte;
        dImg.data[idx + 3] = 255;

        const rough = Math.max(96, Math.min(168, Math.round(118 + g * 28 + toeDark * 30)));
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rough;
        rImg.data[idx + 3] = 255;

        const aoByte = Math.max(110, Math.min(255, Math.round(ao * 255)));
        aoImg.data[idx] = aoImg.data[idx + 1] = aoImg.data[idx + 2] = aoByte;
        aoImg.data[idx + 3] = 255;
      }
    }

    aCtx.putImageData(aImg, 0, 0);
    // Original ZONK CAM blade branding sticker (aspect-corrected for 5.2:1 pro willow blade!)
    aCtx.save();
    aCtx.translate(256, 420);
    aCtx.rotate(-Math.PI / 2);
    // Blade width maps to 512px (0.108m) and height to 1024px (0.562m), so vertical text
    // needs vertical stretchcompensation (scaleX along blade height = 0.44, scaleY across width = 1.0)
    aCtx.scale(0.62, 1.45);
    aCtx.fillStyle = '#0b1b2d';
    aCtx.fillRect(-195, -56, 390, 112);
    aCtx.fillStyle = '#10b981';
    aCtx.fillRect(-195, -56, 390, 12);
    aCtx.fillRect(-195, 44, 390, 12);
    aCtx.fillStyle = '#bef239';
    aCtx.font = '900 82px "Segoe UI", system-ui, sans-serif';
    aCtx.textAlign = 'center';
    aCtx.textBaseline = 'middle';
    aCtx.fillText('ZONK', 0, 4);
    aCtx.restore();
    nCtx.putImageData(nImg, 0, 0);
    bCtx.putImageData(bImg, 0, 0);
    dCtx.putImageData(dImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
    aoCtx.putImageData(aoImg, 0, 0);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = 4;

  const displacementMap = new THREE.CanvasTexture(dispCanvas);
  displacementMap.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = 4;

  const aoMap = new THREE.CanvasTexture(aoCanvas);
  aoMap.anisotropy = 4;

  return {
    map,
    normalMap,
    bumpMap,
    displacementMap,
    roughnessMap,
    aoMap,
    dispose(): void {
      map.dispose();
      normalMap.dispose();
      bumpMap.dispose();
      displacementMap.dispose();
      roughnessMap.dispose();
      aoMap.dispose();
    },
  };
}

/**
 * Generates crisp white elastomer rubber grip textures with fine tactile micro-rings,
 * diamond knurling, bump/displacement, roughness variation, and AO maps.
 */
export function createBatGripTextures(): BatTextureSet {
  const width = 256;
  const height = 512;

  const albedoCanvas = document.createElement('canvas');
  const normalCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  const dispCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  const aoCanvas = document.createElement('canvas');
  for (const c of [albedoCanvas, normalCanvas, bumpCanvas, dispCanvas, roughCanvas, aoCanvas]) {
    c.width = width;
    c.height = height;
  }

  const aCtx = albedoCanvas.getContext('2d');
  const nCtx = normalCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const dCtx = dispCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');
  const aoCtx = aoCanvas.getContext('2d');

  if (aCtx && nCtx && bCtx && dCtx && rCtx && aoCtx) {
    const aImg = aCtx.createImageData(width, height);
    const nImg = nCtx.createImageData(width, height);
    const bImg = bCtx.createImageData(width, height);
    const dImg = dCtx.createImageData(width, height);
    const rImg = rCtx.createImageData(width, height);
    const aoImg = aoCtx.createImageData(width, height);

    const gripHeight = (u: number, v: number): number => {
      const rings = Math.sin(v * Math.PI * 2 * 64) * 0.5 + 0.5;
      const diagA = Math.sin((u * 26 + v * 52) * Math.PI * 2) * 0.5 + 0.5;
      const diagB = Math.sin((u * 26 - v * 52) * Math.PI * 2) * 0.5 + 0.5;
      return rings * 0.45 + diagA * diagB * 0.55;
    };

    for (let y = 0; y < height; y++) {
      const v = y / height;
      for (let x = 0; x < width; x++) {
        const u = x / width;
        const hVal = gripHeight(u, v);
        const lum = Math.round(234 + hVal * 16);
        const idx = (y * width + x) * 4;
        aImg.data[idx] = lum;
        aImg.data[idx + 1] = lum + 1;
        aImg.data[idx + 2] = Math.min(255, lum + 3);
        aImg.data[idx + 3] = 255;

        const dx = (gripHeight(u - 1 / width, v) - gripHeight(u + 1 / width, v)) * 2.2;
        const dy = (gripHeight(u, v - 1 / height) - gripHeight(u, v + 1 / height)) * 2.2;
        const dz = 1.0;
        const inv = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
        nImg.data[idx] = Math.round((dx * inv * 0.5 + 0.5) * 255);
        nImg.data[idx + 1] = Math.round((dy * inv * 0.5 + 0.5) * 255);
        nImg.data[idx + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
        nImg.data[idx + 3] = 255;

        const hByte = Math.round(90 + hVal * 130);
        bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = hByte;
        bImg.data[idx + 3] = 255;

        dImg.data[idx] = dImg.data[idx + 1] = dImg.data[idx + 2] = hByte;
        dImg.data[idx + 3] = 255;

        const rough = Math.round(196 + (1 - hVal) * 32);
        rImg.data[idx] = rough;
        rImg.data[idx + 1] = rough;
        rImg.data[idx + 2] = rough;
        rImg.data[idx + 3] = 255;

        const aoByte = Math.round(205 + hVal * 50);
        aoImg.data[idx] = aoImg.data[idx + 1] = aoImg.data[idx + 2] = aoByte;
        aoImg.data[idx + 3] = 255;
      }
    }

    aCtx.putImageData(aImg, 0, 0);
    nCtx.putImageData(nImg, 0, 0);
    bCtx.putImageData(bImg, 0, 0);
    dCtx.putImageData(dImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
    aoCtx.putImageData(aoImg, 0, 0);
  }

  const wrap = (canvas: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  };

  const map = wrap(albedoCanvas, true);
  const normalMap = wrap(normalCanvas, false);
  const bumpMap = wrap(bumpCanvas, false);
  const displacementMap = wrap(dispCanvas, false);
  const roughnessMap = wrap(roughCanvas, false);
  const aoMap = wrap(aoCanvas, false);

  return {
    map,
    normalMap,
    bumpMap,
    displacementMap,
    roughnessMap,
    aoMap,
    dispose(): void {
      map.dispose();
      normalMap.dispose();
      bumpMap.dispose();
      displacementMap.dispose();
      roughnessMap.dispose();
      aoMap.dispose();
    },
  };
}
