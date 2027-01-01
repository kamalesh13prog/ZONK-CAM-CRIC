export type Ai3dProvider = 'tripo3d' | 'custom_proxy';

export interface MultiAngleReferenceImages {
  front: File;
  left?: File;
  back?: File;
  right?: File;
}

export interface Ai3dGenerationConfig {
  provider: Ai3dProvider;
  apiKey: string;
  /** Optional proxy base URL (recommended in browsers to avoid CORS on external 3D APIs). */
  baseUrl?: string;
  modelVersion?: 'v2.5-20250123' | 'v2.0-20240919';
  textureQuality?: 'standard' | 'detailed';
  autoRig?: boolean;
  pbr?: boolean;
}

export interface Ai3dProgressUpdate {
  stage: 'uploading' | 'queued' | 'generating' | 'rigging' | 'downloading' | 'complete' | 'error';
  progress: number; // 0..100
  message: string;
  taskId?: string;
}

export interface Ai3dGenerationResult {
  glbBuffer: ArrayBuffer;
  fileName: string;
  taskId: string;
  provider: Ai3dProvider;
}

const DEFAULT_TRIPO_BASE = 'https://api.tripo3d.ai/v2/openapi';

function sanitizeBaseUrl(config: Ai3dGenerationConfig): string {
  const raw = (config.baseUrl || DEFAULT_TRIPO_BASE).trim();
  return raw.replace(/\/+$/, '');
}

async function uploadImageToTripo(
  file: File,
  baseUrl: string,
  apiKey: string,
): Promise<string> {
  const form = new FormData();
  form.append('file', file, file.name);

  const res = await fetch(`${baseUrl}/upload`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: form,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Upload failed (${res.status}): ${errText || res.statusText}`);
  }

  const json = (await res.json()) as {
    code?: number;
    data?: { image_token?: string };
    message?: string;
  };
  const token = json.data?.image_token;
  if (!token) {
    throw new Error(json.message || 'Tripo3D upload did not return an image_token.');
  }
  return token;
}

async function createTripoTask(
  payload: Record<string, unknown>,
  baseUrl: string,
  apiKey: string,
): Promise<string> {
  const res = await fetch(`${baseUrl}/task`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Task creation failed (${res.status}): ${errText || res.statusText}`);
  }

  const json = (await res.json()) as {
    data?: { task_id?: string };
    message?: string;
  };
  const taskId = json.data?.task_id;
  if (!taskId) {
    throw new Error(json.message || 'Tripo3D did not return a task_id.');
  }
  return taskId;
}

async function pollTripoTask(
  taskId: string,
  baseUrl: string,
  apiKey: string,
  stageLabel: Ai3dProgressUpdate['stage'],
  onProgress: (u: Ai3dProgressUpdate) => void,
  signal?: AbortSignal,
): Promise<string> {
  const started = Date.now();
  const timeoutMs = 8 * 60 * 1000;

  while (Date.now() - started < timeoutMs) {
    if (signal?.aborted) {
      throw new Error('Generation cancelled by user.');
    }

    const res = await fetch(`${baseUrl}/task/${encodeURIComponent(taskId)}`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      signal,
    });

    if (!res.ok) {
      throw new Error(`Task polling failed (${res.status}).`);
    }

    const json = (await res.json()) as {
      data?: {
        status?: string;
        progress?: number;
        output?: {
          model?: string;
          pbr_model?: string;
          base_model?: string;
        };
      };
      message?: string;
    };

    const status = json.data?.status ?? 'queued';
    const pct = Math.max(0, Math.min(100, json.data?.progress ?? 0));

    onProgress({
      stage: status === 'queued' ? 'queued' : stageLabel,
      progress: pct,
      taskId,
      message: `${stageLabel === 'rigging' ? 'Auto-rigging' : 'Generating 3D mesh'}: ${status} (${pct}%)`,
    });

    if (status === 'success') {
      const modelUrl =
        json.data?.output?.pbr_model ||
        json.data?.output?.model ||
        json.data?.output?.base_model;
      if (!modelUrl) {
        throw new Error('Task succeeded but returned no GLB download URL.');
      }
      return modelUrl;
    }

    if (status === 'failed' || status === 'cancelled' || status === 'unknown') {
      throw new Error(json.message || `Tripo3D task ended with status: ${status}`);
    }

    await new Promise((r) => setTimeout(r, 3000));
  }

  throw new Error('Timed out waiting for AI 3D generation task.');
}

/**
 * Generates a real GLB 3D model from one or more reference images using an
 * external AI 3D service (Tripo3D OpenAPI v2 or compatible proxy endpoint).
 *
 * Three.js itself cannot synthesize 3D geometry from photos — this module strictly
 * invokes a real external generation service and surfaces honest errors if unconfigured or blocked by CORS.
 */
