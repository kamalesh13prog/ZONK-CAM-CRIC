import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { assetRegistry } from '@/assets/assetStore';
import {
  generateModelFromImages,
  type MultiAngleReferenceImages,
} from '@/assets/ai3dService';
import {
  cloneGltfInstance,
  disposeObject3D,
  normalizeModelTransform,
  parseGltfFromBuffer,
  renderAssetThumbnail,
  type LoadedGltfAsset,
} from '@/assets/gltfAssetLoader';
import {
  ASSET_CATEGORIES,
  CRICKET_ANIMATION_STATES,
  type AssetCategory,
  type AssetMetadata,
  type AssetSourceType,
  type CricketAnimationState,
  type EnvironmentSlotId,
  type EquipmentSlotId,
  type PlayerSlotId,
  type StadiumSlotId,
} from '@/assets/types';
import {
  buildAnimationClipFromPoseFrames,
  exportPoseClipToGlb,
  extractPoseFramesFromVideo,
  triggerBinaryDownload,
} from '@/assets/videoMotionService';
import { CricketAnimationStateMachine } from '@/animations/CricketAnimationStateMachine';
import { TEAM_KITS } from '@/jerseys/teamKits';

type StudioTab = 'import' | 'image3d' | 'video' | 'library';

const PLAYER_SLOTS: Array<{ id: PlayerSlotId; label: string }> = [
  { id: 'striker', label: 'Striker (Batter)' },
  { id: 'nonstriker', label: 'Non-Striker' },
  { id: 'bowler', label: 'Bowler' },
  { id: 'wicketkeeper', label: 'Wicketkeeper' },
  { id: 'fielder_cover', label: 'Fielder (Cover)' },
  { id: 'fielder_midoff', label: 'Fielder (Mid-Off)' },
  { id: 'fielder_midon', label: 'Fielder (Mid-On)' },
  { id: 'umpire', label: 'Umpire' },
];

const EQUIPMENT_SLOTS: Array<{ id: EquipmentSlotId; label: string }> = [
  { id: 'bat', label: 'Cricket Bat' },
  { id: 'helmet', label: 'Helmet' },
  { id: 'gloves', label: 'Gloves' },
  { id: 'pads', label: 'Leg Pads' },
  { id: 'shoes', label: 'Cricket Shoes' },
  { id: 'stumps', label: 'Stumps & Bails' },
];

const STADIUM_SLOTS: Array<{ id: StadiumSlotId; label: string }> = [
  { id: 'pavilion', label: 'Pavilion' },
  { id: 'grandstand', label: 'Grandstand' },
  { id: 'floodlights', label: 'Floodlights' },
  { id: 'ad_boards', label: 'Ad Boards' },
  { id: 'sight_screen', label: 'Sight Screen' },
  { id: 'dressing_room', label: 'Dressing Room' },
  { id: 'scoreboard', label: 'Scoreboard' },
  { id: 'pitch_props', label: 'Pitch / Boundary Props' },
];

const ENV_SLOTS: Array<{ id: EnvironmentSlotId; label: string }> = [
  { id: 'trees', label: 'Trees / Foliage' },
  { id: 'boundary_decor', label: 'Boundary Decorations' },
  { id: 'outer_buildings', label: 'Outer Buildings' },
];

