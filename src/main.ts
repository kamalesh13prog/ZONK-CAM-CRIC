import './styles.css';
import { DEFAULT_GRAPHICS_QUALITY, DEFAULT_TIME_OF_DAY } from './core/config';
import { SwipeBattingInput } from './controls/SwipeBattingInput';
import { WebcamBattingInput } from './controls/WebcamBattingInput';
import { CricketEngine } from './engine/CricketEngine';
import { AssetStudioModal } from './ui/AssetStudioModal';
import { BroadcastChrome } from './ui/BroadcastChrome';
import { HomeScreen, type QuickMatchDraft } from './ui/HomeScreen';
import { MatchHud } from './ui/MatchHud';
import { StadiumHud } from './ui/StadiumHud';
import { ScorecardModal } from './ui/ScorecardModal';
import { TeamSelectionModal } from './ui/TeamSelectionModal';
import { TournamentModal } from './ui/TournamentModal';
import { getTeamMeta } from './database/playersDatabase';
import type { TeamId } from './database/types';
import { squadManager } from './teams/SquadManager';
import {
  ballsToOversDecimal,
  tournamentEngine,
} from './tournament/TournamentEngine';
import type {
  FixtureResult,
  InningsScoreSummary,
  PlayerMatchStatLine,
} from './tournament/types';

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const hudRoot = document.getElementById('hud-root');

  if (!canvas || !hudRoot) {
    throw new Error('Required DOM containers (#game-canvas, #hud-root) are missing.');
  }

  const engine = new CricketEngine(canvas);
  const assetStudio = new AssetStudioModal(hudRoot);
  let teamsModal!: TeamSelectionModal;
  let tournamentModal!: TournamentModal;
  let chrome!: BroadcastChrome;
  let pendingQuickDraft: QuickMatchDraft | null = null;
  let settingsVisible = false;
  let hud!: StadiumHud;
  let matchHud!: MatchHud;
  let swipeBatMode = false;
  let webcamBatMode = false;

  const webcamInput = new WebcamBattingInput(hudRoot, {
    onSwing: (ev) => {
      engine.playDirectedShot(ev.dirX, ev.dirY, ev.speedNorm);
    },
    onFallbackToSwipe: () => {
      webcamBatMode = false;
      swipeBatMode = true;
      engine.setOrbitEnabled(false);
      matchHud.setInputModeState(webcamBatMode, swipeBatMode);
    },
  });

  const swipeInput = new SwipeBattingInput(hudRoot, canvas, {
    isActive: () => swipeBatMode && homeScreen.getScreen() === 'match',
    onSwipeShot: (dirX, dirY, speedNorm) => {
      engine.playDirectedShot(dirX, dirY, speedNorm);
    },
  });
  void swipeInput;

  const homeScreen = new HomeScreen(hudRoot, {
    onOpenTournament: () => {
      void tournamentModal.open();
    },
    onOpenSettings: () => {
      settingsVisible = !settingsVisible;
      hud.setPanelVisible(settingsVisible);
    },
    onOpenAssetStudio: () => {
      assetStudio.open();
    },
    onOpenTeamsForQuickMatch: (draft) => {
      pendingQuickDraft = draft;
      teamsModal.open();
    },
    onStartPractice: () => {
      activeTrnMatch = null;
      pendingQuickDraft = null;
      homeScreen.enterMatchView();
      chrome.setMatchChromeVisible(true);
      matchHud.setVisible(true);
      engine.startPracticeMode();
    },
    onConfirmMatchStart: (draft, batFirst, bowlFirst) => {
      activeTrnMatch = null;
      pendingQuickDraft = null;
      squadManager.setFormat(draft.format);
      squadManager.setBattingTeam(batFirst);
      squadManager.setBowlingTeam(bowlFirst);
      const style = squadManager.getActiveBowlerDeliveryStyle(bowlFirst);
      void engine.setTimeOfDay(draft.timeOfDay);
      engine.setDifficulty(draft.difficulty);
      engine.setControlMode(draft.controlMode);
      engine.applyMatchTeams(batFirst, bowlFirst, draft.format, style);
      chrome.setFixtureTeams(batFirst, bowlFirst, draft.format);
      chrome.setMatchChromeVisible(true);
      homeScreen.enterMatchView();
      matchHud.updateBowlingStyle(style);
      matchHud.setVisible(true);
      engine.startMatch();
    },
    onReturnHomeFromMatch: () => {
      activeTrnMatch = null;
      webcamBatMode = false;
      swipeBatMode = false;
      webcamInput.stop();
      engine.setOrbitEnabled(true);
      matchHud.setInputModeState(false, false);
      matchHud.setVisible(false);
      chrome.setMatchChromeVisible(false);
      hud.setPanelVisible(false);
      settingsVisible = false;
      engine.returnToHome();
    },
  });
  homeScreen.setLoadingProgress(28, 'Initializing 3D stadium engine…');
  const scorecardModal = new ScorecardModal(hudRoot, {
    onGetSnapshot: () => engine.getScoreSnapshot(),
    onGetCommentary: () => engine.getCommentaryFeed(),
    onGetHighlights: () => engine.getReplayHighlights(),
    onToggleCommentaryMute: () => engine.toggleCommentaryMute(),
    onPlayReplay: (id, spd, cam) => engine.startHighlightReplay(id, spd, cam),
    onStopReplay: () => engine.stopHighlightReplay(),
  });

  // Live tournament match tracking (captures strictly real played innings & ball events)
  interface ActiveTournamentMatch {
    fixtureId: string;
    teamA: TeamId;
    teamB: TeamId;
    batFirst: TeamId;
    bowlFirst: TeamId;
    firstInnings: InningsScoreSummary | null;
    lastProcessedKey: string;
    playerStats: Map<string, PlayerMatchStatLine>;
  }
  let activeTrnMatch: ActiveTournamentMatch | null = null;

  const ensureStatLine = (
    map: Map<string, PlayerMatchStatLine>,
    playerId: string,
    playerName: string,
    teamId: TeamId,
  ): PlayerMatchStatLine => {
    let line = map.get(playerId);
    if (!line) {
      line = {
        playerId,
        playerName,
        teamId,
        runs: 0,
        ballsFaced: 0,
        fours: 0,
        sixes: 0,
        dismissed: false,
        wickets: 0,
        runsConceded: 0,
        ballsBowled: 0,
        catches: 0,
      };
      map.set(playerId, line);
    }
    return line;
  };
  matchHud = new MatchHud(hudRoot, {
    onBowl: () => engine.bowlNextBall(),
    onWarmUp: () => engine.startWarmUpBall(),
    onCountdown: () => engine.startBowlCountdown(),
    onShot: (shot) => engine.playShot(shot),
    onToggleLofted: () => engine.toggleLoftedMode(),
    onToggleWebcamBat: () => {
      if (webcamBatMode) {
        webcamBatMode = false;
        webcamInput.stop();
      } else {
        webcamBatMode = true;
        void webcamInput.start();
      }
      matchHud.setInputModeState(webcamBatMode, swipeBatMode);
    },
    onToggleSwipeBat: () => {
      swipeBatMode = !swipeBatMode;
      engine.setOrbitEnabled(!swipeBatMode);
      matchHud.setInputModeState(webcamBatMode, swipeBatMode);
    },
    onToggleBowlingStyle: () => {
      const next = engine.toggleBowlingStyle();
      matchHud.updateBowlingStyle(next);
    },
    onNextInningsOrRestart: () => engine.startSecondInningsOrRestart(),
    onDifficultyChange: (lvl) => engine.setDifficulty(lvl),
    onControlModeChange: (mode) => engine.setControlMode(mode),
    onFieldChange: (f) => engine.setFieldFormation(f),
    onOpenScorecard: () => scorecardModal.open('scorecard'),
    onOpenHighlights: () => scorecardModal.open('highlights'),
    onDeclareTest: () => engine.declareTestInnings(),
  });

  hud = new StadiumHud(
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
      onToggleAdaptive: () => {
        engine.toggleAdaptivePerformance();
        hud.setAdaptiveStatus(engine.getAdaptiveStatus());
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
  hud.setPanelVisible(false);

  chrome = new BroadcastChrome(hudRoot, {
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
    onToggleTournament: () => {
      tournamentModal.toggle();
    },
    onGoHome: () => {
      homeScreen.requestHomeExit();
    },
    onToggleFullscreen: () => {
      if (!document.fullscreenElement) {
        void document.documentElement.requestFullscreen().catch(() => {});
      } else {
        void document.exitFullscreen().catch(() => {});
      }
    },
    onPlayAction: () => {
      homeScreen.enterMatchView();
      chrome.setMatchChromeVisible(true);
      matchHud.setVisible(true);
      engine.startMatch();
    },
    onTogglePaceSpin: () => {
      const next = engine.toggleBowlingStyle();
      matchHud.updateBowlingStyle(next);
    },
  });
  // Strictly hide match chrome on startup so the user ALWAYS lands on the Home Screen!
  chrome.setMatchChromeVisible(false);

  teamsModal = new TeamSelectionModal(hudRoot, {
    onApplyMatch: (batId, bowlId, format) => {
      activeTrnMatch = null;
      const style = squadManager.getActiveBowlerDeliveryStyle(bowlId);
      engine.applyMatchTeams(batId, bowlId, format, style);
      chrome.setFixtureTeams(batId, bowlId, format);
      // Route Quick Match flow through the official Toss confirmation screen!
      if (pendingQuickDraft || homeScreen.getScreen() !== 'match') {
        homeScreen.showToss(batId, bowlId, format);
        return;
      }
      chrome.setMatchChromeVisible(true);
      homeScreen.enterMatchView();
      matchHud.updateBowlingStyle(style);
      matchHud.setVisible(true);
      engine.startMatch();
    },
  });

  tournamentModal = new TournamentModal(hudRoot, {
    onLaunchLiveMatch: (fixture, batFirst, bowlFirst) => {
      squadManager.setFormat(fixture.format);
      squadManager.setBattingTeam(batFirst);
      squadManager.setBowlingTeam(bowlFirst);
      const style = squadManager.getActiveBowlerDeliveryStyle(bowlFirst);
      activeTrnMatch = {
        fixtureId: fixture.id,
        teamA: fixture.teamA!,
        teamB: fixture.teamB!,
        batFirst,
        bowlFirst,
        firstInnings: null,
        lastProcessedKey: '',
        playerStats: new Map(),
      };
      engine.applyMatchTeams(batFirst, bowlFirst, fixture.format, style);
      chrome.setFixtureTeams(batFirst, bowlFirst, fixture.format);
      chrome.setMatchChromeVisible(true);
      homeScreen.enterMatchView();
      matchHud.updateBowlingStyle(style);
      matchHud.setVisible(true);
      engine.startMatch();
    },
    onCelebrateChampion: () => {
      engine.triggerCrowdReaction('celebration');
    },
    onOpenTeamsModal: () => {
      teamsModal.open();
    },
  });

  engine.events.on('capabilities', (caps) => {
    hud.updateCapabilities(caps);
  });

  engine.events.on('metrics', (metrics) => {
    hud.updateMetrics(metrics);
    hud.setAdaptiveStatus(engine.getAdaptiveStatus());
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
    scorecardModal.refreshIfOpen();

    if (!activeTrnMatch) return;
    const totalBalls = snap.oversCompleted * 6 + snap.ballsInOver;
    const evtKey = `${snap.innings}:${snap.runs}:${snap.wickets}:${totalBalls}:${snap.currentOverBadges.length}`;
    if (snap.lastEvent && evtKey !== activeTrnMatch.lastProcessedKey) {
      activeTrnMatch.lastProcessedKey = evtKey;
      const batTeamId = snap.innings === 1 ? activeTrnMatch.batFirst : activeTrnMatch.bowlFirst;
      const bowlTeamId = snap.innings === 1 ? activeTrnMatch.bowlFirst : activeTrnMatch.batFirst;
      const batXI = squadManager.getPlayingXI(batTeamId);
      const bowlXI = squadManager.getPlayingXI(bowlTeamId);
      const batter = batXI[Math.min(snap.wickets, Math.max(0, batXI.length - 1))];
      const bowlerIdx = Math.max(0, bowlXI.length - 1 - (snap.oversCompleted % Math.min(5, bowlXI.length)));
      const bowler = bowlXI[bowlerIdx];
      if (batter && bowler) {
        const bl = ensureStatLine(activeTrnMatch.playerStats, batter.id, batter.fullName, batTeamId);
        const bw = ensureStatLine(activeTrnMatch.playerStats, bowler.id, bowler.fullName, bowlTeamId);
        const ev = snap.lastEvent;
        if (ev.kind === 'wide') {
          bw.runsConceded += 1;
        } else if (ev.kind === 'no_ball') {
          bw.runsConceded += ev.runs;
          const offBat = Math.max(0, ev.runs - 1);
          bl.runs += offBat;
          bl.ballsFaced += 1;
          if (offBat === 4) bl.fours += 1;
          if (offBat === 6) bl.sixes += 1;
        } else {
          bl.ballsFaced += 1;
          bw.ballsBowled += 1;
          bw.runsConceded += ev.runs;
          if (ev.kind === 'wicket') {
            bl.dismissed = true;
            bw.wickets += 1;
          } else {
            bl.runs += ev.runs;
            if (ev.kind === 'four') bl.fours += 1;
            if (ev.kind === 'six') bl.sixes += 1;
          }
        }
      }
    }

    const toSummary = (teamId: TeamId): InningsScoreSummary => ({
      teamId,
      runs: snap.runs,
      wickets: snap.wickets,
      balls: totalBalls,
      oversText: snap.oversText,
      nrrOvers: snap.wickets >= 10 ? snap.maxOvers : ballsToOversDecimal(totalBalls),
    });

    if (snap.innings === 1 && snap.status === 'innings_break') {
      activeTrnMatch.firstInnings = toSummary(activeTrnMatch.batFirst);
    } else if (snap.innings >= 2 && snap.status === 'finished') {
      const inn1 = activeTrnMatch.firstInnings ?? {
        teamId: activeTrnMatch.batFirst,
        runs: Math.max(0, (snap.targetRuns ?? 1) - 1),
        wickets: 10,
        balls: snap.maxOvers * 6,
        oversText: `${snap.maxOvers}.0`,
        nrrOvers: snap.maxOvers,
      };
      const inn2 = toSummary(activeTrnMatch.bowlFirst);
      const teamAScore = activeTrnMatch.teamA === inn1.teamId ? inn1 : inn2;
      const teamBScore = activeTrnMatch.teamB === inn1.teamId ? inn1 : inn2;

      let winnerId: TeamId | null = null;
      let outcome: FixtureResult['outcome'] = 'tie';
      let summaryText = 'MATCH TIED!';
      if (teamAScore.runs > teamBScore.runs) {
        winnerId = activeTrnMatch.teamA;
        outcome = 'win';
        summaryText =
          activeTrnMatch.teamA === inn1.teamId
            ? `${getTeamMeta(activeTrnMatch.teamA).shortCode} won by ${teamAScore.runs - teamBScore.runs} runs`
            : `${getTeamMeta(activeTrnMatch.teamA).shortCode} won by ${Math.max(1, 10 - teamAScore.wickets)} wickets`;
      } else if (teamBScore.runs > teamAScore.runs) {
        winnerId = activeTrnMatch.teamB;
        outcome = 'win';
        summaryText =
          activeTrnMatch.teamB === inn1.teamId
            ? `${getTeamMeta(activeTrnMatch.teamB).shortCode} won by ${teamBScore.runs - teamAScore.runs} runs`
            : `${getTeamMeta(activeTrnMatch.teamB).shortCode} won by ${Math.max(1, 10 - teamBScore.wickets)} wickets`;
      }

      const playerStats = Array.from(activeTrnMatch.playerStats.values());
      const potm = [...playerStats].sort(
        (a, b) =>
          b.runs + b.sixes * 4 + b.wickets * 24 + b.catches * 8 -
          (a.runs + a.sixes * 4 + a.wickets * 24 + a.catches * 8),
      )[0];

      const finishedFixtureId = activeTrnMatch.fixtureId;
      tournamentEngine.recordFixtureResult(finishedFixtureId, {
        teamAScore,
        teamBScore,
        winnerId,
        outcome,
        summaryText,
        playerOfTheMatchId: potm?.playerId ?? null,
        playerOfTheMatchName: potm?.playerName ?? 'TBD',
        playerStats,
        source: 'played',
      });
      activeTrnMatch = null;
      if (tournamentEngine.getState()?.stage === 'completed') {
        engine.triggerCrowdReaction('celebration');
      }
      tournamentModal.openFixtureResult(finishedFixtureId);
    }
  });

  engine.events.on('gameplayUiChanged', (state) => {
    matchHud.update(state);
  });

  try {
    homeScreen.setLoadingProgress(55, 'Loading international players & stadium…');
    const caps = await engine.initialize();
    homeScreen.setLoadingProgress(85, 'Preparing broadcast lighting & cameras…');
    const batId = squadManager.getBattingTeamId();
    const bowlId = squadManager.getBowlingTeamId();
    const savedFmt = squadManager.getFormat();
    const bowlStyle = squadManager.getActiveBowlerDeliveryStyle(bowlId);
    engine.applyMatchTeams(batId, bowlId, savedFmt, bowlStyle);
    engine.setShowcaseMode(true);
    hud.updateCapabilities(caps);
    homeScreen.setCapabilities(caps);
    hud.setActiveQuality(engine.getQuality());
    hud.setActiveTimeOfDay(engine.getTimeOfDay());
    hud.setActiveCameraView(engine.getCameraView());
    hud.setActiveKitFormat(engine.getKitFormat());
    chrome.setFixtureTeams(batId, bowlId, savedFmt);
    chrome.updateScoreSummary(engine.getScoreSnapshot().bestRuns);
    hud.setPostFxEnabled(engine.isPostFxEnabled());
    hud.setAdaptiveStatus(engine.getAdaptiveStatus());
    homeScreen.setLoadingProgress(100, 'Ready!');
    // ALWAYS land on the MAIN HOME SCREEN — never auto-start a match!
    window.setTimeout(() => homeScreen.showHome(), 260);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unable to initialize 3D rendering engine.';
    hud.showFatalError(message);
    homeScreen.showHome();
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
    } else if (k === 'l') {
      tournamentModal.toggle();
    } else if (k === 'b') {
      scorecardModal.toggle();
    } else if (k === 'h') {
      scorecardModal.open('highlights');
    } else if (event.key === 'F3') {
      event.preventDefault();
      engine.toggleBattingDebug();
    }
  };
  window.addEventListener('keydown', onStudioHotkey);

  window.addEventListener('beforeunload', () => {
    window.removeEventListener('keydown', onStudioHotkey);
    scorecardModal.dispose();
    tournamentModal.dispose();
    teamsModal.dispose();
    matchHud.dispose();
    assetStudio.dispose();
    chrome.dispose();
    homeScreen.dispose();
    hud.dispose();
    engine.dispose();
  });
}

void bootstrap();
