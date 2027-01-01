import './styles.css';
import { DEFAULT_GRAPHICS_QUALITY, DEFAULT_TIME_OF_DAY } from './core/config';
import { CricketEngine } from './engine/CricketEngine';
import { AssetStudioModal } from './ui/AssetStudioModal';
import { BroadcastChrome } from './ui/BroadcastChrome';
import { StadiumHud } from './ui/StadiumHud';

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const hudRoot = document.getElementById('hud-root');

  if (!canvas || !hudRoot) {
    throw new Error('Required DOM containers (#game-canvas, #hud-root) are missing.');
  }

  const engine = new CricketEngine(canvas);
  const assetStudio = new AssetStudioModal(hudRoot);

  const hud = new StadiumHud(
    hudRoot,
    DEFAULT_GRAPHICS_QUALITY,
    DEFAULT_TIME_OF_DAY,
    'field',
    {
      onQualityChange: (quality) => {
        void engine.setQuality(quality);
      },
      onTimeOfDayChange: (preset) => {
        void engine.setTimeOfDay(preset);
      },
      onCameraViewChange: (view) => {
        engine.setCameraView(view);
      },
      onKitFormatChange: (format) => {
        engine.setKitFormat(format);
      },
      onSquadGenderChange: (gender) => {
        engine.setSquadGender(gender);
      },
      onAnimationStateChange: (state) => {
        engine.triggerAnimationState(state);
      },
      onOpenAssetStudio: () => {
        assetStudio.open();
      },
      onTogglePostFx: () => {
        engine.togglePostFx();
      },
      onToggleSkeleton: () => {
        const visible = engine.toggleSkeletonOverlay();
        hud.setSkeletonOverlay(visible);
      },
      onCrowdCheer: () => {
        engine.triggerCrowdReaction('cheer');
      },
      onCrowdCelebrate: () => {
        engine.triggerCrowdReaction('celebration');
      },
      onToggleAudio: () => {
        void engine.toggleAudio();
      },
      onAudioVolumeChange: (volume) => {
        engine.setAudioVolume(volume);
      },
      onToggleBackend: () => {
        void engine.toggleBackend();
      },
      onResetCamera: () => {
        engine.resetCamera();
      },
    },
  );
  // Start with the technical Settings drawer collapsed cleanly inside ▸ Settings
  let settingsVisible = false;
  hud.setPanelVisible(false);

  const chrome = new BroadcastChrome(hudRoot, {
    onToggleAudio: () => {
      void engine.toggleAudio();
    },
    onToggleSettings: () => {
      settingsVisible = !settingsVisible;
      hud.setPanelVisible(settingsVisible);
    },
    onToggleAssetStudio: () => {
      assetStudio.toggle();
    },
    onToggleFullscreen: () => {
      if (!document.fullscreenElement) {
        void document.documentElement.requestFullscreen().catch(() => {});
      } else {
        void document.exitFullscreen().catch(() => {});
      }
    },
    onPlayAction: () => {
      engine.setCameraView('field', false);
      engine.triggerCrowdReaction('cheer');
    },
  });

  engine.events.on('capabilities', (caps) => {
    hud.updateCapabilities(caps);
  });

  engine.events.on('metrics', (metrics) => {
    hud.updateMetrics(metrics);
  });

  engine.events.on('qualityChanged', (quality) => {
    hud.setActiveQuality(quality);
  });

  engine.events.on('timeOfDayChanged', (preset) => {
    hud.setActiveTimeOfDay(preset);
  });

  engine.events.on('cameraViewChanged', (view) => {
    hud.setActiveCameraView(view);
  });

  engine.events.on('kitFormatChanged', (format) => {
    hud.setActiveKitFormat(format);
    chrome.setKitFormat(format);
  });

  engine.events.on('squadGenderChanged', (gender) => {
    hud.setActiveSquadGender(gender);
  });

  engine.events.on('postFxChanged', (enabled) => {
    hud.setPostFxEnabled(enabled);
  });

  engine.events.on('audioChanged', (state) => {
    hud.updateAudioState(state);
    chrome.updateAudioState(state);
  });

  try {
    const caps = await engine.initialize();
    hud.updateCapabilities(caps);
    hud.setActiveQuality(engine.getQuality());
    hud.setActiveTimeOfDay(engine.getTimeOfDay());
    hud.setActiveCameraView(engine.getCameraView());
    hud.setActiveKitFormat(engine.getKitFormat());
    chrome.setKitFormat(engine.getKitFormat());
    hud.setPostFxEnabled(engine.isPostFxEnabled());
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unable to initialize 3D rendering engine.';
    hud.showFatalError(message);
    console.error('[ZONK CAM CRICKET 3D] Bootstrap error:', error);
  }

  const onStudioHotkey = (event: KeyboardEvent) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) {
      return;
    }
    if (event.key.toLowerCase() === 'g') {
      assetStudio.toggle();
    }
  };
  window.addEventListener('keydown', onStudioHotkey);

  window.addEventListener('beforeunload', () => {
    window.removeEventListener('keydown', onStudioHotkey);
    assetStudio.dispose();
    chrome.dispose();
    hud.dispose();
    engine.dispose();
  });
}

void bootstrap();
