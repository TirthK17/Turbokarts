import { useState } from 'react';
import { DEFAULT_KEY_BINDINGS, type ControlAction, type GraphicsPreset } from '@tka/shared';
import { useGameStore } from '../stores/gameStore.js';
import {
  buildPresetPatch,
  detectAutoGraphicsTier,
  pickAutoPresetFromSignals,
  getRenderTier,
  PRESET_DESCRIPTIONS,
  tryRebindKey,
} from '../utils/settingsHelpers.js';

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
  const fps = useGameStore((s) => s.hud.fps);

  const sessionMode = useGameStore(s => s.sessionMode);
  const [tab, setTab] = useState<'graphics' | 'controls' | 'audio'>('graphics');
  const [rebinding, setRebinding] = useState<{ action: ControlAction; slotIndex: number } | null>(null);
  const [rebindError, setRebindError] = useState<string | null>(null);

  if (!settingsOpen) return null;

  const applyPreset = (preset: GraphicsPreset) => {
    if (preset === 'auto') {
      const coarse = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)').matches
        : false;
      const nav = typeof navigator !== 'undefined'
        ? (navigator as { deviceMemory?: number; hardwareConcurrency?: number })
        : {};
      const initialTier = pickAutoPresetFromSignals({
        coarsePointer: coarse,
        deviceMemoryGb: nav.deviceMemory,
        hardwareConcurrency: nav.hardwareConcurrency,
      });
      updateSettings(buildPresetPatch('auto', initialTier));
      void detectAutoGraphicsTier().then((sampledTier) => {
        if (useGameStore.getState().settings.graphicsPreset === 'auto') {
          updateSettings(buildPresetPatch('auto', sampledTier));
        }
      });
      return;
    }
    updateSettings(buildPresetPatch(preset));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-md"
      onKeyDown={(e) => {
        if (rebinding) {
          e.preventDefault();
          e.stopPropagation();
          const res = tryRebindKey(settings.keyBindings, rebinding.action, e.code, rebinding.slotIndex);
          if (!res.ok || !res.keyBindings) {
            setRebindError(res.error ?? 'Unable to bind this key.');
            setRebinding(null);
            return;
          }
          setRebindError(null);
          updateSettings({ keyBindings: res.keyBindings });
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
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-300">GRAPHICS QUALITY PRESET</label>
                  <span data-testid="graphics-status" className="text-[11px] font-bold text-cyan-300 uppercase tabular-nums">
                    {settings.graphicsPreset === 'custom' ? 'CUSTOM' : `${settings.graphicsPreset === 'auto' ? 'AUTO: ' : ''}${getRenderTier(settings)}`} · {fps} FPS
                  </span>
                </div>
                <div className="mt-1.5 grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {(['low', 'medium', 'high', 'ultra', 'auto', 'custom'] as GraphicsPreset[]).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => applyPreset(p)}
                      aria-pressed={settings.graphicsPreset === p}
                      title={PRESET_DESCRIPTIONS[p]}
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
                <p className="mt-2 text-xs text-slate-400">{PRESET_DESCRIPTIONS[settings.graphicsPreset]}</p>
                <button type="button" onClick={() => applyPreset('auto')}
                  className="mt-2 rounded-lg border border-cyan-400/40 px-3 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-400/10">
                  RESET TO RECOMMENDED
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="flex flex-col gap-1 rounded-xl bg-slate-800/60 p-3">
                  <span className="text-xs font-bold text-slate-300">
                    Render Scale: {Math.round(settings.renderScale * 100)}%
                  </span>
                  <input
                    id="settings-render-scale"
                    name="renderScale"
                    type="range"
                    min="0.5"
                    max="1.5"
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
                    id="settings-fov"
                    name="fov"
                    type="range"
                    min="50"
                    max="90"
                    step="1"
                    value={settings.fov}
                    onChange={(e) => updateSettings({ fov: Number(e.target.value) })}
                  />
                </label>
                <label className="flex flex-col gap-1 rounded-xl bg-slate-800/60 p-3">
                  <span className="text-xs font-bold text-slate-300">FPS Limit</span>
                  <select id="settings-fps-limit" name="fpsLimit" aria-label="FPS Limit" value={settings.fpsLimit}
                    onChange={(e) => updateSettings({ fpsLimit: Number(e.target.value) as 0 | 30 | 60 | 120 })}
                    className="rounded-lg bg-slate-950 px-2 py-2 text-xs font-bold text-white">
                    <option value={0}>Display refresh rate</option>
                    <option value={30}>30 FPS · Battery saver</option>
                    <option value={60}>60 FPS</option>
                    <option value={120}>120 FPS</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs font-bold">
                <label className="flex flex-col gap-1 rounded-xl bg-slate-800/60 p-2.5">
                  <span className="text-slate-300">Particles</span>
                  <select
                    id="settings-particles"
                    name="particles"
                    aria-label="Particles Quality"
                    value={settings.particles}
                    onChange={(e) =>
                      updateSettings({
                        graphicsPreset: 'custom',
                        particles: e.target.value as 'low' | 'medium' | 'high',
                      })
                    }
                    className="rounded-lg bg-slate-950 px-2.5 py-1.5 text-white"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 rounded-xl bg-slate-800/60 p-2.5">
                  <span className="text-slate-300">Water Quality</span>
                  <select
                    id="settings-water-quality"
                    name="waterQuality"
                    aria-label="Water Quality"
                    value={settings.waterQuality}
                    onChange={(e) =>
                      updateSettings({
                        graphicsPreset: 'custom',
                        waterQuality: e.target.value as 'low' | 'high',
                      })
                    }
                    className="rounded-lg bg-slate-950 px-2.5 py-1.5 text-white"
                  >
                    <option value="low">Low</option>
                    <option value="high">High</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 rounded-xl bg-slate-800/60 p-2.5">
                  <span className="text-slate-300">Environment Detail</span>
                  <select
                    id="settings-environment-detail"
                    name="environmentDetail"
                    aria-label="Environment Detail"
                    value={settings.environmentDetail}
                    onChange={(e) =>
                      updateSettings({
                        graphicsPreset: 'custom',
                        environmentDetail: e.target.value as 'low' | 'medium' | 'high',
                      })
                    }
                    className="rounded-lg bg-slate-950 px-2.5 py-1.5 text-white"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs font-bold">
                {(
                  [
                    ['shadows', 'Shadows', 'Dynamic shadow casting on karts & tall props.'],
                    ['bloom', 'Glow', 'Real bloom on High; lightweight pickup glow on Low/Medium.'],
                    ['antialiasing', 'Anti-Aliasing (on reload)', 'Smooths stair-stepped edges on supported displays.'],
                    ['adaptiveResolution', 'Adaptive Resolution', 'Adjusts scale dynamically to protect target frame rate.'],
                  ] as const
                ).map(([key, label, hint]) => (
                  <label
                    key={key}
                    title={hint}
                    className="flex flex-col justify-between gap-1 rounded-xl bg-slate-800/60 px-3 py-2.5 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span>{label}</span>
                      <input
                        id={`settings-${key}`}
                        name={key}
                        type="checkbox"
                        aria-label={label}
                        checked={Boolean(settings[key])}
                        onChange={(e) =>
                          updateSettings({ graphicsPreset: 'custom', [key]: e.target.checked })
                        }
                        className="h-4 w-4 accent-cyan-400"
                      />
                    </div>
                    <span className="text-[10px] font-normal leading-tight text-slate-400">{hint}</span>
                  </label>
                ))}
                {(
                  [
                    ['cameraShake', 'Camera Shake'],
                    ['reducedMotion', 'Reduced Motion'],
                    ['showFps', 'Show FPS'],
                    ['showRenderStats', 'Show Render Stats'],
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
                      id={`settings-${key}`}
                      name={key}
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
              <label className="flex items-center gap-3 text-sm font-bold"><input id="settings-mouse-fire" name="mouseFire" type="checkbox" checked={settings.mouseFire} onChange={e => updateSettings({ mouseFire: e.target.checked })} /> Fire with left mouse button</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block rounded-xl bg-slate-800/60 p-3">
                  <span className="block text-xs font-bold text-slate-300">INPUT DEVICE MODE</span>
                  <select
                    id="settings-control-scheme"
                    name="controlScheme"
                    value={settings.controlScheme}
                    onChange={(e) => updateSettings({ controlScheme: e.target.value as typeof settings.controlScheme })}
                    className="mt-1.5 w-full rounded-lg bg-slate-950 px-3 py-2 text-xs font-bold text-white"
                  >
                    <option value="auto">Auto-Detect (Desktop / Touch / Gamepad)</option>
                    <option value="keyboard">Keyboard & Mouse Only</option>
                    <option value="touch">Always Show Touch Controls</option>
                    <option value="gamepad">Gamepad Priority</option>
                  </select>
                </label>

                <label className="block rounded-xl bg-slate-800/60 p-3">
                  <span className="block text-xs font-bold text-slate-300">TOUCH JOYSTICK STYLE</span>
                  <select
                    id="settings-touch-layout"
                    name="touchLayout"
                    value={settings.touchLayout}
                    onChange={(e) => updateSettings({ touchLayout: e.target.value as typeof settings.touchLayout })}
                    className="mt-1.5 w-full rounded-lg bg-slate-950 px-3 py-2 text-xs font-bold text-white"
                  >
                    <option value="dual_stick">Virtual Stick (Steer + Gas) & Buttons</option>
                    <option value="buttons">Left Steer Stick + Right Gas/Brake Pedals</option>
                  </select>
                </label>
              </div>

              <label className="flex flex-col gap-1 rounded-xl bg-slate-800/60 p-3">
                <span className="text-xs font-bold text-slate-300">
                  Steering Sensitivity: {settings.steeringSensitivity.toFixed(2)}x
                </span>
                <input
                  id="settings-steering-sensitivity"
                  name="steeringSensitivity"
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
                  KEYBOARD BINDINGS (Click a specific key chip to rebind it while keeping alternate keys)
                </div>
                {rebindError && (
                  <div
                    role="alert"
                    data-testid="rebind-error"
                    className="rounded-xl border border-rose-400/50 bg-rose-950/75 px-3 py-2 text-xs font-bold text-rose-200"
                  >
                    {rebindError}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {BINDABLE_ACTIONS.map(({ action, label }) => {
                    const keys = settings.keyBindings[action] ?? DEFAULT_KEY_BINDINGS[action] ?? [];
                    return (
                      <div
                        key={action}
                        className="flex items-center justify-between gap-2 rounded-xl bg-slate-800/60 px-3 py-2 text-xs"
                      >
                        <span className="font-bold text-slate-200">{label}</span>
                        <div className="flex flex-wrap items-center justify-end gap-1">
                          {keys.map((code, slotIndex) => {
                            const active =
                              rebinding?.action === action && rebinding.slotIndex === slotIndex;
                            return (
                              <button
                                key={`${action}_${slotIndex}`}
                                type="button"
                                aria-label={`Rebind ${label} key ${slotIndex + 1}`}
                                onClick={() => {
                                  setRebindError(null);
                                  setRebinding({ action, slotIndex });
                                }}
                                className={`rounded-lg px-2 py-1 font-mono font-black ${
                                  active
                                    ? 'bg-amber-400 text-slate-950 animate-pulse'
                                    : 'bg-slate-950 text-cyan-300 hover:bg-slate-800'
                                }`}
                              >
                                {active ? 'PRESS KEY...' : code}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {tab === 'audio' && (
            <div className="space-y-3">
              <label className="flex items-center justify-between rounded-xl bg-slate-800/60 px-4 py-3 cursor-pointer">
                <span className="font-bold">Mute All Game Audio</span>
                <input
                  id="settings-muted"
                  name="muted"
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
                    id={`settings-${key}`}
                    name={key}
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