function formatBytes(bytes: number): string {
  if (!bytes) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

/**
 * Interactive 3D Asset Studio modal enabling:
 * 1. Real GLB/GLTF import, inspection, thumbnail generation, animation preview & slot assignment
 * 2. Image-to-3D generation workflow via external AI 3D service (Tripo3D OpenAPI v2 / proxy)
 * 3. Video-to-Animation workflow using MediaPipe Pose Landmarker + GLB export
 * 4. Persistent Asset Library with replace/delete & manifest export
 */
export class AssetStudioModal {
  private readonly root: HTMLElement;
  private readonly overlay: HTMLDivElement;
  private readonly previewCanvas: HTMLCanvasElement;
  private readonly statusBar: HTMLDivElement;
  private readonly metaBox: HTMLDivElement;
  private readonly animSelect: HTMLSelectElement;
  private readonly animPlayBtn: HTMLButtonElement;
  private readonly animSpeedInput: HTMLInputElement;
  private readonly categorySelect: HTMLSelectElement;
  private readonly assetNameInput: HTMLInputElement;
  private readonly slotTypeSelect: HTMLSelectElement;
  private readonly slotTargetSelect: HTMLSelectElement;
  private readonly saveAssignBtn: HTMLButtonElement;
  private readonly libraryGrid: HTMLDivElement;
  private readonly libCountEl: HTMLSpanElement;

  private isOpen = false;
  private disposed = false;

  // Currently staged GLB asset inside the previewer
  private stagedBuffer: ArrayBuffer | null = null;
  private stagedFileName = '';
  private stagedSourceType: AssetSourceType = 'imported_glb';
  private stagedReplaceId: string | null = null;
  private stagedAsset: LoadedGltfAsset | null = null;
  private stagedRoot: THREE.Group | null = null;
  private stagedSkeletonHelper: THREE.SkeletonHelper | null = null;
  private stagedFsm: CricketAnimationStateMachine | null = null;
  private animPlaying = true;
  private showWireframe = false;
  private showSkeleton = false;

  // Previewer Three.js context (created lazily when opened)
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private controls: OrbitControls | null = null;
  private rafId: number | null = null;
  private lastTs = 0;

  // Image-to-3D staged files
  private refFiles: Partial<MultiAngleReferenceImages> = {};
  private aiAbort: AbortController | null = null;

  // Video-to-Animation state
  private videoFile: File | null = null;
  private lastExtractedClip: THREE.AnimationClip | null = null;

  private readonly unsubRegistry: () => void;

  constructor(root: HTMLElement) {
    this.root = root;
    this.overlay = document.createElement('div');
    this.overlay.className = 'as-overlay';
    this.overlay.hidden = true;
    this.overlay.innerHTML = this.buildMarkup();

    this.previewCanvas = this.overlay.querySelector('[data-as="canvas"]') as HTMLCanvasElement;
    this.statusBar = this.overlay.querySelector('[data-as="status"]') as HTMLDivElement;
    this.metaBox = this.overlay.querySelector('[data-as="meta"]') as HTMLDivElement;
    this.animSelect = this.overlay.querySelector('[data-as="anim-select"]') as HTMLSelectElement;
    this.animPlayBtn = this.overlay.querySelector('[data-as="anim-play"]') as HTMLButtonElement;
    this.animSpeedInput = this.overlay.querySelector('[data-as="anim-speed"]') as HTMLInputElement;
    this.categorySelect = this.overlay.querySelector('[data-as="category"]') as HTMLSelectElement;
    this.assetNameInput = this.overlay.querySelector('[data-as="asset-name"]') as HTMLInputElement;
    this.slotTypeSelect = this.overlay.querySelector('[data-as="slot-type"]') as HTMLSelectElement;
    this.slotTargetSelect = this.overlay.querySelector('[data-as="slot-target"]') as HTMLSelectElement;
    this.saveAssignBtn = this.overlay.querySelector('[data-as="save-assign"]') as HTMLButtonElement;
    this.libraryGrid = this.overlay.querySelector('[data-as="library-grid"]') as HTMLDivElement;
    this.libCountEl = this.overlay.querySelector('[data-as="lib-count"]') as HTMLSpanElement;

    this.bindEvents();
    this.populateSlotTargets();
    this.renderLibrary();

    this.unsubRegistry = assetRegistry.onChange(() => {
      this.renderLibrary();
    });

    this.root.appendChild(this.overlay);
  }

  private buildMarkup(): string {
    const animOptions = CRICKET_ANIMATION_STATES.map(
      (s) => `<option value="${s.id}">${s.label}</option>`,
    ).join('');

    const catOptions = ASSET_CATEGORIES.map(
      (c) => `<option value="${c}">${c}</option>`,
    ).join('');

    return `
      <div class="as-modal" role="dialog" aria-modal="true" aria-label="3D Asset Studio">
        <header class="as-header">
          <div class="as-title-wrap">
            <span class="as-eyebrow">ZONK CAM · ASSET PIPELINE</span>
            <h2 class="as-title">3D Asset Studio</h2>
          </div>
          <nav class="as-tabs" role="tablist">
            <button type="button" class="as-tab is-active" data-as-tab="import">Import GLB</button>
            <button type="button" class="as-tab" data-as-tab="image3d">Image → 3D</button>
            <button type="button" class="as-tab" data-as-tab="video">Video → Anim</button>
            <button type="button" class="as-tab" data-as-tab="library">Library (<span data-as="lib-count">0</span>)</button>
          </nav>
          <button type="button" class="as-close" data-as="close" aria-label="Close Asset Studio">✕</button>
        </header>

        <div class="as-body">
          <!-- Left: Controls Panel -->
          <section class="as-left">
            <!-- TAB 1: IMPORT GLB -->
            <div class="as-pane" data-as-pane="import">
              <div class="as-dropzone" data-as="dropzone">
                <input type="file" accept=".glb,.gltf" data-as="glb-input" hidden />
                <strong>Drop .GLB / .GLTF here</strong>
                <span>or click to choose a real 3D model or animation clip</span>
              </div>

              <div class="as-field-grid">
                <label class="as-field">
                  <span>Asset Name</span>
                  <input type="text" data-as="asset-name" placeholder="e.g. India Striker Rig" />
                </label>
                <label class="as-field">
                  <span>Category</span>
                  <select data-as="category">${catOptions}</select>
                </label>
              </div>

              <div class="as-card-box">
                <div class="as-box-title">Assign To Game Slot</div>
                <div class="as-field-grid">
                  <label class="as-field">
                    <span>Target Group</span>
                    <select data-as="slot-type">
                      <option value="none">Save Only (No Slot)</option>
                      <option value="player">Player Slot</option>
                      <option value="all_players">All Pitch Players</option>
                      <option value="equipment">Equipment Slot</option>
                      <option value="stadium">Stadium Slot</option>
                      <option value="environment">Environment Slot</option>
                      <option value="team">Team Default Kit</option>
                      <option value="animation">Animation Override</option>
                    </select>
                  </label>
                  <label class="as-field">
                    <span>Slot</span>
                    <select data-as="slot-target"></select>
                  </label>
                </div>
                <button type="button" class="as-primary-btn" data-as="save-assign" disabled>
                  Save Asset to Library
                </button>
              </div>

              <div class="as-meta-box" data-as="meta">
                <div class="as-muted">No GLB staged yet. Import a <code>.glb</code> file or generate one via Image → 3D.</div>
              </div>
            </div>

            <!-- TAB 2: IMAGE TO 3D -->
            <div class="as-pane" data-as-pane="image3d" hidden>
              <div class="as-notice">
                <strong>External AI 3D Service Required:</strong> Three.js cannot synthesize 3D meshes from images by itself. Supply a Tripo3D OpenAPI v2 key (or your CORS proxy URL) to generate a real textured PBR <code>.glb</code> from JPG/PNG/WebP reference images.
              </div>

              <div class="as-ref-grid">
                <label class="as-ref-slot" data-ref-label="front">
                  <input type="file" accept="image/jpeg,image/png,image/webp" data-as-ref="front" hidden />
                  <span>Front *</span>
                </label>
                <label class="as-ref-slot" data-ref-label="left">
                  <input type="file" accept="image/jpeg,image/png,image/webp" data-as-ref="left" hidden />
                  <span>Left</span>
                </label>
                <label class="as-ref-slot" data-ref-label="back">
                  <input type="file" accept="image/jpeg,image/png,image/webp" data-as-ref="back" hidden />
                  <span>Back</span>
                </label>
                <label class="as-ref-slot" data-ref-label="right">
                  <input type="file" accept="image/jpeg,image/png,image/webp" data-as-ref="right" hidden />
                  <span>Right</span>
                </label>
              </div>

              <div class="as-field-grid">
                <label class="as-field">
                  <span>Tripo3D API Key</span>
                  <input type="password" data-as="tripo-key" placeholder="tsk_… (session only)" autocomplete="off" />
                </label>
                <label class="as-field">
                  <span>Optional Proxy URL</span>
                  <input type="text" data-as="tripo-proxy" placeholder="https://api.tripo3d.ai/v2/openapi" />
                </label>
              </div>

              <div class="as-check-row">
                <label><input type="checkbox" data-as="ai-pbr" checked /> PBR Materials</label>
                <label><input type="checkbox" data-as="ai-rig" checked /> Auto-Rig Humanoid</label>
              </div>

              <div class="as-progress-wrap" data-as="ai-progress-wrap" hidden>
                <div class="as-progress-bar"><div class="as-progress-fill" data-as="ai-progress-fill"></div></div>
                <div class="as-progress-text" data-as="ai-progress-text">Idle</div>
              </div>

              <div class="as-btn-row">
                <button type="button" class="as-primary-btn" data-as="ai-generate">Generate 3D GLB</button>
                <button type="button" class="as-secondary-btn" data-as="ai-cancel" hidden>Cancel</button>
              </div>
            </div>

            <!-- TAB 3: VIDEO TO ANIMATION -->
            <div class="as-pane" data-as-pane="video" hidden>
              <div class="as-notice">
                <strong>Video-to-Animation Pipeline:</strong> Extracts 3D human pose landmarks via MediaPipe Pose Landmarker (loaded dynamically when run) and converts them to a reusable <code>THREE.AnimationClip</code> exported as <code>.glb</code>. Video is never used as a substitute for a 3D model.
              </div>

              <div class="as-dropzone as-dropzone--sm" data-as="video-drop">
                <input type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm" data-as="video-input" hidden />
                <strong>Upload Reference Video (.MP4 / .MOV / .WebM)</strong>
                <span data-as="video-meta">No video selected</span>
              </div>

              <video class="as-video-preview" data-as="video-el" controls muted playsinline hidden></video>

              <div class="as-field-grid">
                <label class="as-field">
                  <span>Target Cricket Action</span>
                  <select data-as="video-action">${animOptions}</select>
                </label>
                <label class="as-field">
                  <span>Sample FPS</span>
                  <select data-as="video-fps">
                    <option value="12">12 FPS (Fast)</option>
                    <option value="20" selected>20 FPS (Balanced)</option>
                    <option value="30">30 FPS (Smooth)</option>
                  </select>
                </label>
              </div>

              <div class="as-progress-wrap" data-as="vid-progress-wrap" hidden>
                <div class="as-progress-bar"><div class="as-progress-fill" data-as="vid-progress-fill"></div></div>
                <div class="as-progress-text" data-as="vid-progress-text">Idle</div>
              </div>

              <div class="as-btn-row">
                <button type="button" class="as-primary-btn" data-as="vid-extract">Extract Pose Clip</button>
                <button type="button" class="as-secondary-btn" data-as="vid-export" disabled>Export Clip GLB</button>
              </div>
              <div class="as-muted as-hint">
                Tip: Import a rigged player GLB first so extracted bone rotations match your target skeleton's bone names.
              </div>
            </div>

            <!-- TAB 4: LIBRARY -->
            <div class="as-pane" data-as-pane="library" hidden>
              <div class="as-lib-toolbar">
                <span class="as-muted">Saved GLB assets (IndexedDB + <code>/assets/manifest.json</code>)</span>
                <button type="button" class="as-secondary-btn" data-as="export-manifest">Export manifest.json</button>
              </div>
              <div class="as-library-grid" data-as="library-grid"></div>
            </div>
          </section>

          <!-- Right: Live 3D Model & Animation Preview -->
          <section class="as-right">
            <div class="as-viewport">
              <canvas data-as="canvas"></canvas>
              <div class="as-viewport-tools">
                <button type="button" class="as-chip" data-as="toggle-wire">Wireframe</button>
                <button type="button" class="as-chip" data-as="toggle-bones">Skeleton</button>
                <button type="button" class="as-chip" data-as="reset-view">Reset View</button>
              </div>
            </div>

            <div class="as-anim-bar">
              <select class="as-anim-select" data-as="anim-select">
                <option value="">No Animation Clips</option>
              </select>
              <button type="button" class="as-secondary-btn" data-as="anim-play" disabled>Pause</button>
              <label class="as-speed-wrap">
                <span>Speed</span>
                <input type="range" min="0.2" max="2.5" step="0.1" value="1" data-as="anim-speed" />
              </label>
            </div>

            <div class="as-status" data-as="status">Ready. Import a real .GLB/.GLTF asset or connect an AI 3D service.</div>
          </section>
        </div>
      </div>
    `;
  }

  private bindEvents(): void {
    this.overlay.querySelector('[data-as="close"]')?.addEventListener('click', () => this.close());
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.close();
    });

    this.overlay.querySelectorAll<HTMLButtonElement>('[data-as-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.asTab as StudioTab;
        this.switchTab(tab);
      });
    });

    // Dropzone & GLB file input
    const dropzone = this.overlay.querySelector('[data-as="dropzone"]') as HTMLDivElement;
    const glbInput = this.overlay.querySelector('[data-as="glb-input"]') as HTMLInputElement;
    dropzone.addEventListener('click', () => glbInput.click());
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('is-dragover');
    });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('is-dragover'));
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('is-dragover');
      const file = e.dataTransfer?.files?.[0];
      if (file) void this.loadLocalGlbFile(file);
    });
    glbInput.addEventListener('change', () => {
      const file = glbInput.files?.[0];
      if (file) void this.loadLocalGlbFile(file);
      glbInput.value = '';
    });

    this.slotTypeSelect.addEventListener('change', () => this.populateSlotTargets());
    this.saveAssignBtn.addEventListener('click', () => void this.handleSaveAndAssign());
    this.categorySelect.addEventListener('change', () => {
      if (this.stagedBuffer && this.stagedFileName) {
        void this.stageGlbBuffer(
          this.stagedBuffer,
          this.stagedFileName,
          this.stagedSourceType,
          this.stagedReplaceId,
        );
      }
    });

    // Preview controls
    this.animSelect.addEventListener('change', () => this.handleSelectClip());
    this.animPlayBtn.addEventListener('click', () => {
      this.animPlaying = !this.animPlaying;
      this.animPlayBtn.textContent = this.animPlaying ? 'Pause' : 'Play';
    });
    this.animSpeedInput.addEventListener('input', () => {
      this.stagedFsm?.setSpeed(Number(this.animSpeedInput.value));
    });
    this.overlay.querySelector('[data-as="toggle-wire"]')?.addEventListener('click', (e) => {
      this.showWireframe = !this.showWireframe;
      (e.currentTarget as HTMLButtonElement).classList.toggle('is-active', this.showWireframe);
      this.applyWireframe();
    });
    this.overlay.querySelector('[data-as="toggle-bones"]')?.addEventListener('click', (e) => {
      this.showSkeleton = !this.showSkeleton;
      (e.currentTarget as HTMLButtonElement).classList.toggle('is-active', this.showSkeleton);
      if (this.stagedSkeletonHelper) this.stagedSkeletonHelper.visible = this.showSkeleton;
    });
    this.overlay.querySelector('[data-as="reset-view"]')?.addEventListener('click', () => {
      this.frameStagedObject();
    });

    // Image -> 3D reference inputs
    this.overlay.querySelectorAll<HTMLInputElement>('[data-as-ref]').forEach((input) => {
      input.addEventListener('change', () => {
        const angle = input.dataset.asRef as keyof MultiAngleReferenceImages;
        const file = input.files?.[0];
        if (!file) return;
        this.refFiles[angle] = file;
        const label = this.overlay.querySelector(`[data-ref-label="${angle}"]`) as HTMLElement;
        const url = URL.createObjectURL(file);
        label.style.backgroundImage = `url(${url})`;
        label.classList.add('has-image');
      });
    });

    this.overlay.querySelector('[data-as="ai-generate"]')?.addEventListener('click', () => {
      void this.handleGenerateFromImages();
    });
    this.overlay.querySelector('[data-as="ai-cancel"]')?.addEventListener('click', () => {
      this.aiAbort?.abort();
    });

    // Video -> Anim controls
    const videoDrop = this.overlay.querySelector('[data-as="video-drop"]') as HTMLDivElement;
    const videoInput = this.overlay.querySelector('[data-as="video-input"]') as HTMLInputElement;
    videoDrop.addEventListener('click', () => videoInput.click());
    videoInput.addEventListener('change', () => {
      const file = videoInput.files?.[0];
      if (!file) return;
      this.videoFile = file;
      const metaEl = this.overlay.querySelector('[data-as="video-meta"]') as HTMLSpanElement;
      const videoEl = this.overlay.querySelector('[data-as="video-el"]') as HTMLVideoElement;
      metaEl.textContent = `${file.name} (${formatBytes(file.size)})`;
      videoEl.src = URL.createObjectURL(file);
      videoEl.hidden = false;
      this.setStatus(`Video loaded: ${file.name}. Ready to extract pose landmarks.`);
    });

    this.overlay.querySelector('[data-as="vid-extract"]')?.addEventListener('click', () => {
      void this.handleExtractVideoPose();
    });
    this.overlay.querySelector('[data-as="vid-export"]')?.addEventListener('click', () => {
      void this.handleExportPoseClip();
    });

    // Library manifest export
    this.overlay.querySelector('[data-as="export-manifest"]')?.addEventListener('click', () => {
      const json = assetRegistry.exportManifestJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'manifest.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.setStatus('Exported manifest.json for /public/assets/.');
    });
  }

  private switchTab(tab: StudioTab): void {
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-as-tab]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.asTab === tab);
    });
    this.overlay.querySelectorAll<HTMLDivElement>('[data-as-pane]').forEach((p) => {
      p.hidden = p.dataset.asPane !== tab;
    });
    if (tab === 'library') this.renderLibrary();
  }

  private populateSlotTargets(): void {
    const kind = this.slotTypeSelect.value;
    let options: Array<{ id: string; label: string }> = [];
    if (kind === 'player') options = PLAYER_SLOTS;
    else if (kind === 'all_players') options = [{ id: 'all', label: 'All 8 Pitch Slots' }];
    else if (kind === 'equipment') options = EQUIPMENT_SLOTS;
    else if (kind === 'stadium') options = STADIUM_SLOTS;
    else if (kind === 'environment') options = ENV_SLOTS;
    else if (kind === 'team') {
      options = Object.values(TEAM_KITS).map((t) => ({ id: t.id, label: `${t.name} (${t.shortCode})` }));
    } else if (kind === 'animation') {
      options = CRICKET_ANIMATION_STATES.map((s) => ({ id: s.id, label: s.label }));
    } else {
      options = [{ id: 'none', label: '—' }];
    }

    this.slotTargetSelect.innerHTML = options
      .map((o) => `<option value="${o.id}">${o.label}</option>`)
      .join('');
    this.slotTargetSelect.disabled = kind === 'none' || kind === 'all_players';
  }

  open(tab?: StudioTab): void {
    this.isOpen = true;
    this.overlay.hidden = false;
    if (tab) this.switchTab(tab);
    this.ensurePreviewRenderer();
    this.resizePreview();
    this.lastTs = performance.now();
    this.startLoop();
  }

  close(): void {
    this.isOpen = false;
    this.overlay.hidden = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  private ensurePreviewRenderer(): void {
    if (this.renderer) return;
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.previewCanvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.shadowMap.enabled = true;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0c121b');

    const hemi = new THREE.HemisphereLight('#dceeff', '#1e293b', 1.25);
    const key = new THREE.DirectionalLight('#fff4e0', 2.4);
    key.position.set(3.5, 5.5, 4.5);
    key.castShadow = true;
    const rim = new THREE.DirectionalLight('#7dd3fc', 1.0);
    rim.position.set(-4, 3, -3.5);
    const grid = new THREE.GridHelper(6, 12, '#334155', '#1e293b');
    this.scene.add(hemi, key, rim, grid);

    this.camera = new THREE.PerspectiveCamera(40, 16 / 10, 0.05, 120);
    this.camera.position.set(0, 1.45, 3.6);

    this.controls = new OrbitControls(this.camera, this.previewCanvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.target.set(0, 0.9, 0);
    this.controls.update();
  }

  private resizePreview(): void {
    if (!this.renderer || !this.camera) return;
    const rect = this.previewCanvas.parentElement?.getBoundingClientRect();
    const w = Math.max(rect?.width ?? 520, 120);
    const h = Math.max(rect?.height ?? 360, 120);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
  }

  private startLoop(): void {
    if (this.rafId !== null) return;
    const tick = (ts: number) => {
      if (this.disposed || !this.isOpen) {
        this.rafId = null;
        return;
      }
      const dt = Math.min(Math.max((ts - this.lastTs) / 1000, 0), 0.1);
      this.lastTs = ts;
      this.controls?.update();
      if (this.animPlaying && this.stagedFsm) {
        this.stagedFsm.update(dt);
      }
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private async loadLocalGlbFile(file: File): Promise<void> {
    if (!/\.(glb|gltf)$/i.test(file.name)) {
      this.setStatus('Unsupported file. Please choose a .glb or .gltf binary.', true);
      return;
    }
    try {
      const buffer = await file.arrayBuffer();
      await this.stageGlbBuffer(buffer, file.name, 'imported_glb', this.stagedReplaceId);
    } catch (err) {
      this.setStatus(`Failed to load GLB: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  }

  private async stageGlbBuffer(
    buffer: ArrayBuffer,
    fileName: string,
    sourceType: AssetSourceType,
    replaceId: string | null = null,
  ): Promise<void> {
    this.ensurePreviewRenderer();
    if (!this.scene) return;

    this.setStatus(`Parsing and validating ${fileName}…`);
    const category = this.categorySelect.value as AssetCategory;
    const loaded = await parseGltfFromBuffer(buffer, category);

    // Clear previous staged asset
    this.clearStaged();

    this.stagedBuffer = buffer;
    this.stagedFileName = fileName;
    this.stagedSourceType = sourceType;
    this.stagedReplaceId = replaceId;
    this.stagedAsset = loaded;

    const root = new THREE.Group();
    const display = cloneGltfInstance(loaded.scene);
    const targetH = category === 'players' ? 1.78 : category === 'equipment' ? 0.9 : 2.6;
    normalizeModelTransform(display, targetH);
    root.add(display);

    this.stagedRoot = root;
    this.scene.add(root);

    if (loaded.validation.hasSkeleton) {
      this.stagedSkeletonHelper = new THREE.SkeletonHelper(display);
      this.stagedSkeletonHelper.visible = this.showSkeleton;
      this.scene.add(this.stagedSkeletonHelper);
    }

    this.stagedFsm = new CricketAnimationStateMachine(display, loaded.animations);
    this.stagedFsm.setSpeed(Number(this.animSpeedInput.value));
    this.applyWireframe();
    this.populateClipDropdown(loaded.animations);
    this.frameStagedObject();

    if (!this.assetNameInput.value || !replaceId) {
      this.assetNameInput.value = fileName.replace(/\.(glb|gltf)$/i, '').replace(/[_-]+/g, ' ');
    }

    this.saveAssignBtn.disabled = !loaded.validation.isValid;
    this.saveAssignBtn.textContent = replaceId
      ? 'Replace Saved Asset'
      : 'Save Asset & Apply Assignment';

    this.renderValidationBox(loaded);
    this.setStatus(
      loaded.validation.isValid
        ? `Loaded ${fileName}: ${loaded.validation.triangleCount.toLocaleString()} tris, ${loaded.validation.boneCount} bones, ${loaded.validation.animationClips.length} clips.`
        : `Loaded with errors: ${loaded.validation.errors.join(' ')}`,
      !loaded.validation.isValid,
    );
  }

  private clearStaged(): void {
    if (this.stagedFsm) {
      this.stagedFsm.dispose();
      this.stagedFsm = null;
    }
    if (this.stagedSkeletonHelper && this.scene) {
      this.scene.remove(this.stagedSkeletonHelper);
      this.stagedSkeletonHelper.dispose();
      this.stagedSkeletonHelper = null;
    }
    if (this.stagedRoot && this.scene) {
      this.scene.remove(this.stagedRoot);
      disposeObject3D(this.stagedRoot);
      this.stagedRoot = null;
    }
    this.stagedAsset = null;
  }

  private frameStagedObject(): void {
    if (!this.stagedRoot || !this.camera || !this.controls) return;
    const box = new THREE.Box3().setFromObject(this.stagedRoot);
    if (box.isEmpty()) return;
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const maxDim = Math.max(size.x, size.y, size.z, 0.5);
    this.camera.position.set(maxDim * 0.9, center.y + maxDim * 0.35, maxDim * 2.15);
    this.controls.target.copy(center);
    this.controls.update();
  }

  private applyWireframe(): void {
    this.stagedRoot?.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if ('wireframe' in std) std.wireframe = this.showWireframe;
      }
    });
  }

  private populateClipDropdown(clips: THREE.AnimationClip[]): void {
    if (clips.length === 0) {
      this.animSelect.innerHTML = '<option value="">No Animation Clips</option>';
      this.animPlayBtn.disabled = true;
      return;
    }
    this.animSelect.innerHTML = clips
      .map((c) => `<option value="${c.name}">${c.name} (${c.duration.toFixed(2)}s)</option>`)
      .join('');
    this.animPlayBtn.disabled = false;
    this.handleSelectClip();
  }

  private handleSelectClip(): void {
    const name = this.animSelect.value;
    if (!name || !this.stagedFsm) return;
    this.stagedFsm.playClipByName(name, true, 0.18);
  }

  private renderValidationBox(loaded: LoadedGltfAsset): void {
    const v = loaded.validation;
    const warnHtml = v.warnings.length
      ? `<ul class="as-warn-list">${v.warnings.map((w) => `<li>⚠ ${w}</li>`).join('')}</ul>`
      : '';
    const errHtml = v.errors.length
      ? `<ul class="as-err-list">${v.errors.map((e) => `<li>✕ ${e}</li>`).join('')}</ul>`
      : '';
    const missingClipsNote =
      v.missingRecommendedClips.length > 0 && v.missingRecommendedClips.length < CRICKET_ANIMATION_STATES.length
        ? `<div class="as-muted">Missing clips: ${v.missingRecommendedClips.slice(0, 6).join(', ')}${v.missingRecommendedClips.length > 6 ? '…' : ''}</div>`
        : '';

    this.metaBox.innerHTML = `
      <div class="as-stat-grid">
        <div><span>File Size</span><strong>${formatBytes(v.fileSizeBytes)}</strong></div>
        <div><span>Triangles</span><strong>${v.triangleCount.toLocaleString()}</strong></div>
        <div><span>Meshes</span><strong>${v.meshCount}</strong></div>
        <div><span>Materials</span><strong>${v.materialCount}</strong></div>
        <div><span>Textures</span><strong>${v.textureCount}</strong></div>
        <div><span>Bones</span><strong>${v.boneCount}</strong></div>
        <div><span>Clips</span><strong>${v.animationClips.length}</strong></div>
        <div><span>Bounds</span><strong>${v.boundsSize.map((n) => n.toFixed(1)).join('×')}m</strong></div>
      </div>
      ${missingClipsNote}
      ${warnHtml}
      ${errHtml}
    `;
  }

  private async handleSaveAndAssign(): Promise<void> {
    if (!this.stagedBuffer || !this.stagedAsset) return;
    const category = this.categorySelect.value as AssetCategory;
    const id = this.stagedReplaceId || `asset_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const name = this.assetNameInput.value.trim() || this.stagedFileName;
    const thumbnailDataUrl = renderAssetThumbnail(this.stagedAsset.scene);

    const meta: AssetMetadata = {
      id,
      name,
      fileName: this.stagedFileName,
      category,
      sourceType: this.stagedSourceType,
      thumbnailDataUrl,
      validation: this.stagedAsset.validation,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await assetRegistry.saveAsset(meta, this.stagedBuffer);

    const slotType = this.slotTypeSelect.value;
    const slotTarget = this.slotTargetSelect.value;
    if (slotType === 'player') {
      await assetRegistry.assignPlayerSlot(slotTarget as PlayerSlotId, id);
    } else if (slotType === 'all_players') {
      await assetRegistry.assignAllPlayerSlots(id);
    } else if (slotType === 'equipment') {
      await assetRegistry.assignEquipmentSlot(slotTarget as EquipmentSlotId, id);
    } else if (slotType === 'stadium') {
      await assetRegistry.assignStadiumSlot(slotTarget as StadiumSlotId, id);
    } else if (slotType === 'environment') {
      await assetRegistry.assignEnvironmentSlot(slotTarget as EnvironmentSlotId, id);
    } else if (slotType === 'team') {
      await assetRegistry.assignTeamAsset(slotTarget, id);
    } else if (slotType === 'animation') {
      await assetRegistry.assignAnimationClip(slotTarget as CricketAnimationState, id);
    }

    this.stagedReplaceId = null;
    this.saveAssignBtn.textContent = 'Save Asset & Apply Assignment';
    this.setStatus(`Saved "${name}" to library${slotType !== 'none' ? ` and assigned to ${slotType}:${slotTarget}` : ''}.`);
  }

  private async handleGenerateFromImages(): Promise<void> {
    if (!this.refFiles.front) {
      this.setStatus('Please upload at least a Front reference image (JPG/PNG/WebP).', true);
      return;
    }

    const apiKey = (this.overlay.querySelector('[data-as="tripo-key"]') as HTMLInputElement).value.trim();
    const proxyUrl = (this.overlay.querySelector('[data-as="tripo-proxy"]') as HTMLInputElement).value.trim();
    const pbr = (this.overlay.querySelector('[data-as="ai-pbr"]') as HTMLInputElement).checked;
    const autoRig = (this.overlay.querySelector('[data-as="ai-rig"]') as HTMLInputElement).checked;

    const wrap = this.overlay.querySelector('[data-as="ai-progress-wrap"]') as HTMLDivElement;
    const fill = this.overlay.querySelector('[data-as="ai-progress-fill"]') as HTMLDivElement;
    const text = this.overlay.querySelector('[data-as="ai-progress-text"]') as HTMLDivElement;
    const cancelBtn = this.overlay.querySelector('[data-as="ai-cancel"]') as HTMLButtonElement;
    const genBtn = this.overlay.querySelector('[data-as="ai-generate"]') as HTMLButtonElement;

    wrap.hidden = false;
    cancelBtn.hidden = false;
    genBtn.disabled = true;
    this.aiAbort = new AbortController();

    try {
      const result = await generateModelFromImages(
        {
          front: this.refFiles.front,
          left: this.refFiles.left,
          back: this.refFiles.back,
          right: this.refFiles.right,
        },
        {
          provider: proxyUrl ? 'custom_proxy' : 'tripo3d',
          apiKey,
          baseUrl: proxyUrl || undefined,
          pbr,
          autoRig,
        },
        (u) => {
          fill.style.width = `${u.progress}%`;
          text.textContent = u.message;
          this.setStatus(u.message, u.stage === 'error');
        },
        this.aiAbort.signal,
      );

      this.switchTab('import');
      await this.stageGlbBuffer(result.glbBuffer, result.fileName, 'ai_tripo3d', null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      text.textContent = msg;
      this.setStatus(msg, true);
    } finally {
      cancelBtn.hidden = true;
      genBtn.disabled = false;
      this.aiAbort = null;
    }
  }

  private async handleExtractVideoPose(): Promise<void> {
    if (!this.videoFile) {
      this.setStatus('Please upload an MP4, MOV, or WebM reference video first.', true);
      return;
    }

    const action = (this.overlay.querySelector('[data-as="video-action"]') as HTMLSelectElement)
      .value as CricketAnimationState;
    const fps = Number(
      (this.overlay.querySelector('[data-as="video-fps"]') as HTMLSelectElement).value,
    );

    const wrap = this.overlay.querySelector('[data-as="vid-progress-wrap"]') as HTMLDivElement;
    const fill = this.overlay.querySelector('[data-as="vid-progress-fill"]') as HTMLDivElement;
    const text = this.overlay.querySelector('[data-as="vid-progress-text"]') as HTMLDivElement;
    const exportBtn = this.overlay.querySelector('[data-as="vid-export"]') as HTMLButtonElement;
    const extractBtn = this.overlay.querySelector('[data-as="vid-extract"]') as HTMLButtonElement;

    wrap.hidden = false;
    extractBtn.disabled = true;

    try {
      const frames = await extractPoseFramesFromVideo(this.videoFile, fps, (p) => {
        fill.style.width = `${p.progress}%`;
        text.textContent = p.message;
        this.setStatus(p.message);
      });

      const bones = this.stagedAsset?.bones ?? {};
      const clip = buildAnimationClipFromPoseFrames(frames, action, bones);
      this.lastExtractedClip = clip;

      if (this.stagedFsm) {
        this.stagedFsm.setClipForState(action, clip);
        this.stagedFsm.playClipByName(clip.name, true, 0.2);
        this.populateClipDropdown(this.stagedFsm.getAvailableClips());
      }

      exportBtn.disabled = false;
      this.setStatus(
        Object.keys(bones).length > 0
          ? `Extracted "${action}" clip (${clip.duration.toFixed(2)}s, ${clip.tracks.length} bone tracks) and applied to preview.`
          : `Extracted ${frames.length} pose frames (${action}). Load a rigged player GLB to preview bone tracks before exporting.`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      text.textContent = msg;
      this.setStatus(msg, true);
    } finally {
      extractBtn.disabled = false;
    }
  }

  private async handleExportPoseClip(): Promise<void> {
    if (!this.lastExtractedClip) return;
    try {
      const buffer = await exportPoseClipToGlb(
        this.stagedAsset?.scene ?? null,
        this.lastExtractedClip,
      );
      const fileName = `${this.lastExtractedClip.name}_anim.glb`;
      triggerBinaryDownload(buffer, fileName);
      this.setStatus(`Exported ${fileName} (${formatBytes(buffer.byteLength)}).`);
    } catch (err) {
      this.setStatus(`Export failed: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  }

  private renderLibrary(): void {
    const assets = assetRegistry.listAssets();
    const assignments = assetRegistry.getAssignments();
    this.libCountEl.textContent = String(assets.length);

    if (assets.length === 0) {
      this.libraryGrid.innerHTML =
        '<div class="as-muted as-empty">No GLB assets saved yet. Import a .glb file or generate one via Image → 3D.</div>';
      return;
    }

    const assignedTags = (id: string): string[] => {
      const tags: string[] = [];
      for (const [k, v] of Object.entries(assignments.players)) if (v === id) tags.push(`P:${k}`);
      for (const [k, v] of Object.entries(assignments.equipment)) if (v === id) tags.push(`EQ:${k}`);
      for (const [k, v] of Object.entries(assignments.stadium)) if (v === id) tags.push(`ST:${k}`);
      for (const [k, v] of Object.entries(assignments.environment)) if (v === id) tags.push(`EN:${k}`);
      for (const [k, v] of Object.entries(assignments.teams)) if (v === id) tags.push(`TM:${k}`);
      for (const [k, v] of Object.entries(assignments.animations)) if (v === id) tags.push(`AN:${k}`);
      return tags;
    };

    this.libraryGrid.innerHTML = assets
      .map((a) => {
        const tags = assignedTags(a.id);
        const thumb = a.thumbnailDataUrl
          ? `<img src="${a.thumbnailDataUrl}" alt="${a.name}" />`
          : `<div class="as-no-thumb">${a.category.toUpperCase()}</div>`;
        return `
          <div class="as-lib-card" data-asset-id="${a.id}">
            <div class="as-lib-thumb">${thumb}</div>
            <div class="as-lib-info">
              <strong>${a.name}</strong>
              <span>${a.category} · ${formatBytes(a.validation.fileSizeBytes)} · ${a.validation.triangleCount.toLocaleString()} tris</span>
              ${tags.length ? `<div class="as-tag-row">${tags.slice(0, 3).map((t) => `<span class="as-tag">${t}</span>`).join('')}</div>` : ''}
            </div>
            <div class="as-lib-actions">
              <button type="button" data-lib-act="preview" data-id="${a.id}">Preview</button>
              <button type="button" data-lib-act="replace" data-id="${a.id}">Replace</button>
              <button type="button" data-lib-act="delete" data-id="${a.id}">Delete</button>
            </div>
          </div>
        `;
      })
      .join('');

    this.libraryGrid.querySelectorAll<HTMLButtonElement>('[data-lib-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.id!;
        const act = btn.dataset.libAct;
        void this.handleLibraryAction(act!, id);
      });
    });
  }

  private async handleLibraryAction(action: string, id: string): Promise<void> {
    const meta = assetRegistry.getAsset(id);
    if (!meta) return;

    if (action === 'delete') {
      await assetRegistry.deleteAsset(id);
      this.setStatus(`Removed "${meta.name}" from library.`);
      return;
    }

    if (action === 'replace') {
      this.categorySelect.value = meta.category;
      this.assetNameInput.value = meta.name;
      this.stagedReplaceId = id;
      this.switchTab('import');
      this.saveAssignBtn.textContent = 'Replace Saved Asset';
      this.setStatus(`Drop a new .GLB file to replace "${meta.name}" without losing slot assignments.`);
      return;
    }

    if (action === 'preview') {
      const buf = await assetRegistry.loadBinary(id);
      if (!buf) {
        this.setStatus(`Binary not found for "${meta.name}".`, true);
        return;
      }
      this.categorySelect.value = meta.category;
      this.assetNameInput.value = meta.name;
      this.switchTab('import');
      await this.stageGlbBuffer(buf, meta.fileName, meta.sourceType, id);
    }
  }

  private setStatus(msg: string, isError = false): void {
    this.statusBar.textContent = msg;
    this.statusBar.classList.toggle('is-error', isError);
  }

  dispose(): void {
    this.disposed = true;
    this.close();
    this.aiAbort?.abort();
    this.unsubRegistry();
    this.clearStaged();
    this.controls?.dispose();
    this.renderer?.dispose();
    this.renderer = null;
    this.overlay.remove();
  }
}
