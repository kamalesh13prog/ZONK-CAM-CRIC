import * as THREE from 'three';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { GraphicsSettings, StadiumCameraView, TimeOfDayPreset } from '@/core/types';
import type { UnifiedRenderer } from '@/engine/createRenderer';

/**
 * Custom GLSL Broadcast Colour Grading + Subtle Lens Vignette Shader.
 * Used on the WebGL EffectComposer path for cinematic AAA sports broadcast tone.
 */
const BroadcastGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uContrast: { value: 1.07 },
    uSaturation: { value: 1.12 },
    uWarmth: { value: 0.02 },
    uVignette: { value: 0.24 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uWarmth;
    uniform float uVignette;
    varying vec2 vUv;

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;

      // Subtle warm/cool split-grade
      col.r += uWarmth;
      col.b -= uWarmth * 0.65;

      // Filmic contrast around mid-grey
      col = (col - 0.5) * uContrast + 0.5;

      // Saturation lift
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);

      // Soft broadcast edge vignette
      vec2 centered = vUv - 0.5;
      float dist = length(centered);
      float vig = 1.0 - smoothstep(0.45, 0.92, dist) * uVignette;
      col *= vig;

      gl_FragColor = vec4(max(col, vec3(0.0)), texel.a);
    }
  `,
};

export interface PostProcessingHandle {
  readonly isActiveComposer: boolean;
  resize(width: number, height: number, pixelRatio: number): void;
  updateState(params: {
    graphics: GraphicsSettings;
    timeOfDay: TimeOfDayPreset;
    cameraView: StadiumCameraView;
    postFxEnabled: boolean;
  }): void;
  render(overrideScene?: THREE.Scene): void;
  getLastSceneStats(): { drawCalls: number; triangles: number } | null;
  dispose(): void;
}

/**
 * Adaptive Post-Processing Manager:
 * - On WebGL fallback: real EffectComposer pipeline with UnrealBloomPass,
 *   custom GLSL Broadcast Colour Grading + Vignette, and BokehPass Depth of Field
 *   (strictly enabled ONLY on cinematic 'player' / 'pavilion' views, never blurring gameplay!).
 * - On WebGPU: safely bypasses GLSL ShaderMaterial composer passes and applies
 *   a lightweight broadcast CSS colour grade + contrast filter on the canvas so
 *   WebGPURenderer runs natively at full speed with zero shader errors.
 */
export function createPostProcessingManager(
  renderer: UnifiedRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  glRendererInstance?: THREE.WebGLRenderer,
): PostProcessingHandle {
  const canUseWebGLComposer = !renderer.isWebGPURenderer && Boolean(glRendererInstance);
  let postFxEnabled = true;

  if (!canUseWebGLComposer || !glRendererInstance) {
    // WebGPU-safe colour grading fallback via CSS filter (never breaks WebGPU!)
    const applyCssGrade = (preset: TimeOfDayPreset, enabled: boolean) => {
      if (!enabled) {
        renderer.domElement.style.filter = 'none';
        return;
      }
      if (preset === 'night') {
        renderer.domElement.style.filter = 'contrast(1.08) saturate(1.16) brightness(1.04)';
      } else if (preset === 'morning') {
        renderer.domElement.style.filter = 'contrast(1.05) saturate(1.1) sepia(0.06)';
      } else {
        renderer.domElement.style.filter = 'contrast(1.05) saturate(1.1)';
      }
    };

    return {
      isActiveComposer: false,
      resize(): void {},
      updateState({ timeOfDay, postFxEnabled: enabled }): void {
        postFxEnabled = enabled;
        applyCssGrade(timeOfDay, enabled);
      },
      render(overrideScene?: THREE.Scene): void {
        renderer.render(overrideScene ?? scene, camera);
      },
      getLastSceneStats(): null {
        return null;
      },
      dispose(): void {
        renderer.domElement.style.filter = 'none';
      },
    };
  }

  // Clear any leftover CSS filter from WebGPU mode
  renderer.domElement.style.filter = 'none';

  const composer = new EffectComposer(glRendererInstance);
  const renderPass = new RenderPass(scene, camera);
  let lastSceneCalls = 0;
  let lastSceneTris = 0;
  const origRenderPass = renderPass.render.bind(renderPass);
  renderPass.render = (r, writeBuffer, readBuffer, deltaTime, maskActive) => {
    origRenderPass(r, writeBuffer, readBuffer, deltaTime, maskActive);
    lastSceneCalls = glRendererInstance.info.render.calls;
    lastSceneTris = glRendererInstance.info.render.triangles;
  };
  composer.addPass(renderPass);

  // Subtle Depth of Field — strictly enabled ONLY during cinematic showcase views!
  const bokehPass = new BokehPass(scene, camera, {
    focus: 5.5,
    aperture: 0.00018,
    maxblur: 0.0045,
  });
  bokehPass.enabled = false;
  composer.addPass(bokehPass);

  // Controlled UnrealBloomPass for floodlights, LED boards & night highlights
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.22,
    0.45,
    0.88,
  );
  composer.addPass(bloomPass);

  // Broadcast colour grading + vignette
  const gradePass = new ShaderPass(BroadcastGradeShader);
  composer.addPass(gradePass);

  // Final colour space output pass
  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  return {
    isActiveComposer: true,
    resize(width: number, height: number, pixelRatio: number): void {
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
      bloomPass.resolution.set(width, height);
    },
    updateState({ graphics, timeOfDay, cameraView, postFxEnabled: enabled }): void {
      postFxEnabled = enabled && graphics.enablePostProcessing;

      bloomPass.enabled = postFxEnabled && graphics.enableBloom;
      if (timeOfDay === 'night') {
        bloomPass.strength = 0.22;
        bloomPass.threshold = 0.90;
        gradePass.uniforms.uContrast.value = 1.09;
        gradePass.uniforms.uSaturation.value = 1.15;
        gradePass.uniforms.uWarmth.value = -0.015;
        gradePass.uniforms.uVignette.value = 0.30;
      } else if (timeOfDay === 'morning') {
        bloomPass.strength = 0.20;
        bloomPass.threshold = 0.88;
        gradePass.uniforms.uContrast.value = 1.06;
        gradePass.uniforms.uSaturation.value = 1.1;
        gradePass.uniforms.uWarmth.value = 0.032;
        gradePass.uniforms.uVignette.value = 0.2;
      } else {
        bloomPass.strength = 0.16;
        bloomPass.threshold = 0.92;
        gradePass.uniforms.uContrast.value = 1.05;
        gradePass.uniforms.uSaturation.value = 1.1;
        gradePass.uniforms.uWarmth.value = 0.01;
        gradePass.uniforms.uVignette.value = 0.18;
      }

      // NEVER blur gameplay views ('field', 'bowler', 'overview')!
      const isCinematicCloseup = cameraView === 'player';
      bokehPass.enabled = postFxEnabled && graphics.enableDOF && isCinematicCloseup;
      if (bokehPass.enabled) {
        (bokehPass.uniforms as Record<string, { value: number }>).focus.value = 5.4;
        (bokehPass.uniforms as Record<string, { value: number }>).aperture.value = 0.00016;
        (bokehPass.uniforms as Record<string, { value: number }>).maxblur.value = 0.004;
      }
      gradePass.enabled = postFxEnabled;
    },
    render(overrideScene?: THREE.Scene): void {
      if (postFxEnabled) {
        renderPass.scene = overrideScene ?? scene;
        composer.render();
      } else {
        renderer.render(overrideScene ?? scene, camera);
        lastSceneCalls = glRendererInstance.info.render.calls;
        lastSceneTris = glRendererInstance.info.render.triangles;
      }
    },
    getLastSceneStats(): { drawCalls: number; triangles: number } {
      return { drawCalls: lastSceneCalls, triangles: lastSceneTris };
    },
    dispose(): void {
      composer.dispose();
    },
  };
}
