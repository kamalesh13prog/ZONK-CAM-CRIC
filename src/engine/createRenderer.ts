import * as THREE from 'three';
import { probeWebGL, probeWebGPU } from './capabilities';
import type { EngineCapabilities, GraphicsSettings, RenderBackend } from '@/core/types';

export interface UnifiedRenderer {
  readonly kind: RenderBackend;
  readonly isWebGPURenderer: boolean;
  readonly rawWebGLRenderer?: THREE.WebGLRenderer;
  readonly domElement: HTMLCanvasElement;
  readonly info: {
    render: {
      calls: number;
      drawCalls?: number;
      triangles: number;
    };
    memory: {
      geometries: number;
      textures: number;
    };
  };
  getFrameMetrics(): {
    drawCalls: number;
    triangles: number;
    geometries: number;
    textures: number;
  };
  readonly shadowMap: {
    enabled: boolean;
    type: THREE.ShadowMapType;
  };
  toneMapping: THREE.ToneMapping;
  toneMappingExposure: number;
  setPixelRatio(value: number): void;
  setSize(width: number, height: number, updateStyle?: boolean): void;
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  dispose(): void;
}

export interface CreateRendererOptions {
  canvas: HTMLCanvasElement;
  graphics: GraphicsSettings;
  preferWebGPU: boolean;
}

export interface CreateRendererResult {
  renderer: UnifiedRenderer;
  capabilities: EngineCapabilities;
}

interface WebGPURendererLike {
  readonly domElement: HTMLCanvasElement;
  readonly backend?: {
    isWebGPUBackend?: boolean;
    isWebGLBackend?: boolean;
  };
  readonly info: UnifiedRenderer['info'];
  readonly shadowMap: UnifiedRenderer['shadowMap'];
  toneMapping: THREE.ToneMapping;
  toneMappingExposure: number;
  init(): Promise<void>;
  setPixelRatio(value: number): void;
  setSize(width: number, height: number, updateStyle?: boolean): void;
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  dispose(): void;
}

function getHardwareConcurrency(): number {
  return typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
    ? navigator.hardwareConcurrency
    : 0;
}

function applyCommonSettings(renderer: UnifiedRenderer, graphics: GraphicsSettings): void {
  const dpr = Math.min(window.devicePixelRatio || 1, graphics.pixelRatioCap);
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = graphics.toneMappingExposure;
  renderer.shadowMap.enabled = graphics.shadowsEnabled;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
}

function wrapWebGPURenderer(
  instance: WebGPURendererLike,
  kind: RenderBackend,
): UnifiedRenderer {
  return {
    kind,
    isWebGPURenderer: true,
    domElement: instance.domElement,
    get info() {
      return instance.info;
    },
    getFrameMetrics() {
      return {
        drawCalls: instance.info.render.drawCalls ?? instance.info.render.calls,
        triangles: instance.info.render.triangles,
        geometries: instance.info.memory.geometries,
        textures: instance.info.memory.textures,
      };
    },
    get shadowMap() {
      return instance.shadowMap;
    },
    get toneMapping() {
      return instance.toneMapping;
    },
    set toneMapping(value: THREE.ToneMapping) {
      instance.toneMapping = value;
    },
    get toneMappingExposure() {
      return instance.toneMappingExposure;
    },
    set toneMappingExposure(value: number) {
      instance.toneMappingExposure = value;
    },
    setPixelRatio(value: number) {
      instance.setPixelRatio(value);
    },
    setSize(width: number, height: number, updateStyle?: boolean) {
      instance.setSize(width, height, updateStyle);
    },
    render(scene: THREE.Scene, camera: THREE.Camera) {
      instance.render(scene, camera);
    },
    dispose() {
      instance.dispose();
    },
  };
}

