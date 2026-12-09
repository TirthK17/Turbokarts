import { useEffect, useState } from 'react';
import { WEAPONS } from '@tka/shared';
import { determineWinners } from '@tka/simulation';
import { isTouchCapableDevice, type InputManager } from '../engine/InputManager.js';
import { useGameStore } from '../stores/gameStore.js';
import { MinimapCanvas } from './MinimapCanvas.js';
import { TouchControls } from './TouchControls.js';
import { WeaponIcon } from './WeaponIcon.js';

interface Props {
  inputManager: InputManager;
  onPlayAgain: () => void;
  onReturnMenu: () => void;
  onToggleFullscreen: () => void;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function GameHud({
  inputManager,
  onPlayAgain,
  onReturnMenu,
  onToggleFullscreen,
}: Props) {
  const hud = useGameStore((s) => s.hud);
  const showFps = useGameStore((s) => s.settings.showFps);
  const showRenderStats = useGameStore((s) => s.settings.renderStatsOverlay);
  const showScaleBadge = useGameStore((s) => s.settings.adaptiveResolution || s.settings.graphicsPreset === 'auto');
  const showNetDebug = useGameStore((s) => s.settings.networkDebugOverlay);
  const controlScheme = useGameStore((s) => s.settings.controlScheme);
  const sessionMode = useGameStore((s) => s.sessionMode);
  const scoreboardOpen = useGameStore((s) => s.scoreboardOpen);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const setScoreboardOpen = useGameStore((s) => s.setScoreboardOpen);
  const cycleCameraMode = useGameStore((s) => s.cycleCameraMode);
  const [touchAuto, setTouchAuto] = useState(false);

  useEffect(() => {
    setTouchAuto(isTouchCapableDevice());
  }, []);
  const touchOverlayActive = controlScheme === 'touch' || (controlScheme === 'auto' && touchAuto);

  const reduceMotion = useGameStore(s => s.settings.reducedMotion);
  const local = hud.localKart;
  const localRank = hud.leaderboard.findIndex((k) => k.id === hud.localId) + 1 || 1;
  const weaponDef = local?.weaponId ? WEAPONS[local.weaponId] : null;
  const rouletteDef = hud.rouletteWeapon ? WEAPONS[hud.rouletteWeapon] : null;
  const winners = determineWinners(hud.leaderboard);

  return (
    <>
      {/* Hit marker, frost chill, turbo rush speed lines & damage vignette */}
      {local?.alive && local.frostTimer > 0 && (
        <div
          data-testid="frost-hud-overlay"
          className="pointer-events-none fixed inset-0 z-10 border-[10px] border-sky-300/45 shadow-[inset_0_0_90px_rgba(56,189,248,0.45)]"
        />
      )}
      {local?.alive && local.turboRushTimer > 0 && !reduceMotion && (
        <div
          data-testid="turbo-speed-lines"
          className="pointer-events-none fixed inset-0 z-10 opacity-45"
          style={{
            background:
              'repeating-conic-gradient(from 0deg at 50% 50%, rgba(34,211,238,0.18) 0deg 2deg, transparent 2deg 15deg)',
            maskImage: 'radial-gradient(circle, transparent 48%, black 88%)',
            WebkitMaskImage: 'radial-gradient(circle, transparent 48%, black 88%)',
          }}
        />
      )}
      {hud.damageFlashTimer > 0 && (
        <div
          className="pointer-events-none fixed inset-0 z-10 border-[12px] border-rose-500/45 transition-opacity"
          style={{ opacity: reduceMotion ? 0.14 : Math.min(1, hud.damageFlashTimer * 2) }}
        />
      )}
      {hud.seekerLockWarning && local?.alive && (
        <div
          data-testid="seeker-lock-warning"
          className={`pointer-events-none fixed top-24 inset-x-0 z-25 flex justify-center ${
            reduceMotion ? '' : 'animate-pulse'
          }`}
        >
          <div className="rounded-full border border-fuchsia-400/70 bg-fuchsia-950/85 px-4 py-1 text-xs font-black tracking-widest text-fuchsia-200 shadow-lg">
            LOCK-ON WARNING · INCOMING SEEKER
          </div>
        </div>
      )}
      {hud.hitMarkerTimer > 0 && (
        <div className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center">
          <div className="h-7 w-7 rotate-45 border-2 border-yellow-300/90 opacity-90" />
        </div>
      )}

      {/* Top HUD Bar */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-wrap sm:flex-nowrap items-start justify-between gap-1.5 p-2 pt-[max(0.5rem,var(--safe-top))] sm:p-4">
        {/* Top-Left Live Leaderboard */}
        <div className="pointer-events-auto w-36 sm:w-60 rounded-xl border border-cyan-400/25 bg-slate-950/75 p-1.5 sm:p-2.5 backdrop-blur-md shadow-xl">
          <div className="mb-1 flex items-center justify-between text-[9px] sm:text-[10px] font-black tracking-wider text-cyan-300">
            <span>#{localRank}/{hud.leaderboard.length}</span>
            <span className="text-slate-400">{sessionMode === 'practice' ? 'PRACTICE' : `${hud.activePlayers}/${hud.maxPlayers} LIVE`}</span>
          </div>
          <div className="space-y-0.5 sm:space-y-1">
            {hud.leaderboard.slice(0, 3).map((k, idx) => (
              <div
                key={k.id}
                className={`flex items-center justify-between rounded px-1 py-0.5 text-[10px] sm:text-[11px] font-bold ${
                  k.id === hud.localId ? 'bg-cyan-500/25 text-cyan-200' : 'text-slate-200'
                }`}
              >
                <span className="truncate pr-1">
                  {idx + 1}. {k.name}
                </span>
                <span className="font-mono text-amber-300">{k.kills}</span>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setScoreboardOpen(!scoreboardOpen)}
            className="mt-1 w-full rounded bg-slate-800/80 py-0.5 text-[9px] sm:text-[10px] font-bold text-slate-300 hover:bg-slate-700"
          >
            {scoreboardOpen ? 'HIDE' : 'TAB · BOARD'}
          </button>
        </div>

        {/* Top-Center Health Bar & Match Timer */}
        <div className="order-3 sm:order-2 flex w-full sm:w-auto flex-col items-center gap-1">
          <div className="flex items-center gap-2.5 rounded-2xl border border-white/15 bg-slate-950/80 px-3 py-1 backdrop-blur-md shadow-xl sm:gap-3 sm:px-5 sm:py-1.5">
            <div className="text-center">
              <div className="text-[8px] sm:text-[9px] font-black tracking-widest text-cyan-400">TIME</div>
              <div className="font-mono text-base sm:text-2xl font-black text-white">
                {formatClock(hud.timeRemainingSec)}
              </div>
            </div>
            {local && (
              <>
                <div className="h-7 w-px bg-white/15" />
                <div className="w-28 sm:w-44">
                  <div className="mb-0.5 flex items-center justify-between text-[9px] sm:text-[10px] font-black">
                    <span className="text-emerald-300">HP {local.hp}</span>
                    {local.shieldHp > 0 && <span className="text-sky-300">+{local.shieldHp}</span>}
                    <span className="text-amber-300">
                      {local.kills}K / {local.deaths}D
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800 sm:h-2.5">
                    <div
                      className={`h-full transition-all duration-100 ${
                        local.hp > 50 ? 'bg-emerald-400' : local.hp > 25 ? 'bg-amber-400' : 'bg-rose-500'
                      }`}
                      style={{ width: `${Math.max(0, Math.min(100, local.hp))}%` }}
                    />
                  </div>
                </div>
              </>
            )}
          </div>

          {hud.bannerText && (
            <div
              className="rounded-full bg-slate-950/85 px-4 py-1 text-xs sm:text-sm font-black tracking-wider shadow-lg"
              style={{ color: hud.bannerColor }}
            >
              {hud.bannerText}
            </div>
          )}
        </div>

        {/* Top-Right Telemetry & Quick Buttons */}
        <div className="order-2 sm:order-3 pointer-events-auto flex flex-col items-end gap-1">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={cycleCameraMode}
              title="Switch Camera (C)"
              className="rounded-lg border border-white/15 bg-slate-950/75 px-2 py-1 text-[10px] sm:text-[11px] font-extrabold text-slate-200 hover:border-cyan-400"
            >
              CAM
            </button>
            <button
              type="button"
              onClick={onToggleFullscreen}
              title="Fullscreen (F)"
              className="hidden sm:inline-block rounded-lg border border-white/15 bg-slate-950/75 px-2.5 py-1 text-[11px] font-extrabold text-slate-200 hover:border-cyan-400"
            >
              FULL
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              title="Settings (Esc)"
              className="rounded-lg border border-cyan-400/40 bg-slate-950/80 px-2.5 py-1 text-[10px] sm:text-[11px] font-black text-cyan-300 hover:bg-cyan-500/20"
            >
              MENU
            </button>
          </div>
          <div className="rounded-lg bg-slate-950/65 px-2 py-0.5 text-[9px] sm:text-[10px] font-bold text-slate-300 backdrop-blur">
            {showFps ? `${hud.fps} FPS` : ''}
            {showFps && showScaleBadge ? ` · ${Math.round(hud.renderDebug.dynamicScale * 100)}%` : ''}
            {sessionMode === 'online' ? ` · ${hud.pingMs} ms` : ' · OFFLINE'}
          </div>
          {showRenderStats && (
            <div
              data-testid="render-stats-overlay"
              className="pointer-events-none mt-1 rounded-lg border border-emerald-400/30 bg-slate-950/85 px-2.5 py-1 font-mono text-[10px] leading-tight text-emerald-200 backdrop-blur shadow-lg"
            >
              <div>
                TIER {hud.renderDebug.tier.toUpperCase()} · DC {hud.renderDebug.drawCalls} · TRIS{' '}
                {hud.renderDebug.triangles} · SCALE {Math.round(hud.renderDebug.dynamicScale * 100)}%
              </div>
            </div>
          )}
          {showNetDebug && (
            <div
              data-testid="network-debug-overlay"
              className="pointer-events-none mt-1 rounded-lg border border-cyan-400/30 bg-slate-950/85 px-2.5 py-1.5 font-mono text-[10px] leading-tight text-cyan-200 backdrop-blur shadow-lg"
            >
              <div>PING {hud.netDebug.pingMs}ms · JIT {hud.netDebug.jitterMs}ms</div>
              <div>INTV {hud.netDebug.snapshotIntervalMs}ms · BUF {hud.netDebug.interpBufferMs}ms</div>
              <div>EXTRAP {hud.netDebug.extrapolationCount} · CORR {hud.netDebug.correctionCount} ({hud.netDebug.lastCorrectionM.toFixed(2)}m / max {hud.netDebug.maxCorrectionM.toFixed(2)}m)</div>
            </div>
          )}
          {/* Live Kill Feed */}
          <div className="hidden sm:flex flex-col items-end gap-1 mt-1">
            {hud.killFeed.slice(0, 4).map((kf) => (
              <div
                key={kf.eventId}
                className="rounded-md bg-slate-950/75 px-2.5 py-1 text-[11px] font-bold text-slate-200 backdrop-blur"
              >
                {kf.killerId === kf.victimId ? (
                  <>
                    <span className="text-amber-300">{kf.killerName}</span>{' '}
                    <span className="text-slate-400">
                      self-eliminated ({kf.weaponId === 'hazard' ? 'Hazard' : WEAPONS[kf.weaponId].shortName})
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-amber-300">{kf.killerName}</span>{' '}
                    <span className="text-slate-400">eliminated</span>{' '}
                    <span className="text-rose-300">{kf.victimName}</span>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Info Row: lifted cleanly above virtual pedals when touch controls are active */}
      <div
        className={`pointer-events-none fixed inset-x-0 z-10 flex items-end justify-between px-3 sm:px-5 ${
          touchOverlayActive ? 'bottom-44 sm:bottom-48' : 'bottom-4'
        }`}
      >
        <div className="pointer-events-auto flex items-end gap-2.5">
          <div className="hidden sm:block">
            <MinimapCanvas />
          </div>
          {local && (
            <div className="rounded-xl border border-cyan-400/25 bg-slate-950/75 px-3 py-2 backdrop-blur-md">
              <div className="flex items-baseline gap-1">
                <span className="font-mono text-2xl sm:text-3xl font-black italic text-white">
                  {Math.round(local.speed * 3.6)}
                </span>
                <span className="text-[10px] font-bold text-slate-400">KM/H</span>
              </div>
              <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all"
                  style={{ width: `${Math.min(100, (local.driftCharge / 1.4) * 100)}%` }}
                />
              </div>
              <div className="mt-0.5 text-[9px] font-black tracking-wider text-cyan-300">
                {local.drifting
                  ? local.driftCharge >= 1.25
                    ? 'ULTRA DRIFT!'
                    : local.driftCharge >= 0.55
                    ? 'DRIFT READY'
                    : 'DRIFTING'
                  : local.boosting
                  ? 'TURBO!'
                  : local.frostTimer > 0
                  ? 'CHILLED'
                  : 'READY'}
              </div>
            </div>
          )}
        </div>

        {/* Weapon Slot & Ammo */}
        <div className="rounded-2xl border-2 border-cyan-400/40 bg-slate-950/85 px-3.5 py-2 text-right backdrop-blur-md shadow-xl min-w-[154px]">
          <div className="text-[9px] font-black tracking-widest text-slate-400">WEAPON SLOT</div>
          {hud.rouletteSpinning && rouletteDef ? (
            <div className="mt-1 flex items-center justify-end gap-2 animate-pulse">
              <WeaponIcon weaponId={rouletteDef.id} size={28} />
              <span className="text-sm sm:text-base font-black text-yellow-300">
                {rouletteDef.shortName}
              </span>
            </div>
          ) : weaponDef && local ? (
            <div className="mt-0.5 flex items-center justify-end gap-2.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-slate-900/90">
                <WeaponIcon weaponId={weaponDef.id} size={30} />
              </div>
              <div>
                <div className="text-xs sm:text-sm font-black leading-tight" style={{ color: weaponDef.color }}>
                  {weaponDef.name.toUpperCase()}
                </div>
                <div className="flex items-center justify-end gap-1.5">
                  <span className="text-[10px] font-bold text-slate-400">AMMO</span>
                  <span className="font-mono text-lg font-black text-yellow-300 leading-none">{local.weaponAmmo}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-xs sm:text-sm font-bold text-slate-500 py-1">DRIVE INTO ? BOX</div>
          )}
        </div>
      </div>

      {/* Countdown Overlay */}
      {hud.phase === 'countdown' && (
        <div className="pointer-events-none fixed inset-0 z-30 flex flex-col items-center justify-center bg-slate-950/35">
          <div className="mb-3 flex gap-2 rounded-full bg-slate-950/90 px-3 py-2">
            {[3,2,1].map(n => <i key={n} className={`h-3 w-3 rounded-full ${Math.ceil(hud.phaseTimerSec) <= n ? 'bg-amber-400 shadow-[0_0_9px_#ffb82a]' : 'bg-slate-700'}`} />)}
          </div>
          <div className="text-sm font-black tracking-[0.35em] text-cyan-300">GET READY</div>
          <div className="text-7xl sm:text-9xl font-black italic text-yellow-300 drop-shadow-[0_4px_24px_rgba(250,204,21,0.5)]">
            {Math.max(1, Math.ceil(hud.phaseTimerSec))}
          </div>
        </div>
      )}

      {/* Eliminated / Respawn Countdown Overlay */}
      {local && !local.alive && hud.phase === 'active' && (
        <div className="pointer-events-none fixed inset-0 z-25 flex flex-col items-center justify-center bg-slate-950/45 backdrop-blur-[2px]">
          <div className="rounded-2xl border border-rose-500/40 bg-slate-950/90 px-8 py-5 text-center shadow-2xl">
            <div className="text-xs font-black tracking-widest text-rose-400">KART ELIMINATED</div>
            <div className="mt-1 text-xl sm:text-2xl font-black text-white">
              {(() => {
                const kf = hud.killFeed.find((k) => k.victimId === local.id);
                if (kf?.killerId === local.id) return 'Self-Eliminated!';
                return kf?.killerName ? `Eliminated by ${kf.killerName}!` : 'Destroyed!';
              })()}
            </div>
            <div className="mt-3 text-sm font-bold text-cyan-300">
              Respawning in{' '}
              <span className="font-mono text-2xl font-black text-yellow-300">
                {Math.max(1, Math.ceil(local.respawnTimer))}
              </span>
              s
            </div>
          </div>
        </div>
      )}

      {/* Tab Full Scoreboard Overlay */}
      {scoreboardOpen && hud.phase === 'active' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-2xl border border-cyan-400/35 bg-slate-900/95 p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-black tracking-wide text-cyan-300">
                LIVE ARENA SCOREBOARD ({hud.leaderboard.length} RACERS)
              </h2>
              <button
                type="button"
                onClick={() => setScoreboardOpen(false)}
                className="rounded-lg bg-slate-800 px-3 py-1 text-xs font-bold text-slate-200"
              >
                CLOSE
              </button>
            </div>
            <div className="max-h-[65dvh] overflow-y-auto tka-scroll">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="border-b border-slate-700 text-[11px] text-slate-400">
                  <tr>
                    <th className="py-2">#</th>
                    <th>RACER</th>
                    <th>KILLS</th>
                    <th>DEATHS</th>
                    <th>ASSISTS</th>
                    <th>STREAK</th>
                  </tr>
                </thead>
                <tbody>
                  {hud.leaderboard.map((k, idx) => (
                    <tr
                      key={k.id}
                      className={`border-b border-slate-800/70 ${
                        k.id === hud.localId ? 'bg-cyan-500/20 font-black text-cyan-200' : 'text-slate-200'
                      }`}
                    >
                      <td className="py-1.5 font-mono">{idx + 1}</td>
                      <td>{k.name}</td>
                      <td className="font-mono text-amber-300">{k.kills}</td>
                      <td className="font-mono text-rose-300">{k.deaths}</td>
                      <td className="font-mono text-sky-300">{k.assists}</td>
                      <td className="font-mono">{k.bestStreak}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Winner Celebration & Final Results Screen */}
      {(hud.phase === 'finished' || hud.phase === 'celebration') && (
        <div className="finish-flag" role="status"><small>CHEQUERED FLAG</small>
          <strong>{winners.length > 1 ? 'Joint victory' : `${winners[0]?.name ?? 'Champion'} wins`}</strong>
        </div>
      )}
      {hud.phase === 'results' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center overflow-hidden bg-slate-950/85 p-4 backdrop-blur-md">
          {/* Confetti overlay */}
          <div className="pointer-events-none fixed inset-0 overflow-hidden">
            {!reduceMotion && Array.from({ length: 24 }).map((_, i) => (
              <div
                key={i}
                className="confetti-piece absolute top-0 h-3 w-2 rounded-sm"
                style={{
                  left: `${(i * 4.1) % 100}%`,
                  animationDelay: `${(i % 7) * 0.35}s`,
                  backgroundColor: ['#22d3ee', '#fb923c', '#facc15', '#ec4899', '#4ade80'][i % 5],
                }}
              />
            ))}
          </div>

          <div className="race-results relative z-10 max-h-[95dvh] overflow-y-auto w-full max-w-3xl rounded-3xl border border-cyan-400/40 bg-slate-900/95 p-5 sm:p-7 shadow-2xl">
            <div className="text-center">
              <div className="text-xs font-black tracking-[0.3em] text-yellow-300">MATCH COMPLETE</div>
              <h2 className="mt-1 text-3xl sm:text-5xl font-black italic text-white">
                {winners.length > 1
                  ? `JOINT WINNERS: ${winners.map((w) => w.name).join(' & ')}`
                  : `${winners[0]?.name ?? 'CHAMPION'} WINS!`}
              </h2>
              {winners[0] && (
                <p className="mt-2 text-sm font-bold text-cyan-300">
                  1st Place · Kills: {winners[0].kills} · Deaths: {winners[0].deaths} · Assists: {winners[0].assists}
                </p>
              )}
              {sessionMode === 'online' && (
                <p className="mt-1 text-xs font-bold text-amber-300">
                  {hud.isPrivate ? 'Lobby opens' : 'Next round'} in {Math.max(1, Math.ceil(hud.phaseTimerSec))}s
                </p>
              )}
            </div>

            <div className="mt-4 max-h-56 overflow-y-auto tka-scroll rounded-xl border border-slate-700/70 bg-slate-950/60 p-3">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="border-b border-slate-800 text-[11px] text-slate-400">
                  <tr>
                    <th className="py-1.5">RANK</th>
                    <th>RACER</th>
                    <th>KILLS</th>
                    <th>DEATHS</th>
                    <th>ASSISTS</th>
                    <th>DMG</th>
                  </tr>
                </thead>
                <tbody>
                  {hud.leaderboard.map((k, idx) => (
                    <tr
                      key={k.id}
                      className={`border-b border-slate-800/50 ${
                        k.id === hud.localId ? 'bg-cyan-500/20 font-black text-cyan-200' : 'text-slate-200'
                      }`}
                    >
                      <td className="py-1.5 font-mono">#{idx + 1}</td>
                      <td>{k.name}</td>
                      <td className="font-mono text-amber-300">{k.kills}</td>
                      <td className="font-mono text-rose-300">{k.deaths}</td>
                      <td className="font-mono text-sky-300">{k.assists}</td>
                      <td className="font-mono">{k.damageDealt}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              {!hud.isSpectator && <button
                type="button"
                disabled={sessionMode === 'online' && hud.localId !== hud.hostId && local?.ready}
                onClick={onPlayAgain}
                className="rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 px-6 py-3 text-sm font-black text-slate-950 shadow-lg hover:brightness-110"
              >
                {sessionMode === 'online' && hud.localId !== hud.hostId ? (local?.ready ? 'READY FOR REMATCH' : 'READY UP') : 'PLAY AGAIN'}
              </button>}
              <button
                type="button"
                onClick={onReturnMenu}
                className="rounded-xl border border-slate-600 bg-slate-800/70 px-5 py-3 text-sm font-bold text-slate-200 hover:bg-slate-700"
              >
                MAIN MENU
              </button>
            </div>
          </div>
        </div>
      )}

      {hud.phase === 'active' && !hud.isSpectator && <TouchControls inputManager={inputManager} />}
    </>
  );
}
