import { useEffect, useRef, useState } from 'react';
import { isTouchCapableDevice, type InputManager } from '../engine/InputManager.js';
import { useGameStore } from '../stores/gameStore.js';
import { WeaponIcon } from './WeaponIcon.js';

interface Props {
  inputManager: InputManager;
}

export function TouchControls({ inputManager }: Props) {
  const controlScheme = useGameStore((s) => s.settings.controlScheme);
  const touchLayout = useGameStore((s) => s.settings.touchLayout);
  const localWeaponId = useGameStore((s) => s.hud.localKart?.weaponId ?? null);
  const hasWeapon = Boolean(localWeaponId);

  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [knobPos, setKnobPos] = useState({ x: 0, y: 0 });
  const stickPointerId = useRef<number | null>(null);
  const stickCenter = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const stickRadius = 46;

  useEffect(() => {
    setIsTouchDevice(isTouchCapableDevice());
  }, []);

  const visible = controlScheme === 'touch' || (controlScheme === 'auto' && isTouchDevice);
  if (!visible) return null;

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (stickPointerId.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    stickPointerId.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    stickCenter.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    updateStick(e.clientX, e.clientY);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateStick(e.clientX, e.clientY);
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== e.pointerId) return;
    stickPointerId.current = null;
    setKnobPos({ x: 0, y: 0 });
    inputManager.setTouchState({ steer: 0, throttle: 0 });
  };

  const updateStick = (cx: number, cy: number) => {
    const dx = cx - stickCenter.current.x;
    const dy = cy - stickCenter.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(stickRadius, dist);
    const angle = Math.atan2(dy, dx);
    const nx = Math.cos(angle) * clamped;
    const ny = Math.sin(angle) * clamped;
    setKnobPos({ x: nx, y: ny });

    const steerNorm = -(nx / stickRadius);
    if (touchLayout === 'dual_stick') {
      const throttleNorm = Math.abs(ny) > 10 ? -(ny / stickRadius) : 0;
      inputManager.setTouchState({ steer: steerNorm, throttle: throttleNorm });
    } else {
      inputManager.setTouchState({ steer: steerNorm });
    }
  };

  return (
    <div className="tka-touch-safe pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between pb-[max(1rem,var(--safe-bottom))]">
      {/* Left Virtual Steering Pad */}
      <div className="pointer-events-auto flex flex-col items-center gap-2">
        <div
          onPointerDown={handleStickDown}
          onPointerMove={handleStickMove}
          onPointerUp={handleStickUp}
          onPointerCancel={handleStickUp}
          className="game-canvas-touch relative flex h-28 w-28 items-center justify-center rounded-full border-2 border-cyan-400/50 bg-slate-950/55 backdrop-blur-md shadow-xl sm:h-32 sm:w-32"
        >
          <div className="h-14 w-14 rounded-full border border-white/15" />
          <div
            className="absolute h-12 w-12 rounded-full bg-gradient-to-br from-cyan-400 to-blue-600 shadow-lg shadow-cyan-500/40"
            style={{ transform: `translate(${knobPos.x}px, ${knobPos.y}px)` }}
          />
        </div>
        <span className="text-[10px] font-bold tracking-widest text-cyan-200/80 uppercase">
          {touchLayout === 'dual_stick' ? 'STEER & GAS' : 'STEER'}
        </span>
      </div>

      {/* Right Action Buttons */}
      <div className="pointer-events-auto flex items-end gap-2.5 sm:gap-3">
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              inputManager.queueRecover();
            }}
            className="game-canvas-touch rounded-xl border border-slate-400/35 bg-slate-900/75 px-3 py-2 text-[11px] font-extrabold text-slate-200 active:scale-95"
          >
            RECOVER
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              inputManager.setTouchState({ drift: true });
            }}
            onPointerUp={() => inputManager.setTouchState({ drift: false })}
            onPointerCancel={() => inputManager.setTouchState({ drift: false })}
            className="game-canvas-touch flex h-14 w-16 items-center justify-center rounded-2xl border-2 border-amber-400/60 bg-amber-500/25 text-xs font-black text-amber-200 backdrop-blur-md active:scale-95"
          >
            DRIFT
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              inputManager.setPedal('brake', true);
            }}
            onPointerUp={() => inputManager.setPedal('brake', false)}
            onPointerCancel={() => inputManager.setPedal('brake', false)}
            className="game-canvas-touch flex h-12 w-16 items-center justify-center rounded-2xl border border-rose-400/50 bg-rose-500/20 text-xs font-black text-rose-200 backdrop-blur-md active:scale-95"
          >
            BRAKE
          </button>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            aria-label="FIRE"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              inputManager.setTouchState({ fire: true });
            }}
            onPointerUp={() => inputManager.setTouchState({ fire: false })}
            onPointerCancel={() => inputManager.setTouchState({ fire: false })}
            className={`game-canvas-touch flex h-16 w-20 flex-col items-center justify-center gap-0.5 rounded-2xl border-2 text-[10px] font-black tracking-wider backdrop-blur-md transition active:scale-95 ${
              hasWeapon
                ? 'border-yellow-300 bg-orange-500/70 text-white shadow-lg shadow-orange-500/40'
                : 'border-slate-500/40 bg-slate-900/60 text-slate-400'
            }`}
          >
            {localWeaponId ? (
              <>
                <WeaponIcon weaponId={localWeaponId} size={24} />
                <span className="leading-none">FIRE</span>
              </>
            ) : (
              <span>FIRE</span>
            )}
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              inputManager.setPedal('gas', true);
            }}
            onPointerUp={() => inputManager.setPedal('gas', false)}
            onPointerCancel={() => inputManager.setPedal('gas', false)}
            className="game-canvas-touch flex h-20 w-20 items-center justify-center rounded-2xl border-2 border-cyan-300 bg-cyan-500/45 text-sm font-black tracking-wider text-white shadow-lg shadow-cyan-500/30 backdrop-blur-md active:scale-95"
          >
            GAS
          </button>
        </div>
      </div>
    </div>
  );
}
