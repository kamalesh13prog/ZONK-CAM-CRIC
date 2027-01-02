import { FIELD_FORMATIONS } from '@/ai/FieldingAI';
import type { FieldFormationId } from '@/ai/types';

/**
 * Compact broadcast Field-Map mini radar (SVG) showing:
 * - Oval ground, 30-yard circle, pitch strip
 * - All 11 fielding players (bowler, keeper, 9 fielders, mirrored for left-handed striker)
 * - Live chosen shot direction arrow
 */
export class FieldMapWidget {
  readonly el: HTMLDivElement;
  private readonly svg: SVGSVGElement;
  private lastKey = '';

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'fm-radar';
    this.el.setAttribute('aria-label', 'Field placement map');
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.setAttribute('viewBox', '-72 -78 144 156');
    this.svg.classList.add('fm-svg');
    this.el.appendChild(this.svg);
    this.update('powerplay', null, false);
  }

  update(
    formationId: FieldFormationId,
    shotDirDeg: number | null,
    isLeftHanded = false,
  ): void {
    const key = `${formationId}|${shotDirDeg ?? 'n'}|${isLeftHanded ? 'L' : 'R'}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    const form = FIELD_FORMATIONS[formationId] ?? FIELD_FORMATIONS.powerplay;
    const mirror = isLeftHanded ? -1 : 1;

    // Stadium coords: +X off side, -Z bowler end (top of radar!), +Z keeper end (bottom)
    const fieldDots = form.spots
      .map((s) => {
        const cx = (s.x * mirror).toFixed(1);
        const cy = s.z.toFixed(1);
        return `<circle cx="${cx}" cy="${cy}" r="3.4" fill="#38bdf8" stroke="#0b1b2d" stroke-width="1"/>`;
      })
      .join('');

    let arrow = '';
    if (shotDirDeg !== null) {
      const rad = (shotDirDeg * Math.PI) / 180;
      const len = 48;
      const tx = Math.sin(rad) * len;
      const ty = 8.8 - Math.cos(rad) * len;
      arrow = `
        <line x1="0" y1="8.8" x2="${tx.toFixed(1)}" y2="${ty.toFixed(1)}" stroke="#bef239" stroke-width="2.6" stroke-linecap="round"/>
        <circle cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="3.5" fill="#bef239"/>
      `;
    }

    this.svg.innerHTML = `
      <ellipse cx="0" cy="0" rx="66" ry="73" fill="#0d4a2f" stroke="rgba(255,255,255,0.45)" stroke-width="1.6"/>
      <ellipse cx="0" cy="0" rx="28" ry="29" fill="none" stroke="rgba(255,255,255,0.38)" stroke-dasharray="3 2.5" stroke-width="1"/>
      <rect x="-2.2" y="-11" width="4.4" height="22" rx="1" fill="#e5d0ab"/>
      ${arrow}
      <circle cx="0" cy="-12.5" r="3.1" fill="#60a5fa" stroke="#0b1b2d" stroke-width="1"/>
      <circle cx="0" cy="12.2" r="3.1" fill="#facc15" stroke="#0b1b2d" stroke-width="1"/>
      <circle cx="-0.4" cy="8.8" r="2.8" fill="#ffffff"/>
      ${fieldDots}
    `;
  }
}
