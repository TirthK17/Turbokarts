import { useRef } from 'react';
import {
  BODY_COLOR_PALETTE,
  DRIVER_CATALOG,
  KART_CHASSIS_CATALOG,
  type AccessoryId,
  type DecalId,
  type ExhaustStyleId,
  type HelmetStyleId,
  type VictoryPoseId,
  type WheelStyleId,
} from '@tka/shared';
import type { ArenaRenderer } from '../rendering/ArenaRenderer.js';
import { useGameStore } from '../stores/gameStore.js';

interface Props {
  rendererRef: React.RefObject<ArenaRenderer | null>;
}

export function GarageScreen({ rendererRef }: Props) {
  const loadout = useGameStore((s) => s.profile.loadout);
  const updateLoadout = useGameStore((s) => s.updateLoadout);
  const setScreen = useGameStore((s) => s.setScreen);
  const dragging = useRef(false);
  const lastX = useRef(0);

  return (
    <div
      className="pointer-events-auto relative z-10 flex h-full w-full flex-col justify-between p-4 sm:p-6"
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('.garage-panel')) return;
        dragging.current = true;
        lastX.current = e.clientX;
      }}
      onPointerMove={(e) => {
        if (!dragging.current) return;
        const dx = e.clientX - lastX.current;
        lastX.current = e.clientX;
        rendererRef.current?.rotateShowcase(dx * 0.01);
      }}
      onPointerUp={() => {
        dragging.current = false;
      }}
    >
      <div className="garage-panel flex items-start justify-between gap-4">
        <div className="rounded-2xl border border-cyan-400/25 bg-slate-950/80 px-4 py-3 backdrop-blur-md shadow-lg">
          <div className="text-[11px] font-black tracking-widest text-cyan-400">COSMETIC GARAGE</div>
          <h2 className="text-2xl sm:text-3xl font-black italic text-white">CUSTOMIZE YOUR KART</h2>
          <p className="text-xs text-slate-300">Drag the 3D showcase to inspect. Balanced cosmetic builds.</p>
        </div>
        <button
          type="button"
          onClick={() => setScreen('menu')}
          className="shrink-0 rounded-xl bg-cyan-400 px-5 py-2.5 text-xs font-black text-slate-950 shadow-lg"
        >
          BACK TO MENU
        </button>
      </div>

      <div className="garage-panel mt-auto max-h-[55dvh] sm:max-h-[75dvh] w-full sm:w-[440px] overflow-y-auto tka-scroll rounded-3xl border border-cyan-400/35 bg-slate-950/85 p-4 backdrop-blur-md space-y-4 text-xs font-bold">
        <div>
          <div className="text-slate-400 mb-1.5">CHASSIS (8 MODELS)</div>
          <div className="grid grid-cols-2 gap-1.5">
            {KART_CHASSIS_CATALOG.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => updateLoadout({ chassis: c.id })}
                className={`rounded-xl px-3 py-2 text-left transition ${
                  loadout.chassis === c.id
                    ? 'bg-cyan-400 text-slate-950'
                    : 'bg-slate-900 text-slate-200 hover:bg-slate-800'
                }`}
              >
                <div className="font-black">{c.name}</div>
                <div className="text-[10px] opacity-80">{c.tagline}</div>
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="text-slate-400 mb-1.5">DRIVER CHARACTER (6 ORIGINAL)</div>
          <div className="grid grid-cols-3 gap-1.5">
            {DRIVER_CATALOG.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => updateLoadout({ driver: d.id })}
                className={`rounded-xl px-2.5 py-2 text-center ${
                  loadout.driver === d.id ? 'bg-orange-400 text-slate-950' : 'bg-slate-900 text-slate-200'
                }`}
              >
                {d.name}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="text-slate-400 mb-1.5">BODY PAINT & ACCENT TRIM</div>
          <div className="flex flex-wrap gap-2">
            {BODY_COLOR_PALETTE.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Color ${hex}`}
                onClick={() => updateLoadout({ bodyColor: hex })}
                className={`h-7 w-7 rounded-full border-2 ${
                  loadout.bodyColor === hex ? 'border-white scale-110' : 'border-transparent'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {BODY_COLOR_PALETTE.slice(0, 6).map((hex) => (
              <button
                key={`acc_${hex}`}
                type="button"
                onClick={() => updateLoadout({ accentColor: hex })}
                className={`h-5 w-5 rounded border ${
                  loadout.accentColor === hex ? 'border-white scale-110' : 'border-white/20'
                }`}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <label>
            <span className="text-slate-400">WHEELS</span>
            <select
              id="garage-wheels"
              name="garageWheels"
              value={loadout.wheels}
              onChange={(e) => updateLoadout({ wheels: e.target.value as WheelStyleId })}
              className="mt-1 w-full rounded-xl bg-slate-900 px-2.5 py-2 text-white"
            >
              <option value="sport">Sport Alloy</option>
              <option value="offroad">Offroad Grip</option>
              <option value="neon_disc">Neon Cyber Disc</option>
              <option value="gold_alloy">Gold Trophy Rim</option>
            </select>
          </label>

          <label>
            <span className="text-slate-400">HELMET</span>
            <select
              id="garage-helmet"
              name="garageHelmet"
              value={loadout.helmet}
              onChange={(e) => updateLoadout({ helmet: e.target.value as HelmetStyleId })}
              className="mt-1 w-full rounded-xl bg-slate-900 px-2.5 py-2 text-white"
            >
              <option value="visor">Aero Visor</option>
              <option value="horns">Turbo Horns</option>
              <option value="crown">Champion Crown</option>
              <option value="bunny_ears">Speed Ears</option>
            </select>
          </label>

          <label>
            <span className="text-slate-400">DECAL</span>
            <select
              id="garage-decal"
              name="garageDecal"
              value={loadout.decal}
              onChange={(e) => updateLoadout({ decal: e.target.value as DecalId })}
              className="mt-1 w-full rounded-xl bg-slate-900 px-2.5 py-2 text-white"
            >
              <option value="stripes">Twin Stripes</option>
              <option value="flames">Nitro Trim</option>
              <option value="bolts">Volt Pattern</option>
              <option value="checker">Checkered</option>
            </select>
          </label>

          <label>
            <span className="text-slate-400">EXHAUST FX</span>
            <select
              id="garage-exhaust"
              name="garageExhaust"
              value={loadout.exhaust}
              onChange={(e) => updateLoadout({ exhaust: e.target.value as ExhaustStyleId })}
              className="mt-1 w-full rounded-xl bg-slate-900 px-2.5 py-2 text-white"
            >
              <option value="cyan_plasma">Cyan Plasma</option>
              <option value="solar_fire">Solar Fire</option>
              <option value="emerald_spark">Emerald Spark</option>
              <option value="violet_nebula">Violet Nebula</option>
            </select>
          </label>

          <label>
            <span className="text-slate-400">ACCESSORY</span>
            <select
              id="garage-accessory"
              name="garageAccessory"
              value={loadout.accessory}
              onChange={(e) => updateLoadout({ accessory: e.target.value as AccessoryId })}
              className="mt-1 w-full rounded-xl bg-slate-900 px-2.5 py-2 text-white"
            >
              <option value="turbo_wing">Turbo Rear Wing</option>
              <option value="antenna_star">Star Spoiler</option>
              <option value="halo_ring">Aero Fin</option>
              <option value="none">Clean Deck</option>
            </select>
          </label>

          <label>
            <span className="text-slate-400">VICTORY POSE</span>
            <select
              id="garage-victory-pose"
              name="garageVictoryPose"
              value={loadout.victoryPose}
              onChange={(e) => updateLoadout({ victoryPose: e.target.value as VictoryPoseId })}
              className="mt-1 w-full rounded-xl bg-slate-900 px-2.5 py-2 text-white"
            >
              <option value="fist_pump">Champion Wave</option>
              <option value="spin_jump">360 Spin</option>
              <option value="confetti_wave">Victory Salute</option>
            </select>
          </label>
        </div>
      </div>
    </div>
  );
}
