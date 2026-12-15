import { useId } from 'react';

interface LogoMarkProps {
  size?: number;
  className?: string;
}

/**
 * RayFlow mark: a gradient tile with three light rays flowing into a point.
 * The gradient id is unique per instance so multiple marks can coexist.
 */
export function LogoMark({ size = 36, className = '' }: LogoMarkProps) {
  const rawId = useId();
  const gradientId = `rayflow-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="img"
      aria-label="RayFlow"
      className={className}
    >
      <defs>
        <linearGradient
          id={gradientId}
          x1="4"
          y1="4"
          x2="44"
          y2="44"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#6D5EFC" />
          <stop offset="1" stopColor="#22D3EE" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="13" fill={`url(#${gradientId})`} />
      <path
        d="M12 16.5c9 0 12.5-3.5 21-3.5"
        fill="none"
        stroke="#fff"
        strokeOpacity="0.72"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M12 24h21"
        fill="none"
        stroke="#fff"
        strokeWidth="3.4"
        strokeLinecap="round"
      />
      <path
        d="M12 31.5c9 0 12.5 3.5 21 3.5"
        fill="none"
        stroke="#fff"
        strokeOpacity="0.72"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <circle cx="36.5" cy="24" r="3.1" fill="#fff" />
    </svg>
  );
}

interface LogoProps {
  size?: number;
  subtitle?: string;
  compact?: boolean;
  className?: string;
}

export function Logo({ size = 40, subtitle, compact = false, className = '' }: LogoProps) {
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <LogoMark size={size} className="shrink-0 drop-shadow-[0_4px_14px_rgba(109,94,252,0.35)]" />
      {!compact && (
        <div className="min-w-0 leading-none">
          <p className="text-sm font-semibold tracking-tight text-white">
            Ray
            <span className="bg-gradient-to-r from-accent-400 to-cyan-300 bg-clip-text text-transparent">
              Flow
            </span>
          </p>
          {subtitle && <p className="mt-1 truncate text-[10px] text-zinc-500">{subtitle}</p>}
        </div>
      )}
    </div>
  );
}
