import * as THREE from 'three';
import type { MatchFormat } from '@/core/types';
import { getTeamKit, getTeamKitPalette, type KitPalette, type TeamKitDefinition } from './teamKits';

interface CachedFabricPair {
  topMap: THREE.CanvasTexture;
  bottomMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

const fabricCache = new Map<string, CachedFabricPair>();
const flagDataUrlCache = new Map<string, string>();
let sharedBumpMap: THREE.CanvasTexture | null = null;

function getSharedFabricBumpMap(): THREE.CanvasTexture {
  if (sharedBumpMap) return sharedBumpMap;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    // Subtle athletic knit micro-weave pattern
    for (let y = 0; y < size; y += 4) {
      for (let x = 0; x < size; x += 4) {
        const alt = ((x + y) / 4) % 2 === 0;
        ctx.fillStyle = alt ? '#969696' : '#6c6c6c';
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  sharedBumpMap = tex;
  return tex;
}

function drawPattern(ctx: CanvasRenderingContext2D, w: number, h: number, kit: KitPalette): void {
  if (kit.pattern === 'gradient') {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, kit.primary);
    g.addColorStop(0.62, kit.primary);
    g.addColorStop(1, kit.secondary);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  } else {
    ctx.fillStyle = kit.primary;
    ctx.fillRect(0, 0, w, h);
  }

  if (kit.pattern === 'stripes') {
    ctx.fillStyle = kit.secondary;
    ctx.globalAlpha = 0.28;
    for (let x = 0; x < w; x += 36) {
      ctx.fillRect(x, 0, 12, h);
    }
    ctx.globalAlpha = 1;
  } else if (kit.pattern === 'chevron') {
    ctx.fillStyle = kit.secondary;
    ctx.globalAlpha = 0.36;
    for (let y = 60; y < h; y += 92) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w * 0.5, y + 48);
      ctx.lineTo(w, y);
      ctx.lineTo(w, y + 26);
      ctx.lineTo(w * 0.5, y + 74);
      ctx.lineTo(0, y + 26);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Sleeve/hem trim stripes & collar accent
  ctx.fillStyle = kit.accent;
  ctx.fillRect(0, 0, w, 18);
  ctx.fillRect(0, h - 18, w, 18);
  ctx.fillStyle = kit.collar;
  ctx.fillRect(0, 18, w, 8);
}

/**
 * Returns cached PBR fabric diffuse + bump textures for a team & format.
 * Ensures zero memory bloat across 12 teams × 3 formats (lazy-created on demand).
 */
export function getTeamJerseyTextures(teamId: string, format: MatchFormat): CachedFabricPair {
  const key = `${teamId}:${format}`;
  const existing = fabricCache.get(key);
  if (existing) return existing;

  const kit = getTeamKitPalette(teamId, format);
  const bumpMap = getSharedFabricBumpMap();

  const topCanvas = document.createElement('canvas');
  topCanvas.width = 512;
  topCanvas.height = 512;
  const tCtx = topCanvas.getContext('2d');
  if (tCtx) {
    drawPattern(tCtx, 512, 512, kit);
    // Subtle athletic weave grain
    tCtx.fillStyle = 'rgba(255,255,255,0.035)';
    for (let y = 0; y < 512; y += 6) {
      tCtx.fillRect(0, y, 512, 1);
    }
  }
  const topMap = new THREE.CanvasTexture(topCanvas);
  topMap.colorSpace = THREE.SRGBColorSpace;
  topMap.anisotropy = 4;

  const botCanvas = document.createElement('canvas');
  botCanvas.width = 256;
  botCanvas.height = 256;
  const bCtx = botCanvas.getContext('2d');
  if (bCtx) {
    bCtx.fillStyle = kit.trouser;
    bCtx.fillRect(0, 0, 256, 256);
    // Subtle side piping stripes along trousers
    bCtx.fillStyle = kit.accent;
    bCtx.fillRect(0, 0, 10, 256);
    bCtx.fillRect(246, 0, 10, 256);
    bCtx.fillStyle = 'rgba(0,0,0,0.08)';
    for (let y = 0; y < 256; y += 8) {
      bCtx.fillRect(0, y, 256, 1);
    }
  }
  const bottomMap = new THREE.CanvasTexture(botCanvas);
  bottomMap.colorSpace = THREE.SRGBColorSpace;
  bottomMap.anisotropy = 4;

  const pair = { topMap, bottomMap, bumpMap };
  fabricCache.set(key, pair);
  return pair;
}

/**
 * Generates crisp torso decal textures for chest country code/crest + back jersey number.
 * Mounted cleanly onto `Spine2_04` so every international team & player displays accurate
 * numbers and country IDs without stretching onto UV seams.
 */
export function createTorsoJerseyDecals(
  team: TeamKitDefinition,
  kit: KitPalette,
  jerseyNumber: number | string,
  playerSurname?: string,
): { group: THREE.Group; dispose(): void } {
  const group = new THREE.Group();
  group.name = `jersey_decals_${team.id}`;

  const disposables: Array<{ dispose(): void }> = [];

  // 1. Front chest crest & country code decal
  const frontCanvas = document.createElement('canvas');
  frontCanvas.width = 256;
  frontCanvas.height = 128;
  const fCtx = frontCanvas.getContext('2d');
  if (fCtx) {
    fCtx.clearRect(0, 0, 256, 128);
    // Crisp emblem shield above country code
    fCtx.fillStyle = kit.accent;
    fCtx.beginPath();
    fCtx.arc(128, 34, 18, 0, Math.PI * 2);
    fCtx.fill();
    fCtx.strokeStyle = kit.numberColor;
    fCtx.lineWidth = 3;
    fCtx.stroke();

    fCtx.fillStyle = kit.numberColor;
    fCtx.font = '900 54px "Segoe UI", system-ui, sans-serif';
    fCtx.textAlign = 'center';
    fCtx.textBaseline = 'middle';
    fCtx.fillText(team.shortCode, 128, 86);
  }
  const frontTex = new THREE.CanvasTexture(frontCanvas);
  frontTex.colorSpace = THREE.SRGBColorSpace;
  const frontMat = new THREE.MeshBasicMaterial({
    map: frontTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const frontGeo = new THREE.PlaneGeometry(0.22, 0.11);
  const frontMesh = new THREE.Mesh(frontGeo, frontMat);
  frontMesh.position.set(0, 0.055, 0.128);
  group.add(frontMesh);
  disposables.push(frontTex, frontMat, frontGeo);

  // 2. Back jersey: TOP = PLAYER NAME, CENTRE = JERSEY NUMBER, LOWER = TEAM ID
  const backCanvas = document.createElement('canvas');
  backCanvas.width = 320;
  backCanvas.height = 320;
  const bCtx = backCanvas.getContext('2d');
  if (bCtx) {
    bCtx.clearRect(0, 0, 320, 320);
    const strokeCol = kit.numberColor.toLowerCase() === '#ffffff' || kit.numberColor.toLowerCase() === '#f1f5f9' || kit.numberColor.toLowerCase() === '#f8fafc'
      ? 'rgba(0,0,0,0.58)'
      : 'rgba(255,255,255,0.45)';

    if (playerSurname) {
      // Smart display shortening for very long names without altering underlying DB identity
      const raw = playerSurname.trim().toUpperCase();
      const display = raw.length > 13 ? raw.slice(0, 12) + '.' : raw;
      bCtx.font = '900 36px "Segoe UI", system-ui, sans-serif';
      bCtx.textAlign = 'center';
      bCtx.textBaseline = 'middle';
      bCtx.lineWidth = 5;
      bCtx.strokeStyle = strokeCol;
      bCtx.strokeText(display, 160, 56);
      bCtx.fillStyle = kit.numberColor;
      bCtx.fillText(display, 160, 56);
    }

    bCtx.font = '900 144px "Segoe UI", system-ui, sans-serif';
    bCtx.textAlign = 'center';
    bCtx.textBaseline = 'middle';
    bCtx.lineWidth = 8;
    bCtx.strokeStyle = strokeCol;
    const numStr = String(jerseyNumber);
    bCtx.strokeText(numStr, 160, 166);
    bCtx.fillStyle = kit.numberColor;
    bCtx.fillText(numStr, 160, 166);

    // Subtle lower team identification tag
    bCtx.font = '800 24px "Segoe UI", system-ui, sans-serif';
    bCtx.lineWidth = 3;
    bCtx.strokeText(team.shortCode, 160, 266);
    bCtx.fillStyle = kit.accent;
    bCtx.fillText(team.shortCode, 160, 266);
  }
  const backTex = new THREE.CanvasTexture(backCanvas);
  backTex.colorSpace = THREE.SRGBColorSpace;
  backTex.anisotropy = 4;
  const backMat = new THREE.MeshBasicMaterial({
    map: backTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  const backGeo = new THREE.PlaneGeometry(0.25, 0.25);
  const backMesh = new THREE.Mesh(backGeo, backMat);
  backMesh.rotation.y = Math.PI;
  backMesh.position.set(0, 0.025, -0.132);
  group.add(backMesh);
  disposables.push(backTex, backMat, backGeo);

  return {
    group,
    dispose(): void {
      disposables.forEach((d) => d.dispose());
    },
  };
}

/** Crisp inline SVG country flag data URL (renders cleanly on Windows/macOS/Linux without missing emoji fonts). */
export function getTeamFlagDataUrl(teamId: string): string {
  const cached = flagDataUrlCache.get(teamId);
  if (cached) return cached;

  const team = getTeamKit(teamId);
  const c = team.flagColors;
  let body = '';

  if (team.flagStyle === 'tricolor_h') {
    body = `
      <rect width="48" height="11" y="0" fill="${c[0]}"/>
      <rect width="48" height="10" y="11" fill="${c[1]}"/>
      <rect width="48" height="11" y="21" fill="${c[2]}"/>
      ${c[3] ? `<circle cx="24" cy="16" r="4" fill="none" stroke="${c[3]}" stroke-width="1.6"/>` : ''}
    `;
  } else if (team.flagStyle === 'tricolor_v') {
    body = `
      <rect width="16" height="32" x="0" fill="${c[0]}"/>
      <rect width="16" height="32" x="16" fill="${c[1]}"/>
      <rect width="16" height="32" x="32" fill="${c[2]}"/>
    `;
  } else if (team.flagStyle === 'disc') {
    body = `
      <rect width="48" height="32" fill="${c[0]}"/>
      <circle cx="21" cy="16" r="8" fill="${c[1]}"/>
    `;
  } else if (team.flagStyle === 'cross') {
    body = `
      <rect width="48" height="32" fill="${c[0]}"/>
      <rect width="48" height="6" y="13" fill="${c[1]}"/>
      <rect width="6" height="32" x="21" fill="${c[1]}"/>
    `;
  } else if (team.flagStyle === 'union_canton') {
    body = `
      <rect width="48" height="32" fill="${c[0]}"/>
      <rect width="20" height="14" fill="${c[0]}"/>
      <rect width="20" height="3" y="5.5" fill="${c[1]}"/>
      <rect width="3" height="14" x="8.5" fill="${c[1]}"/>
      <rect width="20" height="1.5" y="6.25" fill="${c[2]}"/>
      <rect width="1.5" height="14" x="9.25" fill="${c[2]}"/>
      <circle cx="34" cy="9" r="2" fill="${c[3] ?? c[1]}"/>
      <circle cx="38" cy="17" r="2" fill="${c[3] ?? c[1]}"/>
      <circle cx="32" cy="24" r="2.2" fill="${c[3] ?? c[1]}"/>
    `;
  } else if (team.flagStyle === 'y_flag') {
    body = `
      <rect width="48" height="16" y="0" fill="${c[0]}"/>
      <rect width="48" height="16" y="16" fill="${c[2]}"/>
      <path d="M0,0 L20,16 L0,32 Z" fill="#111"/>
      <path d="M0,4 L18,16 L48,16" fill="none" stroke="${c[1]}" stroke-width="6"/>
      <path d="M0,28 L18,16" fill="none" stroke="${c[1]}" stroke-width="6"/>
    `;
  } else {
    body = `
      <rect width="48" height="32" fill="${c[0]}"/>
      <rect width="12" height="32" x="0" fill="${c[1]}"/>
      ${c[2] ? `<rect width="48" height="6" y="26" fill="${c[2]}"/>` : ''}
    `;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 32">${body}<rect width="48" height="32" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="1"/></svg>`;
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  flagDataUrlCache.set(teamId, url);
  return url;
}

/**
 * Generates an original stylized SVG portrait badge in the player's national jersey colors
 * with initials & jersey number (zero hotlinked or unlicensed third-party photographs).
 */
export function getPlayerPortraitDataUrl(
  fullName: string,
  teamId: string,
  jerseyNumber: number | null,
  format: MatchFormat = 'T20',
): string {
  const kit = getTeamKitPalette(teamId, format);
  const parts = fullName.trim().split(/\s+/);
  const initials =
    parts.length >= 2
      ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
      : fullName.slice(0, 2).toUpperCase();
  const num = jerseyNumber !== null ? `#${jerseyNumber}` : '';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${kit.primary}"/>
        <stop offset="100%" stop-color="${kit.secondary}"/>
      </linearGradient>
    </defs>
    <rect width="64" height="64" rx="12" fill="url(#bg)"/>
    <circle cx="32" cy="24" r="11" fill="rgba(255,255,255,0.18)"/>
    <path d="M12,62 C14,44 50,44 52,62 Z" fill="rgba(0,0,0,0.25)"/>
    <rect x="0" y="56" width="64" height="8" fill="${kit.accent}"/>
    <text x="32" y="34" text-anchor="middle" font-family="Segoe UI,system-ui,sans-serif" font-size="20" font-weight="900" fill="${kit.numberColor}">${initials}</text>
    ${num ? `<text x="32" y="52" text-anchor="middle" font-family="Segoe UI,system-ui,sans-serif" font-size="11" font-weight="800" fill="${kit.numberColor}" opacity="0.92">${num}</text>` : ''}
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
