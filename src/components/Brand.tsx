import type { SVGProps } from "react";

export function BrandMark({ size = 36, ...props }: { size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <defs>
        <linearGradient id="cf-mark-gradient" x1="8" y1="32" x2="32" y2="10" gradientUnits="userSpaceOnUse">
          <stop stopColor="#7CE8DD" />
          <stop offset="0.45" stopColor="#FFB45C" />
          <stop offset="1" stopColor="#FF6B55" />
        </linearGradient>
      </defs>
      <rect x="0.75" y="0.75" width="38.5" height="38.5" rx="12" fill="#10121C" stroke="rgba(255,255,255,0.14)" strokeWidth="1.5" />
      <circle cx="27" cy="13.5" r="5.2" fill="url(#cf-mark-gradient)" />
      <path d="M7.5 29.5C15 28.5 21.4 24.2 24.6 17.6" stroke="url(#cf-mark-gradient)" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M7.5 34C17.5 33 25.6 27.6 30.8 19.6" stroke="#F5F1E8" strokeOpacity="0.38" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function BrandWordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="brand-wordmark">
      <span className="brand-name">Cometflow</span>
      {!compact && <span className="brand-sub">Dubbing Studio</span>}
    </span>
  );
}
