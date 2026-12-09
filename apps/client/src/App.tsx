import { useEffect, useRef } from 'react';
import { MAPS } from '@tka/shared';
import { GameHud } from './components/GameHud.js';
import { SettingsModal } from './components/SettingsModal.js';
import { SoundEngine } from './audio/SoundEngine.js';
import { InputManager } from './engine/InputManager.js';
import { GameSessionController } from './networking/GameSessionController.js';
import { ArenaRenderer } from './rendering/ArenaRenderer.js';
import { GarageScreen } from './screens/GarageScreen.js';
import { LobbyScreen } from './screens/LobbyScreen.js';
import { MainMenuScreen } from './screens/MainMenuScreen.js';
import { HowToPlayScreen, LeaderboardScreen, MapsScreen } from './screens/SecondaryScreens.js';
import { useGameStore } from './stores/gameStore.js';

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<ArenaRenderer | null>(null);

  const screen = useGameStore((s) => s.screen);
  const settings = useGameStore((s) => s.settings);
  const loadingStatus = useGameStore((s) => s.loadingStatus);
  const errorModal = useGameStore((s) => s.errorModal);
  const setErrorModal = useGameStore((s) => s.setErrorModal);
  const setScreen = useGameStore((s) => s.setScreen);

  // Singleton engine managers stored in refs across renders
  const soundRef = useRef<SoundEngine | null>(null);
  const inputRef = useRef<InputManager | null>(null);
  const controllerRef = useRef<GameSessionController | null>(null);

  if (!soundRef.current) {
    soundRef.current = new SoundEngine(useGameStore.getState().settings);
  }
  if (!controllerRef.current) {
    controllerRef.current = new GameSessionController(soundRef.current);
  }
  if (!inputRef.current) {
    inputRef.current = new InputManager(useGameStore.getState().settings, {
      onAction: (action) => {
        const st = useGameStore.getState();
        if (action === 'camera') st.cycleCameraMode();
        if (action === 'minimap') st.updateSettings({ showMinimap: !st.settings.showMinimap });
        if (action === 'settings') st.setSettingsOpen(!st.settingsOpen);
        if (action === 'fullscreen') toggleFullscreen();
      },
      onScoreboardChange: (open) => useGameStore.getState().setScoreboardOpen(open),
    });
  }

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  };

  useEffect(() => {
    soundRef.current?.updateSettings(settings);
    inputRef.current?.updateSettings(settings);
    rendererRef.current?.applySettings(settings);
  }, [settings]);

  useEffect(() => {
    inputRef.current?.setGameplayActive(screen === 'playing' && !useGameStore.getState().settingsOpen);
  }, [screen]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const controller = controllerRef.current!;
    const inputManager = inputRef.current!;
    const sound = soundRef.current!;
    if (!canvas) return;

    inputManager.bindWindowEvents();
    let mounted = true;
    const unlockAudio = () => sound.unlock();
    window.addEventListener('pointerdown', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });

    try {
      const renderer = new ArenaRenderer(canvas, useGameStore.getState().settings, () => {
        useGameStore.getState().setErrorModal({
          title: 'Graphics Context Lost',
          message: 'Your browser temporarily lost WebGL graphics context. Return to Menu or reload the page.',
        });
      });
      rendererRef.current = renderer;
      controller.attachRenderer(renderer);
    } catch (err) {
      useGameStore.getState().setErrorModal({
        title: 'WebGL Unavailable',
        message: err instanceof Error ? err.message : 'Unable to initialize 3D WebGL renderer.',
      });
    }

    // Check server status & URL invitation ?join=CODE
    void controller.refreshServerStatus();
    queueMicrotask(async () => {
      if (!mounted) return;
      const url = new URL(window.location.href);
      const code = url.searchParams.get('join');
      if (code) {
        await controller.joinByCode(code);
        if (mounted && useGameStore.getState().sessionMode === 'online') {
          url.searchParams.delete('join');
          window.history.replaceState(null, '', url);
        }
      } else {
        await controller.restoreSession();
      }
    });

    const statusPoll = window.setInterval(() => {
      if (useGameStore.getState().screen === 'menu') {
        void controller.refreshServerStatus();
      }
    }, 8000);

    let raf = 0;
    let lastMs = performance.now();
    const tick = (nowMs: number) => {
      const dt = Math.max(0.001, (nowMs - lastMs) / 1000);
      lastMs = nowMs;

      const renderer = rendererRef.current;
      const state = useGameStore.getState();
      inputManager.setGameplayActive(state.screen === 'playing' && !state.settingsOpen);

      if (renderer) {
        const input = inputManager.sample();
        controller.frame(dt, input, renderer);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    // Read-only debug helper for Playwright E2E checks
    (window as unknown as Record<string, unknown>).TurboKartsDebug = {
      snapshot: () => {
        const s = useGameStore.getState();
        return {
          screen: s.screen,
          sessionMode: s.sessionMode,
          phase: s.hud.phase,
          localId: s.hud.localId,
          timeRemainingSec: s.hud.timeRemainingSec,
          roomCode: s.hud.roomCode,
          localKart: s.hud.localKart,
          netDebug: s.hud.netDebug,
          mapBounds: MAPS[s.hud.mapId].halfX,
          mapId: s.hud.mapId,
          kartsCount: s.latestSnapshot?.karts.length ?? 0,
          boxesCount: s.latestSnapshot?.boxes.length ?? 0,
        };
      },
    };

    return () => {
      mounted = false;
      cancelAnimationFrame(raf);
      clearInterval(statusPoll);
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
      rendererRef.current?.dispose();
      inputManager.dispose();
      sound.dispose();
    };
  }, []);

  const handleLeaveToMenu = () => {
    void controllerRef.current?.leaveSession();
    setScreen('menu');
  };

  const handlePlayAgain = () => {
    const state = useGameStore.getState();
    if (state.sessionMode === 'practice') {
      controllerRef.current?.startOfflinePractice(state.practiceConfig);
    } else if (state.hud.hostId === state.hud.localId) {
      controllerRef.current?.sendHostAction({ action: 'start_match' });
    } else {
      controllerRef.current?.setReady(true);
    }
  };

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#070d1d]">
      {/* Full-bleed 3D WebGL Canvas */}
      <canvas
        ref={canvasRef}
        id="tka-canvas"
        aria-label="Turbo Karts Arena 3D Viewport"
        onMouseDown={(e) => {
          if (e.button === 0 && screen === 'playing') inputRef.current?.setMouseFire(true);
        }}
        onMouseUp={() => inputRef.current?.setMouseFire(false)}
        className="game-canvas-touch fixed inset-0 h-full w-full block"
      />

      {screen === 'menu' && (
        <MainMenuScreen
          controller={controllerRef.current}
          onToggleFullscreen={toggleFullscreen}
          onUiClick={() => soundRef.current?.playUiClick()}
        />
      )}

      {screen === 'lobby' && <LobbyScreen controller={controllerRef.current} />}

      {screen === 'garage' && <GarageScreen rendererRef={rendererRef} />}

      {screen === 'maps' && <MapsScreen controller={controllerRef.current} />}

      {screen === 'leaderboard' && <LeaderboardScreen />}

      {screen === 'howtoplay' && <HowToPlayScreen />}

      {screen === 'playing' && (
        <GameHud
          inputManager={inputRef.current}
          onPlayAgain={handlePlayAgain}
          onReturnMenu={handleLeaveToMenu}
          onToggleFullscreen={toggleFullscreen}
        />
      )}

      <SettingsModal onLeaveMatch={handleLeaveToMenu} onToggleFullscreen={toggleFullscreen} />

      {/* Professional Loading Overlay */}
      {loadingStatus.active && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#070d1d]/95 p-6 text-center backdrop-blur-md">
          <div className="h-14 w-14 animate-spin rounded-2xl border-4 border-cyan-400 border-t-orange-400" />
          <h2 className="mt-5 text-2xl font-black italic text-white">TURBO KARTS ARENA</h2>
          <p className="mt-1 text-xs font-bold text-cyan-300">{loadingStatus.message}</p>
          <div className="mt-4 h-2 w-64 overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-gradient-to-r from-cyan-400 to-orange-400 transition-all"
              style={{ width: `${loadingStatus.progress}%` }}
            />
          </div>
          <p className="mt-4 max-w-sm text-xs text-slate-400">TIP: {loadingStatus.tip}</p>
        </div>
      )}

      {/* Recoverable Error Modal */}
      {errorModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md">
          <div className="w-full max-w-md rounded-3xl border border-rose-500/45 bg-slate-900 p-6 text-center shadow-2xl">
            <div className="text-xs font-black tracking-widest text-rose-400">ARENA NOTICE</div>
            <h3 className="mt-1 text-xl font-black text-white">{errorModal.title}</h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">{errorModal.message}</p>
            <div className="mt-5 flex justify-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setErrorModal(null);
                  handleLeaveToMenu();
                }}
                className="rounded-xl bg-cyan-400 px-5 py-2.5 text-xs font-black text-slate-950"
              >
                RETURN TO MENU
              </button>
              <button
                type="button"
                onClick={() => {
                  setErrorModal(null);
                  controllerRef.current?.startOfflinePractice(useGameStore.getState().practiceConfig);
                }}
                className="rounded-xl bg-emerald-400 px-5 py-2.5 text-xs font-black text-slate-950"
              >
                PLAY OFFLINE PRACTICE
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
export default App;
