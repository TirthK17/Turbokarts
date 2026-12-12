import { useEffect, useRef } from 'react';
import { MAPS } from '@tka/shared';
import { useGameStore } from '../stores/gameStore.js';

export function MinimapCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const showMinimap = useGameStore((s) => s.settings.showMinimap);

  useEffect(() => {
    if (!showMinimap) return;
    let raf = 0;
    let lastTick = -1;
    let staticCanvas: HTMLCanvasElement | null = null;
    let cachedMapId = '';
    let cachedW = 0;
    let cachedH = 0;

    const ensureStaticLayer = (mapId: keyof typeof MAPS, w: number, h: number) => {
      if (staticCanvas && cachedMapId === mapId && cachedW === w && cachedH === h) {
        return staticCanvas;
      }
      if (!staticCanvas) staticCanvas = document.createElement('canvas');
      staticCanvas.width = w;
      staticCanvas.height = h;
      cachedMapId = mapId;
      cachedW = w;
      cachedH = h;
      const sctx = staticCanvas.getContext('2d');
      if (!sctx) return staticCanvas;
      const map = MAPS[mapId];
      const pad = 6;
      const scale = Math.min((w - pad * 2) / (map.halfX * 2), (h - pad * 2) / (map.halfZ * 2));
      const toX = (x: number) => w / 2 + x * scale;
      const toZ = (z: number) => h / 2 + z * scale;

      sctx.clearRect(0, 0, w, h);
      sctx.fillStyle = 'rgba(8, 15, 32, 0.92)';
      sctx.fillRect(0, 0, w, h);

      // Arena boundary
      sctx.strokeStyle = '#38bdf8';
      sctx.lineWidth = 1.5;
      sctx.strokeRect(
        toX(-map.halfX),
        toZ(-map.halfZ),
        map.halfX * 2 * scale,
        map.halfZ * 2 * scale
      );

      // Elevated surfaces & ramps
      for (const s of map.surfaces) {
        sctx.fillStyle = s.kind === 'ramp' ? 'rgba(251, 146, 60, 0.45)' : 'rgba(56, 189, 248, 0.32)';
        sctx.fillRect(toX(s.x - s.hx), toZ(s.z - s.hz), s.hx * 2 * scale, s.hz * 2 * scale);
      }

      // Obstacles
      sctx.fillStyle = '#475569';
      for (const o of map.obstacles) {
        sctx.fillRect(toX(o.x - o.hx), toZ(o.z - o.hz), o.hx * 2 * scale, o.hz * 2 * scale);
      }
      return staticCanvas;
    };

    const draw = () => {
      const canvas = canvasRef.current;
      const snap = useGameStore.getState().latestSnapshot;
      const localId = useGameStore.getState().hud.localId;
      if (canvas && snap && snap.tick !== lastTick) {
        lastTick = snap.tick;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const map = MAPS[snap.mapId];
          const w = canvas.width;
          const h = canvas.height;
          const pad = 6;
          const scale = Math.min((w - pad * 2) / (map.halfX * 2), (h - pad * 2) / (map.halfZ * 2));
          const toX = (x: number) => w / 2 + x * scale;
          const toZ = (z: number) => h / 2 + z * scale;

          const bg = ensureStaticLayer(snap.mapId, w, h);
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(bg, 0, 0);

          // Active mystery boxes
          ctx.fillStyle = '#facc15';
          for (const b of snap.boxes) {
            if (!b.active) continue;
            ctx.fillRect(toX(b.x) - 1.5, toZ(b.z) - 1.5, 3, 3);
          }

          // Opponents
          for (const k of snap.karts) {
            if (!k.alive || k.id === localId) continue;
            ctx.fillStyle = k.isBot ? '#fb7185' : '#f43f5e';
            ctx.beginPath();
            ctx.arc(toX(k.x), toZ(k.z), 3, 0, Math.PI * 2);
            ctx.fill();
          }

          // Local player directional arrow
          const local = snap.karts.find((k) => k.id === localId);
          if (local && local.alive) {
            ctx.save();
            ctx.translate(toX(local.x), toZ(local.z));
            ctx.rotate(-local.yaw);
            ctx.fillStyle = '#22d3ee';
            ctx.beginPath();
            ctx.moveTo(0, 6);
            ctx.lineTo(-4.5, -4);
            ctx.lineTo(4.5, -4);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          }
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      staticCanvas = null;
    };
  }, [showMinimap]);

  if (!showMinimap) return null;

  return (
    <div className="rounded-xl border border-cyan-400/25 bg-slate-950/90 p-1.5 shadow-lg">
      <canvas
        ref={canvasRef}
        width={148}
        height={148}
        className="h-24 w-24 sm:h-32 sm:w-32 rounded-lg block"
      />
    </div>
  );
}
