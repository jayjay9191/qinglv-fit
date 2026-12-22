import type { CoachSeverity } from '../utils/coach';

interface CoachAvatarProps {
  mood: CoachSeverity;
  size?: number;
  speaking?: boolean;
  className?: string;
}

export function CoachAvatar({
  mood,
  size = 62,
  speaking = true,
  className = '',
}: CoachAvatarProps) {
  const palette =
    mood === 'alert'
      ? { ring: '#EF4444', glow: 'rgba(239, 68, 68, 0.25)', border: 'rgba(239, 68, 68, 0.65)' }
      : mood === 'warn'
        ? { ring: '#F59E0B', glow: 'rgba(245, 158, 11, 0.25)', border: 'rgba(245, 158, 11, 0.65)' }
        : { ring: '#10B981', glow: 'rgba(16, 185, 129, 0.25)', border: 'rgba(16, 185, 129, 0.65)' };

  return (
    <div
      className={`relative shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
    >
      {speaking && (
        <span
          aria-hidden
          className="animate-voice-pulse pointer-events-none absolute inset-0 rounded-full border"
          style={{ borderColor: palette.ring }}
        />
      )}

      <span
        aria-hidden
        className="animate-aura pointer-events-none absolute -inset-1 rounded-full blur-md"
        style={{ background: palette.glow }}
      />

      <svg
        viewBox="0 0 80 80"
        width={size + 8}
        height={size + 8}
        aria-hidden
        className="animate-bezel pointer-events-none absolute -top-1 -left-1 z-10"
      >
        <circle
          cx="40"
          cy="40"
          r="37"
          fill="none"
          stroke={palette.ring}
          strokeOpacity="0.5"
          strokeWidth="1.5"
          strokeDasharray="8 5"
          strokeLinecap="round"
        />
      </svg>

      <div
        className="relative z-10 h-full w-full overflow-hidden rounded-full shadow-[0_6px_16px_rgba(17,19,24,0.16)]"
        style={{
          border: `2px solid ${palette.border}`,
          animation: 'coachFloat 4.2s ease-in-out infinite',
        }}
      >
        <img
          src="./coach-avatar.webp?v=2"
          alt="轻律 AI 私教"
          draggable={false}
          className="animate-coach-breathe h-full w-full object-cover object-top"
        />
        <span
          aria-hidden
          className="animate-glint pointer-events-none absolute inset-y-0 w-7 bg-gradient-to-r from-transparent via-white/50 to-transparent"
        />
      </div>

      <span
        aria-hidden
        className="animate-led-pulse absolute right-0 bottom-0 z-20 h-3.5 w-3.5 rounded-full border-2 border-white"
        style={{
          backgroundColor: palette.ring,
          boxShadow: `0 0 6px ${palette.ring}`,
        }}
      />
    </div>
  );
}