export async function generateModelFromImages(
  images: MultiAngleReferenceImages,
  config: Ai3dGenerationConfig,
  onProgress: (update: Ai3dProgressUpdate) => void,
  signal?: AbortSignal,
): Promise<Ai3dGenerationResult> {
  if (!config.apiKey.trim()) {
    throw new Error(
      'An external AI 3D API key (e.g. Tripo3D) is required. Three.js cannot generate 3D models from images directly. You can also generate a GLB externally and import it in the Import GLB tab.',
    );
  }

  const baseUrl = sanitizeBaseUrl(config);
  const validMime = ['image/jpeg', 'image/png', 'image/webp'];
  if (!validMime.includes(images.front.type)) {
    throw new Error('Front reference image must be JPG, PNG, or WebP.');
  }

  try {
    onProgress({
      stage: 'uploading',
      progress: 8,
      message: 'Uploading reference image(s) to AI 3D service…',
    });

    const hasMulti = Boolean(images.left || images.back || images.right);
    let taskId: string;

    if (hasMulti) {
      const frontToken = await uploadImageToTripo(images.front, baseUrl, config.apiKey);
      const files: Array<Record<string, string>> = [{ type: 'jpg', file_token: frontToken }];
      if (images.left) {
        const tok = await uploadImageToTripo(images.left, baseUrl, config.apiKey);
        files.push({ type: 'jpg', file_token: tok });
      }
      if (images.back) {
        const tok = await uploadImageToTripo(images.back, baseUrl, config.apiKey);
        files.push({ type: 'jpg', file_token: tok });
      }
      if (images.right) {
        const tok = await uploadImageToTripo(images.right, baseUrl, config.apiKey);
        files.push({ type: 'jpg', file_token: tok });
      }
      taskId = await createTripoTask(
        {
          type: 'multiview_to_model',
          model_version: config.modelVersion ?? 'v2.5-20250123',
          files,
          pbr: config.pbr ?? true,
          texture_quality: config.textureQuality ?? 'detailed',
        },
        baseUrl,
        config.apiKey,
      );
    } else {
      const frontToken = await uploadImageToTripo(images.front, baseUrl, config.apiKey);
      const ext = images.front.type.includes('png')
        ? 'png'
        : images.front.type.includes('webp')
          ? 'webp'
          : 'jpg';
      taskId = await createTripoTask(
        {
          type: 'image_to_model',
          model_version: config.modelVersion ?? 'v2.5-20250123',
          file: { type: ext, file_token: frontToken },
          pbr: config.pbr ?? true,
          texture_quality: config.textureQuality ?? 'detailed',
        },
        baseUrl,
        config.apiKey,
      );
    }

    let modelUrl = await pollTripoTask(
      taskId,
      baseUrl,
      config.apiKey,
      'generating',
      onProgress,
      signal,
    );

    if (config.autoRig) {
      onProgress({
        stage: 'rigging',
        progress: 5,
        taskId,
        message: 'Starting humanoid auto-rigging task…',
      });
      const rigTaskId = await createTripoTask(
        {
          type: 'animate_rig',
          original_model_task_id: taskId,
          out_format: 'glb',
        },
        baseUrl,
        config.apiKey,
      );
      modelUrl = await pollTripoTask(
        rigTaskId,
        baseUrl,
        config.apiKey,
        'rigging',
        onProgress,
        signal,
      );
      taskId = rigTaskId;
    }

    onProgress({
      stage: 'downloading',
      progress: 94,
      taskId,
      message: 'Downloading generated GLB binary…',
    });

    const glbRes = await fetch(modelUrl, { signal });
    if (!glbRes.ok) {
      throw new Error(`Failed to download generated GLB (${glbRes.status}).`);
    }
    const glbBuffer = await glbRes.arrayBuffer();

    const safeBase = images.front.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_');
    onProgress({
      stage: 'complete',
      progress: 100,
      taskId,
      message: `Generated ${safeBase}.glb (${(glbBuffer.byteLength / 1024 / 1024).toFixed(2)} MB)`,
    });

    return {
      glbBuffer,
      fileName: `${safeBase || 'ai_model'}.glb`,
      taskId,
      provider: config.provider,
    };
  } catch (err) {
    const msg =
      err instanceof TypeError
        ? 'Network or CORS error contacting external AI 3D service. Use a CORS-enabled backend proxy URL in Advanced Settings, or generate the GLB directly in Tripo3D and import it in the Import GLB tab.'
        : err instanceof Error
          ? err.message
          : String(err);
    onProgress({ stage: 'error', progress: 0, message: msg });
    throw new Error(msg);
  }
}
