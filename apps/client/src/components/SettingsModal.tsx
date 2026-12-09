import { useState } from 'react';
import type { ControlAction, GraphicsPreset } from '@tka/shared';
import { useGameStore } from '../stores/gameStore.js';

interface Props {
  onLeaveMatch?: () => void;
  onToggleFullscreen: () => void;
}

const BINDABLE_ACTIONS: { action: ControlAction; label: string }[] = [
  { action: 'forward', label: 'Accelerate' },
  { action: 'back', label: 'Brake / Reverse' },
  { action: 'left', label: 'Steer Left' },
  { action: 'right', label: 'Steer Right' },
  { action: 'fire', label: 'Fire / Activate Weapon' },
  { action: 'drift', label: 'Drift' },
  { action: 'recover', label: 'Recover Kart' },
  { action: 'camera', label: 'Change Camera' },
  { action: 'minimap', label: 'Toggle Minimap' },
  { action: 'scoreboard', label: 'Scoreboard' },
  { action: 'fullscreen', label: 'Fullscreen' },
];

export function SettingsModal({ onLeaveMatch, onToggleFullscreen }: Props) {
  const settingsOpen = useGameStore((s) => s.settingsOpen);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const settings = useGameStore((s) => s.settings);
  const updateSettings = useGameStore((s) => s.updateSettings);
  const restoreDefaults = useGameStore((s) => s.restoreDefaultSettings);
  const screen = useGameStore((s) => s.screen);

  const sessionMode = useGameStore(s => s.sessionMode);
  const [tab, setTab] = useState<'graphics' | 'controls' | 'audio'>('graphics');
  const [rebinding, setRebinding] = useState<ControlAction | null>(null);

  if (!settingsOpen) return null;

  const applyPreset = (preset: GraphicsPreset) => {
    if (preset === 'custom') { updateSettings({ graphicsPreset: preset }); return; }
    if (preset === 'low' || (preset === 'auto' && window.matchMedia('(pointer: coarse)').matches)) {
      updateSettings({
        graphicsPreset: preset,
        shadows: false,
        bloom: false,
        particles: 'low',
        waterQuality: 'low',
        environmentDetail: 'low',
        antialiasing: false,
        renderScale: 0.85,
      });
    } else if (preset === 'medium') {
      updateSettings({
        graphicsPreset: preset,
        shadows: true,
        bloom: false,
        particles: 'medium',
        waterQuality: 'low',
        environmentDetail: 'medium',
        antialiasing: true,
        renderScale: 1.0,
      });
    } else {
      updateSettings({
        graphicsPreset: preset,
        shadows: true,
        bloom: true,
        particles: 'high',
        waterQuality: 'high',
        environmentDetail: 'high',
        antialiasing: true,
        renderScale: preset === 'ultra' ? 1.25 : 1.0,
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-md"
      onKeyDown={(e) => {
        if (rebinding) {
          e.preventDefault();
          e.stopPropagation();
          updateSettings({
            keyBindings: {
              ...settings.keyBindings,
              [rebinding]: [e.code],
            },
          });
          setRebinding(null);
        }
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col rounded-3xl border border-cyan-400/35 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-xl font-black tracking-wide text-white">SETTINGS</h2>
            <p className="text-xs text-slate-400">{screen === 'playing' ? (sessionMode === 'practice' ? 'Practice paused' : 'Online match in progress') : 'Preferences saved on this device'}</p>
          </div>
          <button
            type="button"
            onClick={() => setSettingsOpen(false)}
            className="rounded-xl bg-cyan-400 px-4 py-2 text-xs font-black text-slate-950"
          >
            DONE
          </button>
        </div>

        {/* Category Tabs */}
        <div className="mt-3 flex gap-2">
          {(['graphics', 'controls', 'audio'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`rounded-xl px-4 py-2 text-xs font-black uppercase tracking-wider ${
                tab === t ? 'bg-cyan-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="mt-4 flex-1 space-y-4 overflow-y-auto tka-scroll pr-1 text-sm">
          {tab === 'graphics' && (
            <>
              <div>
                <label className="text-xs font-bold text-slate-300">GRAPHICS QUALITY PRESET</label>
                <div className="mt-1.5 grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {(['low', 'medium', 'high', 'ultra', 'auto', 'custom'] as GraphicsPreset[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => applyPreset(p)}
                      className={`rounded-lg py-2 text-xs font-black uppercase ${
                        settings.graphicsPreset === p
                          ? 'bg-cyan-400 text-slate-950'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 rounded-xl bg-slate-800/60 p-3">
                  <span className="text-xs font-bold text-slate-300">
                    Render Scale: {Math.round(settings.renderScale * 100)}%
                  </span>
                  <input
                    type="range"
                    min="0.6"
                    max="1.35"
                    step="0.05"
                    value={settings.renderScale}
                    onChange={(e) =>
                      updateSettings({ graphicsPreset: 'custom', renderScale: Number(e.target.value) })
                    }
                  />
                </label>

                <label className="flex flex-col gap-1 rounded-xl bg-slate-800/60 p-3">
                  <span className="text-xs font-bold text-slate-300">Field of View: {settings.fov}°</span>
                  <input
                    type="range"
                    min="52"
                    max="85"
                    step="1"
                    value={settings.fov}
                    onChange={(e) => updateSettings({ fov: Number(e.target.value) })}
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs font-bold">
                {(
                  [
                    ['shadows', 'Shadows'],
                    ['bloom', 'Pickup Glow'],
                    ['antialiasing', 'Anti-Aliasing (on reload)'],
                    ['cameraShake', 'Camera Shake'],
                    ['reducedMotion', 'Reduced Motion'],
                    ['showFps', 'Show FPS'],
                    ['showMinimap', 'Show Minimap'],
                    ['networkDebugOverlay', 'Network Debug'],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center justify-between rounded-xl bg-slate-800/60 px-3 py-2.5 cursor-pointer"
                  >
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(settings[key])}
                      onChange={(e) => updateSettings({ [key]: e.target.checked })}
                      className="h-4 w-4 accent-cyan-400"
                    />
                  </label>
                ))}
                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  className="rounded-xl bg-slate-800 px-3 py-2.5 text-cyan-300 hover:bg-slate-700"
                >
                  Toggle Fullscreen
                </button>
              </div>
            </>
          )}

          {tab === 'controls' && (
            <>
              <label className="flex items-center gap-3 text-sm font-bold"><input type="checkbox" checked={settings.mouseFire} onChange={e => updateSettings({ mouseFire: e.target.checked })} /> Fire with left mouse button</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl bg-slate-800/60 p-3">
                  <div className="text-xs font-bold text-slate-300">INPUT DEVICE MODE</div>
                  <select
                    value={settings.controlScheme}
                    onChange={(e) => updateSettings({ controlScheme: e.target.value as typeof settings.controlScheme })}
                    className="mt-1.5 w-full rounded-lg bg-slate-950 px-3 py-2 text-xs font-bold text-white"
                  >
                    <option value="auto">Auto-Detect (Desktop / Touch / Gamepad)</option>
                    <option value="keyboard">Keyboard & Mouse Only</option>
                    <option value="touch">Always Show Touch Controls</option>
                    <option value="gamepad">Gamepad Priority</option>
                  </select>
                </div>

                <div className="rounded-xl bg-slate-800/60 p-3">
                  <div className="text-xs font-bold text-slate-300">TOUCH JOYSTICK STYLE</div>
                  <select
                    value={settings.touchLayout}
                    onChange={(e) => updateSettings({ touchLayout: e.target.value as typeof settings.touchLayout })}
                    className="mt-1.5 w-full rounded-lg bg-slate-950 px-3 py-2 text-xs font-bold text-white"
                  >
                    <option value="dual_stick">Virtual Stick (Steer + Gas) & Buttons</option>
                    <option value="buttons">Left Steer Stick + Right Gas/Brake Pedals</option>
                  </select>
                </div>
              </div>

              <label className="flex flex-col gap-1 rounded-xl bg-slate-800/60 p-3">
                <span className="text-xs font-bold text-slate-300">
                  Steering Sensitivity: {settings.steeringSensitivity.toFixed(2)}x
                </span>
                <input
                  type="range"
                  min="0.6"
                  max="1.5"
                  step="0.05"
                  value={settings.steeringSensitivity}
                  onChange={(e) => updateSettings({ steeringSensitivity: Number(e.target.value) })}
                />
              </label>

              <div className="space-y-1.5">
                <div className="text-xs font-bold text-slate-400">
                  KEYBOARD BINDINGS (Click any button and press a new key)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {BINDABLE_ACTIONS.map(({ action, label }) => (
                    <div
                      key={action}
                      className="flex items-center justify-between rounded-xl bg-slate-800/60 px-3 py-2 text-xs"
                    >
                      <span className="font-bold text-slate-200">{label}</span>
                      <button
                        type="button"
                        onClick={() => setRebinding(action)}
                        className={`rounded-lg px-2.5 py-1 font-mono font-black ${
                          rebinding === action
                            ? 'bg-amber-400 text-slate-950 animate-pulse'
                            : 'bg-slate-950 text-cyan-300'
                        }`}
                      >
                        {rebinding === action ? 'PRESS KEY...' : (settings.keyBindings[action] ?? []).join(' / ')}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === 'audio' && (
            <div className="space-y-3">
              <label className="flex items-center justify-between rounded-xl bg-slate-800/60 px-4 py-3 cursor-pointer">
                <span className="font-bold">Mute All Game Audio</span>
                <input
                  type="checkbox"
                  checked={settings.muted}
                  onChange={(e) => updateSettings({ muted: e.target.checked })}
                  className="h-4 w-4 accent-cyan-400"
                />
              </label>

              {(
                [
                  ['masterVolume', 'Master Volume'],
                  ['musicVolume', 'Music Volume'],
                  ['engineVolume', 'Kart Engine Sounds'],
                  ['weaponVolume', 'Weapon Sounds'],
                  ['sfxVolume', 'Sound Effects & Explosions'],
                  ['uiVolume', 'Menu & UI Sounds'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex flex-col gap-1 rounded-xl bg-slate-800/60 p-3">
                  <div className="flex justify-between text-xs font-bold text-slate-300">
                    <span>{label}</span>
                    <span>{Math.round(settings[key] * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={settings[key]}
                    onChange={(e) => updateSettings({ [key]: Number(e.target.value) })}
                  />
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
          <button
            type="button"
            onClick={restoreDefaults}
            className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-bold text-amber-300 hover:bg-slate-700"
          >
            RESTORE DEFAULTS
          </button>
          {screen === 'playing' && onLeaveMatch && (
            <button
              type="button"
              onClick={() => {
                setSettingsOpen(false);
                onLeaveMatch();
              }}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-black text-white hover:bg-rose-500"
            >
              LEAVE MATCH
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
