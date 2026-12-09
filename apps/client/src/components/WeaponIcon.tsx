import type { WeaponId } from '@tka/shared';

interface Props {
  weaponId: WeaponId;
  size?: number;
  className?: string;
}

export function WeaponIcon({ weaponId, size = 28, className = '' }: Props) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {weaponId === 'pulse_blaster' && (
        <>
          <path d="M5 23 L16 12" stroke="#22d3ee" strokeWidth="4.5" strokeLinecap="round" opacity="0.45" />
          <path d="M12 19 L26 6" stroke="#22d3ee" strokeWidth="5" strokeLinecap="round" />
          <path d="M13 18 L26 6" stroke="#ecfeff" strokeWidth="2" strokeLinecap="round" />
        </>
      )}
      {weaponId === 'turbo_rocket' && (
        <>
          <path d="M6 25 L11 20" stroke="#fde047" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M10 17 L15 22 L24 11 L25 7 L21 8 Z" fill="#f8fafc" stroke="#ef4444" strokeWidth="1.8" />
          <path d="M21 8 L25 7 L24 11 Z" fill="#ef4444" />
          <path d="M11 16 L8 15 L12 19 Z" fill="#ef4444" />
          <path d="M16 21 L17 24 L13 20 Z" fill="#ef4444" />
        </>
      )}
      {weaponId === 'seeker_orb' && (
        <>
          <circle cx="16" cy="16" r="11" stroke="#c084fc" strokeWidth="1.6" strokeDasharray="4 3" />
          <path d="M11 21 L19 13 L23 9" stroke="#e879f9" strokeWidth="4" strokeLinecap="round" />
          <circle cx="23" cy="9" r="3" fill="#f0abfc" />
          <path d="M12 16 L16 20" stroke="#a855f7" strokeWidth="2.5" strokeLinecap="round" />
        </>
      )}
      {weaponId === 'scatter_burst' && (
        <>
          <path d="M6 16 L13 16" stroke="#fde047" strokeWidth="2" strokeLinecap="round" opacity="0.6" />
          <circle cx="18" cy="10" r="2.6" fill="#facc15" />
          <circle cx="24" cy="12" r="2.6" fill="#fef08a" />
          <circle cx="19" cy="16" r="2.8" fill="#facc15" />
          <circle cx="25" cy="19" r="2.5" fill="#fef08a" />
          <circle cx="17" cy="22" r="2.6" fill="#facc15" />
        </>
      )}
      {weaponId === 'bubble_bomb' && (
        <>
          <circle cx="16" cy="17" r="10.5" fill="#ec4899" fillOpacity="0.28" stroke="#fbcfe8" strokeWidth="2" />
          <circle cx="16" cy="18" r="5" fill="#0f172a" stroke="#475569" strokeWidth="1.2" />
          <path d="M18 13 L20 10" stroke="#fb923c" strokeWidth="2" strokeLinecap="round" />
          <circle cx="21" cy="9" r="2" fill="#fde047" />
        </>
      )}
      {weaponId === 'pop_mine' && (
        <>
          <path d="M16 4 L16 28 M4 16 L28 16 M8 8 L24 24 M24 8 L8 24" stroke="#dc2626" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="16" cy="16" r="8" fill="#1e293b" stroke="#ef4444" strokeWidth="2" />
          <circle cx="16" cy="16" r="3.2" fill="#fca5a5" />
        </>
      )}
      {weaponId === 'frost_pulse' && (
        <>
          <path d="M16 4 L16 28 M6 10 L26 22 M26 10 L6 22" stroke="#38bdf8" strokeWidth="2.6" strokeLinecap="round" />
          <polygon points="16,9 21,16 16,23 11,16" fill="#e0f2fe" stroke="#38bdf8" strokeWidth="1.5" />
        </>
      )}
      {weaponId === 'shock_ring' && (
        <>
          <circle cx="16" cy="16" r="11" stroke="#f59e0b" strokeWidth="2.5" strokeDasharray="5 2" />
          <path d="M17 7 L12 16 L17 16 L14 25 L21 15 L16 15 Z" fill="#fef3c7" stroke="#f59e0b" strokeWidth="1" />
        </>
      )}
      {weaponId === 'spinning_shield' && (
        <>
          <circle cx="16" cy="16" r="9.5" stroke="#a3e635" strokeWidth="1.5" strokeDasharray="3 3" opacity="0.7" />
          <polygon points="16,4 19,9 13,9" fill="#a3e635" />
          <polygon points="26,22 21,23 23,18" fill="#a3e635" />
          <polygon points="6,22 9,18 11,23" fill="#a3e635" />
          <circle cx="16" cy="16" r="3" fill="#ecfccb" />
        </>
      )}
      {weaponId === 'meteor_orb' && (
        <>
          <path d="M6 25 C8 17, 14 11, 20 8" stroke="#fb923c" strokeWidth="5" strokeLinecap="round" opacity="0.6" />
          <polygon points="19,8 26,11 25,19 18,22 13,17 14,11" fill="#f43f5e" stroke="#fde047" strokeWidth="1.8" />
          <circle cx="19" cy="15" r="2.8" fill="#fde047" />
        </>
      )}
      {weaponId === 'protective_bubble' && (
        <>
          <circle cx="16" cy="16" r="11" fill="#34d399" fillOpacity="0.25" stroke="#34d399" strokeWidth="2.4" />
          <path d="M11 11 A7 7 0 0 1 20 9" stroke="#a7f3d0" strokeWidth="2" strokeLinecap="round" />
          <path d="M16 12 V20 M12 16 H20" stroke="#a7f3d0" strokeWidth="2.2" strokeLinecap="round" />
        </>
      )}
      {weaponId === 'turbo_rush' && (
        <>
          <path d="M6 22 L14 16 L6 10" stroke="#06b6d4" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M14 22 L22 16 L14 10" stroke="#67e8f9" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M21 20 L27 16 L21 12" stroke="#cffafe" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {weaponId === 'repair_kit' && (
        <>
          <rect x="6" y="7" width="20" height="18" rx="4" fill="#16a34a" fillOpacity="0.35" stroke="#4ade80" strokeWidth="2" />
          <path d="M16 11 V21 M11 16 H21" stroke="#dcfce7" strokeWidth="3.2" strokeLinecap="round" />
        </>
      )}
      {weaponId === 'ghost_drive' && (
        <>
          <path
            d="M9 24 V14 A7 7 0 0 1 23 14 V24 L20 21 L16 24 L12 21 Z"
            fill="#818cf8"
            fillOpacity="0.45"
            stroke="#e0e7ff"
            strokeWidth="2"
          />
          <circle cx="13.5" cy="14" r="1.4" fill="#e0e7ff" />
          <circle cx="18.5" cy="14" r="1.4" fill="#e0e7ff" />
        </>
      )}
    </svg>
  );
}
