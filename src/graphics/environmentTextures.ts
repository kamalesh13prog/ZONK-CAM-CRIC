import * as THREE from 'three';
import { createSeededRandom, valueNoise2D } from './proceduralTextures';

/** Seamless animated normal map for rippling reflective water pools and flow effects. */
export function createWaterNormalMap(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const wave = (x: number, y: number): number => {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      return (
        Math.sin(u * 3 + v * 2) * 0.35 +
        Math.cos(u * 5 - v * 4) * 0.22 +
        Math.sin(u * 7 + v * 6) * 0.14 +
        valueNoise2D((x % size) * 0.12, (y % size) * 0.12, 88) * 0.28
      );
    };

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (wave(x - 1, y) - wave(x + 1, y)) * 2.0;
        const dy = (wave(x, y - 1) - wave(x, y + 1)) * 2.0;
        const dz = 1.0;
        const inv = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
        const idx = (y * size + x) * 4;
        img.data[idx] = Math.round((dx * inv * 0.5 + 0.5) * 255);
        img.data[idx + 1] = Math.round((dy * inv * 0.5 + 0.5) * 255);
        img.data[idx + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  return tex;
}

/** Alpha-cut leaf card texture for fractal trees (crisp leafy silhouette). */
export function createAlphaCutLeafTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const rand = createSeededRandom(6060);
    for (let i = 0; i < 42; i++) {
      const angle = rand() * Math.PI * 2;
      const dist = Math.sqrt(rand()) * 82;
      const cx = size * 0.5 + Math.cos(angle) * dist;
      const cy = size * 0.5 + Math.sin(angle) * dist;
      const len = 24 + rand() * 24;
      const wid = 10 + rand() * 11;
      const rot = rand() * Math.PI * 2;
      const shade = rand();
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.fillStyle =
        shade > 0.7 ? '#5fa343' : shade > 0.4 ? '#3d7d2f' : shade > 0.15 ? '#2a5c22' : '#7cb853';
      ctx.beginPath();
      ctx.moveTo(-len * 0.5, 0);
      ctx.quadraticCurveTo(0, -wid, len * 0.5, 0);
      ctx.quadraticCurveTo(0, wid, -len * 0.5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(18, 42, 16, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-len * 0.42, 0);
      ctx.lineTo(len * 0.42, 0);
      ctx.stroke();
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Confetti & spark particle texture for celebration bursts. */
export function createConfettiTexture(): THREE.CanvasTexture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(6, 4, 20, 24);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft billowing volumetric steam/mist texture for pavilion pool & evening air. */
export function createSteamTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
    grad.addColorStop(0.0, 'rgba(235, 245, 255, 0.42)');
    grad.addColorStop(0.45, 'rgba(210, 230, 250, 0.16)');
    grad.addColorStop(1.0, 'rgba(200, 225, 250, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
