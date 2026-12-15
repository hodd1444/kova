import { useId, type SVGProps } from "react";

/**
 * Kova Monogram — Flat obsidian carbon squircle housing a unified geometric "K"
 * flowing through one coherent Signal Ember orange gradient (#FF8547 -> #FF5A36 -> #E53E1E).
 * Matches multi-res Windows window/tray icons pixel-for-pixel.
 */
export function AppLogo({
  size = 28,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  const uid = useId();
  const emberGradId = `kova-ember-${uid}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-label="Kova"
    >
      <defs>
        <linearGradient id={emberGradId} x1="16" y1="15" x2="48" y2="50" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF8547" />
          <stop offset="50%" stopColor="#FF5A36" />
          <stop offset="100%" stopColor="#E53E1E" />
        </linearGradient>
      </defs>
      {/* Flat carbon squircle container */}
      <rect
        x="1.5"
        y="1.5"
        width="61"
        height="61"
        rx="15"
        fill="#111319"
        stroke="#222630"
        strokeWidth="1"
      />
      {/* Coherent unified geometric K */}
      <rect x="16" y="15" width="9" height="34" rx="1.8" fill={`url(#${emberGradId})`} />
      <path d="M38.5 15H48.5L35.2 32L48.5 49H38.5L26.2 32L38.5 15Z" fill={`url(#${emberGradId})`} />
    </svg>
  );
}

export function BrandWordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 select-none">
      <span className="font-bold tracking-[0.08em] text-[13.5px] text-[#F4F5F7]">
        KOVA
      </span>
      {!compact && (
        <span className="text-[9.5px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#FF5A36]/14 text-[#FF7152] border border-[#FF5A36]/30">
          v1.0
        </span>
      )}
    </span>
  );
}

/**
 * Crisp vector logos for each supported PC launcher, sharp at 16px in the Sidebar & Onboarding.
 */
export function LauncherLogo({
  provider,
  className = "w-4 h-4",
  ...props
}: { provider: string } & SVGProps<SVGSVGElement>) {
  switch (provider) {
    case "steam":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" {...props}>
          <circle cx="12" cy="12" r="10.5" fill="#1B2838" stroke="#66C0F4" strokeWidth="1.4" />
          <circle cx="15.2" cy="9.2" r="3.1" stroke="#66C0F4" strokeWidth="1.8" />
          <circle cx="15.2" cy="9.2" r="1.1" fill="#E2F4FF" />
          <circle cx="8.6" cy="15.2" r="2.3" stroke="#66C0F4" strokeWidth="1.7" />
          <path d="M10.5 13.7L13.1 11.4" stroke="#E2F4FF" strokeWidth="2.1" strokeLinecap="round" />
          <path d="M2.4 12.6L6.6 14.5" stroke="#66C0F4" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );

    case "epic":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" {...props}>
          <path
            d="M4.5 3.5h15a1.5 1.5 0 0 1 1.5 1.5v11.6c0 .7-.4 1.3-1 1.6l-7.3 3.4c-.4.2-1 .2-1.4 0L4 18.2c-.6-.3-1-.9-1-1.6V5a1.5 1.5 0 0 1 1.5-1.5z"
            fill="#1F2430"
            stroke="#E2E8F0"
            strokeWidth="1.4"
          />
          <path
            d="M8.5 7.5h7v2H10.8v2h3.9v1.9h-3.9v2.1h4.8v2H8.5v-10z"
            fill="#F8FAFC"
          />
        </svg>
      );

    case "xbox":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" {...props}>
          <circle cx="12" cy="12" r="10.5" fill="#107C10" />
          <path
            d="M6.4 6.6c2.6 1.3 4.4 3.2 5.6 4.7 1.2-1.5 3-3.4 5.6-4.7M6 17.4c1.3-2.9 3.6-5.2 6-6.9 2.4 1.7 4.7 4 6 6.9"
            stroke="#FFFFFF"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case "battlenet":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" {...props}>
          <circle cx="12" cy="12" r="10.5" fill="#0B1B2E" stroke="#00AEFF" strokeWidth="1.3" />
          <ellipse
            cx="12"
            cy="12"
            rx="7.5"
            ry="3.1"
            transform="rotate(-25 12 12)"
            stroke="#00AEFF"
            strokeWidth="1.6"
          />
          <ellipse
            cx="12"
            cy="12"
            rx="7.5"
            ry="3.1"
            transform="rotate(35 12 12)"
            stroke="#38BDF8"
            strokeWidth="1.6"
          />
          <ellipse
            cx="12"
            cy="12"
            rx="7.5"
            ry="3.1"
            transform="rotate(95 12 12)"
            stroke="#7DD3FC"
            strokeWidth="1.4"
          />
          <circle cx="12" cy="12" r="1.8" fill="#E0F2FE" />
        </svg>
      );

    case "ubisoft":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" {...props}>
          <circle cx="12" cy="12" r="10.5" fill="#161D38" stroke="#6366F1" strokeWidth="1.3" />
          <path
            d="M17.5 11.5a6.2 6.2 0 1 1-6.5-5.9c2.8 0 5 2 5 4.6 0 2.3-1.8 4-4 4a3.2 3.2 0 0 1-3.2-3.2c0-1.4 1.1-2.5 2.5-2.5 1.1 0 2 .9 2 2"
            stroke="#A5B4FC"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </svg>
      );

    case "ea":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" {...props}>
          <circle cx="12" cy="12" r="10.5" fill="#2A1116" stroke="#FF4747" strokeWidth="1.4" />
          <path
            d="M5.8 14.8l1.4-5.6h4.2l-.4 1.5H8.5l-.3 1.1h2.3l-.4 1.4H7.8l-.3 1.2h2.8l-.4 1.4H5.5l.3-1zm6.4 0l3.2-5.6h1.7l1.3 5.6h-1.8l-.2-1.1h-2.1l-.6 1.1h-1.5zm2.9-2.4h1.3l-.3-1.7-1 1.7z"
            fill="#FF5C5C"
          />
        </svg>
      );

    case "riot":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" {...props}>
          <rect x="2" y="2" width="20" height="20" rx="5.5" fill="#D13639" />
          <path
            d="M6.3 14.5l1-5.8L12.7 6l5 2.4-1.2 6.4h-2.3l.5-3.4-1.3-.4-.6 3.8h-2.1l.4-3.2-1.2-.3-.6 3.5H6.3zm2.1 2.2l8.2 1.2.4-1.7-8.2-.7-.4 1.2z"
            fill="#FFFFFF"
          />
        </svg>
      );

    default:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" {...props}>
          <rect
            x="2.5"
            y="2.5"
            width="19"
            height="19"
            rx="5"
            fill="#1E2433"
            stroke="#94A3B8"
            strokeWidth="1.4"
          />
          <path
            d="M8.5 9.5h7M8.5 12h7M8.5 14.5h4.5"
            stroke="#CBD5E1"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      );
  }
}
