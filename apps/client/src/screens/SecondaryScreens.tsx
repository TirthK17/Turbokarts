import { ACHIEVEMENTS, MAP_LIST, WEAPON_LIST, computeLevelFromXp } from '@tka/shared';
import type { GameSessionController } from '../networking/GameSessionController.js';
import { useGameStore } from '../stores/gameStore.js';
import { ArenaPreview } from '../components/ArenaPreview.js';

export function MapsScreen({ controller }: { controller: GameSessionController }) {
  const setScreen = useGameStore((s) => s.setScreen);
  const practiceConfig = useGameStore((s) => s.practiceConfig);
  const setPracticeConfig = useGameStore((s) => s.setPracticeConfig);

  return (
    <div className="pointer-events-auto relative z-10 flex h-full w-full flex-col bg-slate-950/80 p-4 sm:p-8 backdrop-blur-md">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-xs font-black tracking-widest text-cyan-400">{MAP_LIST.length} PLAYABLE 3D ARENAS</div>
          <h2 className="text-3xl font-black italic text-white">ARENA MAPS</h2>
        </div>
        <button
          type="button"
          onClick={() => setScreen('menu')}
          className="rounded-xl bg-cyan-400 px-5 py-2.5 text-xs font-black text-slate-950"
        >
          BACK
        </button>
      </div>

      <div className="mt-5 grid flex-1 grid-cols-1 gap-4 overflow-y-auto tka-scroll md:grid-cols-2 lg:grid-cols-3">
        {MAP_LIST.map((m) => (
          <div
            key={m.id}
            data-map-id={m.id}
            className="flex flex-col justify-between rounded-2xl border border-white/15 bg-slate-900/90 p-5"
          >
            <div>
              <ArenaPreview map={m} />
              {(m.id === 'ember_island' || m.id === 'alpine_rush') &&
                <span className="mb-2 inline-block rounded bg-amber-300 px-2 py-0.5 text-[10px] font-black text-slate-950">NEW ARENA</span>}
              <div className="text-[10px] font-black tracking-widest text-amber-300">{m.subtitle}</div>
              <h3 className="text-xl font-black text-white">{m.name}</h3>
              <p className="mt-1.5 text-xs text-slate-300">{m.description}</p>
              <div className="mt-3 text-[11px] font-bold text-cyan-300">
                Up to 20 racers · {m.mysteryBoxes.length} pickups · Multiple routes
              </div>
            </div>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setPracticeConfig({ mapId: m.id });
                  controller.startOfflinePractice({ ...practiceConfig, mapId: m.id });
                }}
                className="flex-1 rounded-xl bg-emerald-400 py-2.5 text-xs font-black text-slate-950"
              >
                PLAY PRACTICE
              </button>
              <button
                type="button"
                onClick={() => {
                  setPracticeConfig({ mapId: m.id });
                  void controller.joinQuickMatch(m.id);
                }}
                className="flex-1 rounded-xl bg-cyan-400 py-2.5 text-xs font-black text-slate-950"
              >
                QUICK MATCH
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function LeaderboardScreen() {
  const profile = useGameStore((s) => s.profile);
  const setScreen = useGameStore((s) => s.setScreen);
  const lvl = computeLevelFromXp(profile.xp);

  return (
    <div className="pointer-events-auto relative z-10 flex h-full w-full flex-col bg-slate-950/85 p-4 sm:p-8 backdrop-blur-md">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-xs font-black tracking-widest text-cyan-400">CAREER PROGRESSION</div>
          <h2 className="text-3xl font-black italic text-white">{profile.guestName} · LEVEL {lvl.level}</h2>
        </div>
        <button
          type="button"
          onClick={() => setScreen('menu')}
          className="rounded-xl bg-cyan-400 px-5 py-2.5 text-xs font-black text-slate-950"
        >
          BACK
        </button>
      </div>

      <div className="mt-4 grid flex-1 grid-cols-1 gap-4 overflow-y-auto tka-scroll lg:grid-cols-3">
        <div className="rounded-2xl border border-white/15 bg-slate-900/90 p-5 space-y-3">
          <div className="text-xs font-black text-cyan-300">CAREER STATS</div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl bg-slate-950 p-3"><div className="text-slate-400">KILLS</div><div className="text-2xl font-black text-amber-300">{profile.totalKills}</div></div>
            <div className="rounded-xl bg-slate-950 p-3"><div className="text-slate-400">WINS</div><div className="text-2xl font-black text-emerald-300">{profile.totalWins}</div></div>
            <div className="rounded-xl bg-slate-950 p-3"><div className="text-slate-400">MATCHES</div><div className="text-2xl font-black text-white">{profile.totalMatches}</div></div>
            <div className="rounded-xl bg-slate-950 p-3"><div className="text-slate-400">BEST STREAK</div><div className="text-2xl font-black text-cyan-300">{profile.bestStreak}</div></div>
          </div>
          <div>
            <div className="flex justify-between text-xs font-bold text-slate-300">
              <span>XP TO LEVEL {lvl.level + 1}</span>
              <span>{lvl.currentXp}/{lvl.nextXp}</span>
            </div>
            <div className="mt-1 h-2.5 rounded-full bg-slate-800 overflow-hidden">
              <div className="h-full bg-cyan-400" style={{ width: `${(lvl.currentXp / lvl.nextXp) * 100}%` }} />
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-white/15 bg-slate-900/90 p-5">
          <div className="text-xs font-black text-yellow-300 mb-3">
            ACHIEVEMENTS ({profile.unlockedAchievements.length}/{ACHIEVEMENTS.length})
          </div>
          <div className="space-y-2">
            {ACHIEVEMENTS.map((a) => {
              const ok = profile.unlockedAchievements.includes(a.id);
              return (
                <div
                  key={a.id}
                  className={`rounded-xl border px-3 py-2 text-xs ${
                    ok ? 'border-emerald-400/50 bg-emerald-500/15' : 'border-white/10 bg-slate-950/60 opacity-70'
                  }`}
                >
                  <div className="flex justify-between font-black">
                    <span>{a.title}</span>
                    <span className="text-yellow-300">+{a.rewardCoins}c</span>
                  </div>
                  <div className="text-[11px] text-slate-400">{a.description}</div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-white/15 bg-slate-900/90 p-5">
          <div className="text-xs font-black text-cyan-300 mb-3">RECENT MATCHES</div>
          {profile.history.length === 0 ? (
            <div className="text-xs text-slate-400">Complete a match to record your race history!</div>
          ) : (
            <div className="space-y-2">
              {profile.history.slice(0, 8).map((h, i) => (
                <div key={i} className="flex items-center justify-between rounded-xl bg-slate-950/70 px-3 py-2 text-xs">
                  <div>
                    <div className="font-black text-white">
                      #{h.rank}/{h.players} · {h.mapId.replace(/_/g, ' ')}
                    </div>
                    <div className="text-[10px] text-slate-400">{h.mode.toUpperCase()}</div>
                  </div>
                  <div className="font-mono font-black text-amber-300">
                    {h.kills}K / {h.deaths}D
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function HowToPlayScreen() {
  const setScreen = useGameStore((s) => s.setScreen);
  return (
    <div className="pointer-events-auto relative z-10 flex h-full w-full flex-col bg-slate-950/85 p-4 sm:p-8 backdrop-blur-md">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-xs font-black tracking-widest text-cyan-400">ARENA HANDBOOK</div>
          <h2 className="text-3xl font-black italic text-white">HOW TO PLAY</h2>
        </div>
        <button
          type="button"
          onClick={() => setScreen('menu')}
          className="rounded-xl bg-cyan-400 px-5 py-2.5 text-xs font-black text-slate-950"
        >
          BACK
        </button>
      </div>

      <div className="mt-4 grid flex-1 grid-cols-1 gap-4 overflow-y-auto tka-scroll lg:grid-cols-2">
        <div className="rounded-2xl border border-white/15 bg-slate-900/90 p-5 text-xs space-y-3">
          <h3 className="text-sm font-black text-cyan-300">CONTROLS (DESKTOP, TOUCH & GAMEPAD)</h3>
          <div className="grid grid-cols-2 gap-2">
            {[
              ['W / Up', 'Accelerate'],
              ['S / Down', 'Brake / Reverse'],
              ['A / D or Left / Right', 'Steer'],
              ['Space / Left Click', 'Fire / Use Item'],
              ['Shift', 'Drift (Release for Turbo!)'],
              ['R', 'Recover Kart'],
              ['C', 'Switch Camera View'],
              ['M', 'Toggle Minimap'],
              ['Tab', 'Hold for Full Scoreboard'],
              ['Esc / F', 'Settings / Fullscreen'],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between rounded-lg bg-slate-950 px-3 py-2">
                <span className="font-black text-yellow-300">{k}</span>
                <span className="text-slate-300">{v}</span>
              </div>
            ))}
          </div>
          <p className="text-slate-300 leading-relaxed">
            On phones & tablets, a multi-touch steering stick and Gas/Brake/Drift/Fire buttons appear automatically.
            You can also connect an Xbox/PlayStation gamepad anytime.
          </p>
        </div>

        <div className="rounded-2xl border border-white/15 bg-slate-900/90 p-5 text-xs">
          <h3 className="text-sm font-black text-orange-300 mb-3">14 ARSENAL WEAPONS & GADGETS</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {WEAPON_LIST.map((w) => (
              <div key={w.id} className="rounded-xl bg-slate-950/75 p-2.5 border border-white/10">
                <div className="flex justify-between font-black" style={{ color: w.color }}>
                  <span>{w.name}</span>
                  <span className="text-slate-400">x{w.ammo}</span>
                </div>
                <div className="mt-0.5 text-[11px] text-slate-300">{w.description}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
