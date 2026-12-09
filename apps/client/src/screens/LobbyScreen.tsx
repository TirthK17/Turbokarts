import { useState } from 'react';
import { DRIVER_CATALOG, GAME_CONFIG, MAP_LIST, type BotDifficulty, type MapId } from '@tka/shared';
import type { GameSessionController } from '../networking/GameSessionController.js';
import { useGameStore } from '../stores/gameStore.js';
import { computeFillGridBotCount, formatMatchDurationLabel } from '../utils/settingsHelpers.js';

interface Props {
  controller: GameSessionController;
}

export function LobbyScreen({ controller }: Props) {
  const hud = useGameStore((s) => s.hud);
  const snap = useGameStore((s) => s.latestSnapshot);
  const setScreen = useGameStore((s) => s.setScreen);
  const [copied, setCopied] = useState(false);
  const [manualInvite, setManualInvite] = useState(false);

  if (!snap) return null;

  const isHost = snap.hostId === hud.localId;
  const local = snap.karts.find((k) => k.id === hud.localId);
  const inviteUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/?join=${snap.roomCode}` : snap.roomCode;

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { setManualInvite(true); }
  };

  return (
    <div className="pointer-events-auto relative z-20 flex h-full w-full items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md">
      <div className="pit-lobby flex max-h-[94dvh] w-full max-w-4xl flex-col rounded-3xl border border-cyan-400/35 bg-slate-900/95 p-5 sm:p-7 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <div className="text-[11px] font-black tracking-widest text-cyan-400">
              {snap.isPrivate ? 'PRIVATE MULTIPLAYER LOBBY' : 'PUBLIC MATCHMAKING LOBBY'}
            </div>
            <h2 className="text-2xl font-black text-white">{snap.roomName}</h2>
            <p className="text-xs font-bold text-slate-400">
              Free-For-All Deathmatch · {formatMatchDurationLabel(GAME_CONFIG.matchDurationSec)} · {snap.activePlayerCount}/{snap.maxPlayers} Human Racers
              {snap.spectatorCount > 0 ? ` · ${snap.spectatorCount} Spectators` : ''}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="rounded-xl border border-yellow-400/40 bg-slate-950 px-3.5 py-2 text-center">
              <div className="text-[9px] font-bold text-slate-400">ROOM CODE</div>
              <div className="font-mono text-lg font-black tracking-widest text-yellow-300">{snap.roomCode}</div>
            </div>
            <button
              type="button"
              onClick={() => void copyInvite()}
              className="rounded-xl bg-cyan-400 px-4 py-3 text-xs font-black text-slate-950 hover:brightness-110"
            >
              {copied ? 'COPIED LINK!' : 'COPY INVITE'}
            </button>
          </div>
        </div>

        {manualInvite && <input aria-label="Room invitation link" readOnly value={inviteUrl} onFocus={e => e.target.select()} className="my-2 rounded bg-slate-950 p-2 text-sm" />}
        {/* Body */}
        <div className="mt-4 grid flex-1 grid-cols-1 gap-4 overflow-y-auto tka-scroll md:grid-cols-3">
          {/* Player Roster */}
          <div className="md:col-span-2 space-y-2">
            <div className="text-xs font-black tracking-wider text-slate-400">
              RACERS IN ROOM ({snap.karts.length}/{GAME_CONFIG.maxPlayers})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {snap.karts.map((k) => {
                const driver = DRIVER_CATALOG.find((d) => d.id === k.loadout.driver);
                return (
                  <div
                    key={k.id}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2 ${
                      k.id === hud.localId
                        ? 'border-cyan-400/60 bg-cyan-500/15'
                        : 'border-white/10 bg-slate-950/60'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-7 w-7 rounded-lg border border-white/20"
                        style={{ backgroundColor: k.loadout.bodyColor }}
                      />
                      <div>
                        <div className="text-xs font-black text-white">
                          {k.name}{' '}
                          {k.id === snap.hostId && (
                            <span className="ml-1 rounded bg-amber-400/20 px-1.5 py-0.5 text-[9px] text-amber-300">
                              HOST
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {k.loadout.chassis.replace(/_/g, ' ')} · {driver?.name ?? 'Driver'}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-black ${
                        k.ready ? 'bg-emerald-500/25 text-emerald-300' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {k.ready ? 'READY' : 'WAITING'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Room Controls */}
          <div className="space-y-3 rounded-2xl border border-white/10 bg-slate-950/60 p-4 text-xs font-bold">
            <div>
              <div className="text-slate-400">SELECTED ARENA</div>
              {isHost ? (
                <select
                  value={snap.mapId}
                  onChange={(e) => controller.sendHostAction({ action: 'change_map', mapId: e.target.value as MapId })}
                  className="mt-1.5 w-full rounded-xl bg-slate-900 px-3 py-2 text-white"
                >
                  {MAP_LIST.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="mt-1 text-sm font-black text-cyan-300">
                  {MAP_LIST.find((m) => m.id === snap.mapId)?.name}
                </div>
              )}
            </div>

            {isHost && (
              <div>
                <div className="text-slate-400">OPTIONAL AI BOTS</div>
                <div className="mt-1.5 flex gap-2">
                  {(() => {
                    const currentBots = snap.karts.filter((k) => k.isBot).length;
                    const targetBotCount = computeFillGridBotCount(snap.activePlayerCount, currentBots, 6);
                    const canFill = snap.activePlayerCount < 6 && targetBotCount > currentBots;
                    return (
                      <button
                        type="button"
                        disabled={!canFill}
                        onClick={() => {
                          if (!canFill) return;
                          controller.sendHostAction({
                            action: 'set_bots',
                            botCount: targetBotCount,
                            botDifficulty: snap.botDifficulty as BotDifficulty,
                          });
                        }}
                        className="flex-1 rounded-lg bg-slate-800 py-2 text-cyan-300 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        FILL GRID TO 6
                      </button>
                    );
                  })()}
                  <button
                    type="button"
                    onClick={() =>
                      controller.sendHostAction({
                        action: 'set_bots',
                        botCount: 0,
                        botDifficulty: snap.botDifficulty as BotDifficulty,
                      })
                    }
                    className="rounded-lg bg-slate-800 px-3 py-2 text-slate-300 hover:bg-slate-700"
                  >
                    CLEAR
                  </button>
                </div>
              </div>
            )}

            <div className="rounded-xl bg-slate-900/90 p-3 text-[11px] text-slate-300 leading-relaxed">
              {snap.isPrivate
                ? 'Private room: Host starts the battle whenever everyone is ready.'
                : 'Public match starts automatically when 2+ players join.'}
            </div>
          </div>
        </div>

        {/* Bottom Actions */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-4">
          <button
            type="button"
            onClick={() => {
              void controller.leaveSession();
              setScreen('menu');
            }}
            className="rounded-xl bg-slate-800 px-5 py-2.5 text-xs font-black text-rose-300 hover:bg-slate-700"
          >
            LEAVE ROOM
          </button>

          <div className="flex items-center gap-2.5">
            {!hud.isSpectator && (
              <button
                type="button"
                onClick={() => controller.setReady(!local?.ready)}
                className={`rounded-xl px-5 py-2.5 text-xs font-black ${
                  local?.ready ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-white hover:bg-slate-700'
                }`}
              >
                {local?.ready ? 'READY ✓' : 'READY UP'}
              </button>
            )}
            {isHost && (
              <button
                type="button"
                onClick={() => controller.sendHostAction({ action: 'start_match' })}
                className="rounded-xl bg-gradient-to-r from-orange-400 to-amber-400 px-6 py-2.5 text-xs font-black text-slate-950 shadow-lg hover:brightness-110"
              >
                START MATCH NOW
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
