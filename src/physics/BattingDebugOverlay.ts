import * as THREE from 'three';
import type { BatTransformSample, PhysicalContactResult } from './BatBallCollider';

/**
 * Optional 3D Batting Physics Debug Visualizer (disabled by default in normal play).
 * Displays live oriented bat collider OBB, contact point marker, and swing direction arrow.
 */
export class BattingDebugOverlay {
  readonly group = new THREE.Group();
  private readonly batBox: THREE.Mesh;
  private readonly batWire: THREE.LineSegments;
  private readonly contactDot: THREE.Mesh;
  private readonly contactMat: THREE.MeshBasicMaterial;
  private readonly swingArrow: THREE.ArrowHelper;
  private enabled = false;

  constructor() {
    this.group.name = 'batting_physics_debug';
    this.group.visible = false;

    const unitGeo = new THREE.BoxGeometry(2, 2, 2);
    const boxMat = new THREE.MeshBasicMaterial({
      color: '#22d3ee',
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    });
    this.batBox = new THREE.Mesh(unitGeo, boxMat);
    this.group.add(this.batBox);

    const edges = new THREE.EdgesGeometry(unitGeo);
    const wireMat = new THREE.LineBasicMaterial({ color: '#67e8f9' });
    this.batWire = new THREE.LineSegments(edges, wireMat);
    this.batBox.add(this.batWire);

    const dotGeo = new THREE.SphereGeometry(0.085, 14, 10);
    this.contactMat = new THREE.MeshBasicMaterial({ color: '#10b981' });
    this.contactDot = new THREE.Mesh(dotGeo, this.contactMat);
    this.contactDot.visible = false;
    this.group.add(this.contactDot);

    this.swingArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 0, -1),
      new THREE.Vector3(0, 1, 8.2),
      1.6,
      0xfacc15,
      0.32,
      0.18,
    );
    this.swingArrow.visible = false;
    this.group.add(this.swingArrow);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.group.visible = enabled;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  toggle(): boolean {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  updateBat(bat: BatTransformSample): void {
    if (!this.enabled) return;
    this.batBox.position.copy(bat.center);
    this.batBox.quaternion.copy(bat.quaternion);
    this.batBox.scale.copy(bat.halfExtents);
  }

  showContact(result: PhysicalContactResult): void {
    if (!this.enabled) return;
    this.contactDot.visible = true;
    this.contactDot.position.copy(result.contactPoint);
    this.contactMat.color.set(
      !result.hit
        ? '#ef4444'
        : result.isEdge
          ? '#f59e0b'
          : '#10b981',
    );
    this.swingArrow.visible = true;
    this.swingArrow.position.copy(result.contactPoint);
    this.swingArrow.setDirection(result.swingDirection.clone().normalize());
    this.swingArrow.setLength(result.hit ? Math.max(0.8, result.exitSpeedKmh / 58) : 1.0);
  }

  clearContact(): void {
    this.contactDot.visible = false;
    this.swingArrow.visible = false;
  }

  dispose(): void {
    this.batBox.geometry.dispose();
    (this.batBox.material as THREE.Material).dispose();
    this.batWire.geometry.dispose();
    (this.batWire.material as THREE.Material).dispose();
    this.contactDot.geometry.dispose();
    this.contactMat.dispose();
  }
}