function wrapWebGLRenderer(instance: THREE.WebGLRenderer): UnifiedRenderer {
  const isWebGL2 = instance.capabilities.isWebGL2;
  return {
    kind: isWebGL2 ? 'webgl2' : 'webgl',
    isWebGPURenderer: false,
    rawWebGLRenderer: instance,
    domElement: instance.domElement,
    get info() {
      return instance.info;
    },
    getFrameMetrics() {
      return {
        drawCalls: instance.info.render.calls,
        triangles: instance.info.render.triangles,
        geometries: instance.info.memory.geometries,
        textures: instance.info.memory.textures,
      };
    },
    get shadowMap() {
      return instance.shadowMap;
    },
    get toneMapping() {
      return instance.toneMapping;
    },
    set toneMapping(value: THREE.ToneMapping) {
      instance.toneMapping = value;
    },
    get toneMappingExposure() {
      return instance.toneMappingExposure;
    },
    set toneMappingExposure(value: number) {
      instance.toneMappingExposure = value;
    },
    setPixelRatio(value: number) {
      instance.setPixelRatio(value);
    },
    setSize(width: number, height: number, updateStyle?: boolean) {
      instance.setSize(width, height, updateStyle);
    },
    render(scene: THREE.Scene, camera: THREE.Camera) {
      instance.render(scene, camera);
    },
    dispose() {
      instance.dispose();
    },
  };
}

/**
 * Creates the optimal Three.js renderer:
 * 1. Tries Three.js WebGPURenderer when preferWebGPU is true and navigator.gpu exposes an adapter.
 * 2. Falls back to WebGL 2 (or WebGL 1) automatically if WebGPU is unavailable or initialization fails.
 */
export async function createRenderer(
  options: CreateRendererOptions,
): Promise<CreateRendererResult> {
  const { canvas, graphics, preferWebGPU } = options;
  const webglProbe = probeWebGL();
  const webgpuProbe = await probeWebGPU();

  let fallbackReason: string | null = null;

  if (preferWebGPU && webgpuProbe.supported) {
    try {
      const webgpuModule = await import('three/webgpu');
      const gpuRenderer = new webgpuModule.WebGPURenderer({
        canvas,
        antialias: graphics.antialias,
        powerPreference: 'high-performance',
        forceWebGL: false,
      }) as unknown as WebGPURendererLike;

      await gpuRenderer.init();

      const actualWebGPU = Boolean(gpuRenderer.backend?.isWebGPUBackend);
      const kind: RenderBackend = actualWebGPU
        ? 'webgpu'
        : webglProbe.webgl2
          ? 'webgl2'
          : 'webgl';

      const wrapped = wrapWebGPURenderer(gpuRenderer, kind);
      applyCommonSettings(wrapped, graphics);

      if (!actualWebGPU) {
        fallbackReason = 'WebGPURenderer initialized using WebGL backend fallback';
      }

      return {
        renderer: wrapped,
        capabilities: {
          webgpuSupported: webgpuProbe.supported,
          webgl2Supported: webglProbe.webgl2,
          activeBackend: kind,
          fallbackReason,
          adapterName: webgpuProbe.adapterName,
          maxTextureSize: 8192,
          devicePixelRatio: Math.min(window.devicePixelRatio || 1, graphics.pixelRatioCap),
          hardwareConcurrency: getHardwareConcurrency(),
        },
      };
    } catch (error) {
      fallbackReason =
        error instanceof Error
          ? `WebGPU init failed: ${error.message}`
          : 'WebGPU initialization failed';
    }
  } else if (!preferWebGPU) {
    fallbackReason = 'WebGL fallback selected manually';
  } else {
    fallbackReason = webgpuProbe.reason ?? 'WebGPU is not supported on this device';
  }

  if (!webglProbe.webgl1) {
    throw new Error(
      'Neither WebGPU nor WebGL is available in this browser. Enable hardware acceleration or use a modern browser.',
    );
  }

  const glRenderer = new THREE.WebGLRenderer({
    canvas,
    antialias: graphics.antialias,
    powerPreference: 'high-performance',
    alpha: false,
  });

  glRenderer.outputColorSpace = THREE.SRGBColorSpace;
  const wrapped = wrapWebGLRenderer(glRenderer);
  applyCommonSettings(wrapped, graphics);

  const gl = glRenderer.getContext();
  const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
  const glAdapterName = debugExt
    ? String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL))
    : gl.getParameter(gl.RENDERER) || 'WebGL Renderer';

  return {
    renderer: wrapped,
    capabilities: {
      webgpuSupported: webgpuProbe.supported,
      webgl2Supported: glRenderer.capabilities.isWebGL2,
      activeBackend: wrapped.kind,
      fallbackReason,
      adapterName: glAdapterName,
      maxTextureSize: glRenderer.capabilities.maxTextureSize,
      devicePixelRatio: Math.min(window.devicePixelRatio || 1, graphics.pixelRatioCap),
      hardwareConcurrency: getHardwareConcurrency(),
    },
  };
}
