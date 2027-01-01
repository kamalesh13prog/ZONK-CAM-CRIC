import './styles.css';
import { DEFAULT_GRAPHICS_QUALITY, DEFAULT_TIME_OF_DAY } from './core/config';
import { CricketEngine } from './engine/CricketEngine';
import { AssetStudioModal } from './ui/AssetStudioModal';
import { BroadcastChrome } from './ui/BroadcastChrome';
import { MatchHud } from './ui/MatchHud';
import { StadiumHud } from './ui/StadiumHud';
import { TeamSelectionModal } from './ui/TeamSelectionModal';
import { squadManager } from './teams/SquadManager';

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const hudRoot = document.getElementById('hud-root');

  if (!canvas || !hudRoot) {
    throw new Error('Required DOM containers (#game-canvas, #hud-root) are missing.');
  }

  const engine = new CricketEngine(canvas);
  const assetStudio = new AssetStudioModal(hudRoot);
  let teamsModal!: TeamSelectionModal;
  const matchHud = new MatchHud(hudRoot, {
    onBowl: () => engine.bowlNextBall(),
    onShot: (shot) => engine.playShot(shot),
    onToggleBowlingStyle: () => {
      const next = engine.toggleBowlingStyle();
      matchHud.updateBowlingStyle(next);
    },
    onNextInningsOrRestart: () => engine.startSecondInningsOrRestart(),
  });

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
    onToggleTeams: () => {
      teamsModal.toggle();
    },
    onToggleFullscreen: () => {
      if (!document.fullscreenElement) {
        void document.documentElement.requestFullscreen().catch(() => {});
      } else {
        void document.exitFullscreen().catch(() => {});
      }
    },
    onPlayAction: () => {
      matchHud.setVisible(true);
      engine.startMatch();
    },
    onTogglePaceSpin: () => {
      const next = engine.toggleBowlingStyle();
      matchHud.updateBowlingStyle(next);
    },
  });

  teamsModal = new TeamSelectionModal(hudRoot, {
    onApplyMatch: (batId, bowlId, format) => {
      const style = squadManager.getActiveBowlerDeliveryStyle(bowlId);
      engine.applyMatchTeams(batId, bowlId, format, style);
      chrome.setFixtureTeams(batId, bowlId, format);
      matchHud.updateBowlingStyle(style);
      matchHud.setVisible(true);
      engine.startMatch();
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

  engine.events.on('scoreChanged', (snap) => {
    chrome.updateScoreSummary(
      snap.bestRuns,
      `${snap.battingTeam} ${snap.runs}/${snap.wickets} (${snap.oversText})`,
    );
  });

  engine.events.on('gameplayUiChanged', (state) => {
    matchHud.update(state);
  });

  try {
    const caps = await engine.initialize();
    const batId = squadManager.getBattingTeamId();
    const bowlId = squadManager.getBowlingTeamId();
    const savedFmt = squadManager.getFormat();
    const bowlStyle = squadManager.getActiveBowlerDeliveryStyle(bowlId);
    engine.applyMatchTeams(batId, bowlId, savedFmt, bowlStyle);
    hud.updateCapabilities(caps);
    hud.setActiveQuality(engine.getQuality());
    hud.setActiveTimeOfDay(engine.getTimeOfDay());
    hud.setActiveCameraView(engine.getCameraView());
    hud.setActiveKitFormat(engine.getKitFormat());
    chrome.setFixtureTeams(batId, bowlId, savedFmt);
    chrome.updateScoreSummary(engine.getScoreSnapshot().bestRuns);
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
    const k = event.key.toLowerCase();
    if (k === 'g') {
      assetStudio.toggle();
    } else if (k === 't') {
      teamsModal.toggle();
    }
  };
  window.addEventListener('keydown', onStudioHotkey);

  window.addEventListener('beforeunload', () => {
    window.removeEventListener('keydown', onStudioHotkey);
    teamsModal.dispose();
    matchHud.dispose();
    assetStudio.dispose();
    chrome.dispose();
    hud.dispose();
    engine.dispose();
  });
}

void bootstrap();
