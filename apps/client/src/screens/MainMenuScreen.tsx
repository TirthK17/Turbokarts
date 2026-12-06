import { useState } from 'react';
import { MAP_LIST, type BotDifficulty, type MapId } from '@tka/shared';
import type { GameSessionController } from '../networking/GameSessionController.js';
import { useGameStore } from '../stores/gameStore.js';

interface Props {
  controller: GameSessionController;
  onToggleFullscreen: () => void;
  onUiClick: () => void;
}

export function MainMenuScreen({ controller, onToggleFullscreen, onUiClick }: Props) {
  const profile = useGameStore((s) => s.profile);
  const serverStatus = useGameStore((s) => s.serverStatus);
  const practiceConfig = useGameStore((s) => s.practiceConfig);
  const setGuestName = useGameStore((s) => s.setGuestName);
  const setPracticeConfig = useGameStore((s) => s.setPracticeConfig);
  const setScreen = useGameStore((s) => s.setScreen);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);

  const [modal, setModal] = useState<'none' | 'create' | 'join' | 'practice'>('none');
  const [joinCode, setJoinCode] = useState('');
  const [spectateJoin, setSpectateJoin] = useState(false);
  const [roomName, setRoomName] = useState('');
  const [roomMap, setRoomMap] = useState<MapId>('tropical_turbo_bay');
  const [roomBots, setRoomBots] = useState(0);
  const [roomDiff, setRoomDiff] = useState<BotDifficulty>('normal');

  return (
    <div className="pointer-events-auto relative z-10 flex h-full w-full flex-col justify-between overflow-y-auto tka-scroll bg-gradient-to-r from-[#070d1d]/92 via-[#070d1d]/65 to-transparent p-4 sm:p-8">
      {/* Top Status Strip */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 font-black italic text-slate-950 shadow-lg shadow-cyan-500/30">
            TK
          </div>
          <div>
            <div className="text-sm font-black tracking-widest text-white">TURBO KARTS ARENA</div>
            <div className="text-[11px] font-bold text-cyan-300">
              v{serverStatus.version} · LVL {profile.level} · {profile.coins} COINS
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-slate-950/75 px-3 py-1.5 backdrop-blur">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                serverStatus.reachable ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-amber-400'
              }`}
            />
            <span className="text-xs font-extrabold text-slate-200">
              {serverStatus.reachable
                ? `ONLINE · ${serverStatus.onlinePlayers} PLAYERS`
                : 'SERVER OFFLINE · LOCAL MODE READY'}
            </span>
          </div>

          <input
            aria-label="Guest Racer Name"
            value={profile.guestName}
            onChange={(e) => setGuestName(e.target.value)}
            maxLength={18}
            placeholder="Racer Name"
            className="w-36 rounded-xl border border-cyan-400/35 bg-slate-950/85 px-3 py-1.5 text-xs font-black text-white outline-none focus:border-cyan-300"
          />
        </div>
      </header>

      {/* Main Hero & Action Panel */}
      <main className="my-auto flex flex-col items-start py-4">
        <span className="rounded-full border border-orange-400/40 bg-orange-500/20 px-3 py-1 text-[10px] font-black tracking-widest text-orange-300">
          20-PLAYER 3D ARENA KART COMBAT
        </span>
        <h1 className="mt-3 text-4xl font-black italic leading-[0.9] tracking-tight text-white sm:text-6xl lg:text-7xl">
          TURBO KARTS
          <span className="block bg-gradient-to-r from-cyan-300 via-sky-400 to-orange-400 bg-clip-text text-transparent">
            ARENA
          </span>
        </h1>
        <p className="mt-3 max-w-md text-xs sm:text-sm leading-relaxed text-slate-300">
          Drift through tropical bridges, smash mystery weapon boxes, outmaneuver 19 rivals in 10-minute
          free-for-all battles across desktop, tablet, and mobile browsers.
        </p>

        {/* Primary Play Actions */}
        <div className="mt-5 flex w-full max-w-md flex-col gap-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              id="btn-play-now"
              onClick={() => {
                onUiClick();
                if (serverStatus.reachable) void controller.joinQuickMatch(practiceConfig.mapId);
                else controller.startOfflinePractice(practiceConfig);
              }}
              className="flex items-center justify-between rounded-2xl bg-gradient-to-r from-cyan-400 to-blue-500 px-5 py-3.5 text-sm font-black tracking-wide text-slate-950 shadow-lg shadow-cyan-500/25 transition hover:brightness-110"
            >
              <span>PLAY NOW</span>
              <span>→</span>
            </button>

            <button
              type="button"
              id="btn-quick-match"
              onClick={() => {
                onUiClick();
                void controller.joinQuickMatch(practiceConfig.mapId);
              }}
              className="flex items-center justify-between rounded-2xl border border-cyan-400/45 bg-slate-900/85 px-5 py-3.5 text-sm font-black tracking-wide text-cyan-300 backdrop-blur transition hover:bg-cyan-500/20"
            >
              <span>QUICK MATCH</span>
              <span>⚡</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <button
              type="button"
              id="btn-create-room"
              onClick={() => {
                onUiClick();
                setModal('create');
              }}
              className="rounded-xl border border-orange-400/40 bg-slate-900/80 px-3 py-2.5 text-xs font-black text-orange-300 backdrop-blur hover:bg-orange-500/20"
            >
              CREATE ROOM
            </button>
            <button
              type="button"
              id="btn-join-room"
              onClick={() => {
                onUiClick();
                void controller.refreshServerStatus();
                setModal('join');
              }}
              className="rounded-xl border border-yellow-400/40 bg-slate-900/80 px-3 py-2.5 text-xs font-black text-yellow-300 backdrop-blur hover:bg-yellow-500/20"
            >
              JOIN ROOM
            </button>
            <button
              type="button"
              id="btn-practice"
              onClick={() => {
                onUiClick();
                setModal('practice');
              }}
              className="col-span-2 sm:col-span-1 rounded-xl border border-emerald-400/40 bg-slate-900/80 px-3 py-2.5 text-xs font-black text-emerald-300 backdrop-blur hover:bg-emerald-500/20"
            >
              PRACTICE (AI)
            </button>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-1">
            {[
              ['GARAGE', () => setScreen('garage')],
              ['MAPS', () => setScreen('maps')],
              ['CAREER', () => setScreen('leaderboard')],
              ['GUIDE', () => setScreen('howtoplay')],
              ['SETTINGS', () => setSettingsOpen(true)],
              ['FULL', onToggleFullscreen],
            ].map(([label, handler]) => (
              <button
                key={label as string}
                type="button"
                onClick={() => {
                  onUiClick();
                  (handler as () => void)();
                }}
                className="rounded-xl border border-white/15 bg-slate-950/75 px-2 py-2 text-[11px] font-extrabold text-slate-200 hover:border-cyan-400"
              >
                {label as string}
              </button>
            ))}
          </div>
        </div>
      </main>

      {/* Footer Daily Challenge */}
      <footer className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-400">
        <div className="rounded-xl border border-white/10 bg-slate-950/75 px-3 py-1.5 backdrop-blur">
          DAILY CHALLENGE: <span className="text-yellow-300">{profile.dailyChallenge.title}</span> (
          {profile.dailyChallenge.progress}/{profile.dailyChallenge.target})
          {profile.dailyChallenge.completed && ' ✓ COMPLETED'}
        </div>
        <div>WASD / ARROWS · SPACE FIRE · SHIFT DRIFT · TOUCH & GAMEPAD SUPPORTED</div>
      </footer>

      {/* Modal: Create Private Room */}
      {modal === 'create' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md">
          <div className="w-full max-w-md rounded-3xl border border-cyan-400/35 bg-slate-900 p-6 shadow-2xl">
            <h2 className="text-xl font-black text-white">CREATE PRIVATE ROOM</h2>
            <p className="mt-1 text-xs text-slate-400">Get a 6-character code to invite up to 19 friends.</p>

            <div className="mt-4 space-y-3 text-xs font-bold">
              <label className="block">
                <span className="text-slate-300">ROOM NAME</span>
                <input
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder={`${profile.guestName}'s Arena`}
                  maxLength={24}
                  className="mt-1 w-full rounded-xl bg-slate-950 px-3 py-2 text-white"
                />
              </label>

              <label className="block">
                <span className="text-slate-300">ARENA MAP</span>
                <select
                  value={roomMap}
                  onChange={(e) => setRoomMap(e.target.value as MapId)}
                  className="mt-1 w-full rounded-xl bg-slate-950 px-3 py-2 text-white"
                >
                  {MAP_LIST.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} — {m.subtitle}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-slate-300">AI BOTS ({roomBots})</span>
                  <input
                    type="range"
                    min="0"
                    max="19"
                    value={roomBots}
                    onChange={(e) => setRoomBots(Number(e.target.value))}
                    className="mt-2 w-full"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-300">BOT SKILL</span>
                  <select
                    value={roomDiff}
                    onChange={(e) => setRoomDiff(e.target.value as BotDifficulty)}
                    className="mt-1 w-full rounded-xl bg-slate-950 px-3 py-2 text-white"
                  >
                    <option value="easy">Easy</option>
                    <option value="normal">Normal</option>
                    <option value="hard">Hard</option>
                  </select>
                </label>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModal('none')}
                className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-bold text-slate-300"
              >
                CANCEL
              </button>
              <button
                type="button"
                onClick={() => {
                  setModal('none');
                  void controller.createPrivateRoom({
                    mapId: roomMap,
                    botCount: roomBots,
                    botDifficulty: roomDiff,
                    roomName,
                  });
                }}
                className="rounded-xl bg-cyan-400 px-5 py-2 text-xs font-black text-slate-950"
              >
                CREATE LOBBY
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Join Room / Public Rooms */}
      {modal === 'join' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md">
          <div className="w-full max-w-lg rounded-3xl border border-cyan-400/35 bg-slate-900 p-6 shadow-2xl">
            <h2 className="text-xl font-black text-white">JOIN MULTIPLAYER ROOM</h2>

            <div className="mt-3 flex gap-2">
              <input
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                maxLength={6}
                placeholder="ENTER 6-CHAR CODE"
                className="flex-1 rounded-xl border border-cyan-400/40 bg-slate-950 px-4 py-2.5 font-mono text-sm font-black tracking-widest text-white uppercase"
              />
              <button
                type="button"
                onClick={() => {
                  setModal('none');
                  void controller.joinByCode(joinCode, spectateJoin);
                }}
                className="rounded-xl bg-yellow-400 px-5 py-2.5 text-xs font-black text-slate-950"
              >
                JOIN CODE
              </button>
            </div>

            <label className="mt-2 flex items-center gap-2 text-xs font-bold text-slate-300">
              <input
                type="checkbox"
                checked={spectateJoin}
                onChange={(e) => setSpectateJoin(e.target.checked)}
                className="accent-cyan-400"
              />
              Join as Spectator (when room is racing)
            </label>

            <div className="mt-4">
              <div className="mb-2 flex items-center justify-between text-xs font-bold text-slate-400">
                <span>AVAILABLE PUBLIC ROOMS</span>
                <button
                  type="button"
                  onClick={() => void controller.refreshServerStatus()}
                  className="text-cyan-300 hover:underline"
                >
                  REFRESH
                </button>
              </div>
              <div className="max-h-48 space-y-2 overflow-y-auto tka-scroll">
                {serverStatus.rooms.length === 0 ? (
                  <div className="rounded-xl bg-slate-950/60 p-4 text-center text-xs text-slate-400">
                    {serverStatus.reachable
                      ? 'No active public rooms yet — click QUICK MATCH to open one!'
                      : 'Multiplayer server offline. Run `npm run dev` to host or use PRACTICE mode.'}
                  </div>
                ) : (
                  serverStatus.rooms.map((r) => (
                    <div
                      key={r.roomId}
                      className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-950/70 px-3.5 py-2.5"
                    >
                      <div>
                        <div className="text-xs font-black text-white">{r.roomName}</div>
                        <div className="text-[11px] text-slate-400">
                          {r.mapId.replace(/_/g, ' ').toUpperCase()} · {r.players}/{r.maxPlayers} RACERS
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setModal('none');
                          void controller.joinPublicRoomById(r.roomId, spectateJoin);
                        }}
                        className="rounded-lg bg-cyan-400 px-3.5 py-1.5 text-xs font-black text-slate-950"
                      >
                        JOIN
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setModal('none')}
                className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-bold text-slate-300"
              >
                CLOSE
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Offline Practice Setup */}
      {modal === 'practice' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md">
          <div className="w-full max-w-md rounded-3xl border border-emerald-400/35 bg-slate-900 p-6 shadow-2xl">
            <h2 className="text-xl font-black text-white">OFFLINE PRACTICE ARENA</h2>
            <p className="mt-1 text-xs text-slate-400">Runs 100% locally in your browser with AI opponents.</p>

            <div className="mt-4 space-y-3 text-xs font-bold">
              <label className="block">
                <span className="text-slate-300">ARENA MAP</span>
                <select
                  value={practiceConfig.mapId}
                  onChange={(e) => setPracticeConfig({ mapId: e.target.value as MapId })}
                  className="mt-1 w-full rounded-xl bg-slate-950 px-3 py-2 text-white"
                >
                  {MAP_LIST.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-slate-300">AI OPPONENTS ({practiceConfig.botCount}/19)</span>
                <input
                  type="range"
                  min="1"
                  max="19"
                  value={practiceConfig.botCount}
                  onChange={(e) => setPracticeConfig({ botCount: Number(e.target.value) })}
                  className="mt-1.5 w-full"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-slate-300">DIFFICULTY</span>
                  <select
                    value={practiceConfig.botDifficulty}
                    onChange={(e) => setPracticeConfig({ botDifficulty: e.target.value as BotDifficulty })}
                    className="mt-1 w-full rounded-xl bg-slate-950 px-3 py-2 text-white"
                  >
                    <option value="easy">Easy</option>
                    <option value="normal">Normal</option>
                    <option value="hard">Hard</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-slate-300">MATCH DURATION</span>
                  <select
                    value={practiceConfig.matchDurationSec}
                    onChange={(e) => setPracticeConfig({ matchDurationSec: Number(e.target.value) })}
                    className="mt-1 w-full rounded-xl bg-slate-950 px-3 py-2 text-white"
                  >
                    <option value={600}>10 Minutes (Standard)</option>
                    <option value={300}>5 Minutes (Quick)</option>
                    <option value={180}>3 Minutes (Blitz)</option>
                  </select>
                </label>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModal('none')}
                className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-bold text-slate-300"
              >
                CANCEL
              </button>
              <button
                type="button"
                id="btn-start-practice"
                onClick={() => {
                  setModal('none');
                  controller.startOfflinePractice(practiceConfig);
                }}
                className="rounded-xl bg-emerald-400 px-5 py-2 text-xs font-black text-slate-950"
              >
                LAUNCH PRACTICE
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
