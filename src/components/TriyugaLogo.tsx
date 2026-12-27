interface TriyugaLogoProps {
  className?: string;
  strokeWidth?: number;
  animated?: boolean;
}

export function TriyugaLogo({
  className = 'w-5 h-5',
  strokeWidth = 2.6,
  animated = false,
}: TriyugaLogoProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <g stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round">
        <path
          d="M 54.25 35.56 A 24 9.5 0 1 1 52.35 26.97"
          pathLength={100}
          transform="rotate(-25 32 32)"
          className={animated ? 'triyuga-arc triyuga-arc-1' : undefined}
        />
        <path
          d="M 54.25 35.56 A 24 9.5 0 1 1 52.35 26.97"
          pathLength={100}
          transform="rotate(35 32 32)"
          className={animated ? 'triyuga-arc triyuga-arc-2' : undefined}
        />
        <path
          d="M 54.25 35.56 A 24 9.5 0 1 1 52.35 26.97"
          pathLength={100}
          transform="rotate(95 32 32)"
          className={animated ? 'triyuga-arc triyuga-arc-3' : undefined}
        />
      </g>
      <circle
        cx="32"
        cy="32"
        r="3.4"
        fill="currentColor"
        className={animated ? 'triyuga-center-dot' : undefined}
      />
    </svg>
  );
}
