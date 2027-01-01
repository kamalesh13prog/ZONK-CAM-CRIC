import type { RenderBackend } from '@/core/types';

export interface WebGPUProbeResult {
  supported: boolean;
  adapterName: string;
  reason: string | null;
}

/**
 * Probes WebGPU availability without throwing on unsupported browsers/devices.
 */
export async function probeWebGPU(): Promise<WebGPUProbeResult> {
  if (typeof navigator === 'undefined' || !('gpu' in navigator) || !navigator.gpu) {
    return {
      supported: false,
      adapterName: 'Unavailable',
      reason: 'Browser does not expose navigator.gpu',
    };
  }

  try {
    const adapter = await navigator.gpu.requestAdapter({
      powerPreference: 'high-performance',
    });

    if (!adapter) {
      return {
        supported: false,
        adapterName: 'Unavailable',
        reason: 'No compatible WebGPU adapter found',
      };
    }

    const info = adapter.info;
    const labelParts = [info?.vendor, info?.architecture, info?.description]
      .filter((part): part is string => Boolean(part && part.trim().length > 0));

    return {
      supported: true,
      adapterName: labelParts.length > 0 ? labelParts.join(' · ') : 'WebGPU Adapter',
      reason: null,
    };
  } catch (error) {
    return {
      supported: false,
      adapterName: 'Unavailable',
      reason: error instanceof Error ? error.message : 'WebGPU initialization failed',
    };
  }
}

export function probeWebGL(): { webgl2: boolean; webgl1: boolean } {
  if (typeof document === 'undefined') {
    return { webgl2: false, webgl1: false };
  }
  const testCanvas = document.createElement('canvas');
  const gl2 = testCanvas.getContext('webgl2');
  const gl1 = gl2 ? null : testCanvas.getContext('webgl');
  return {
    webgl2: Boolean(gl2),
    webgl1: Boolean(gl2 || gl1),
  };
}

export function formatBackendLabel(backend: RenderBackend): string {
  if (backend === 'webgpu') return 'WebGPU';
  if (backend === 'webgl2') return 'WebGL 2 Fallback';
  return 'WebGL Fallback';
}
