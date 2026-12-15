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
        <span className="text-[9.5px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/[0.06] text-[#9AA4B6] border border-white/[0.08]">
          v1.2
        </span>
      )}
    </span>
  );
}

/**
 * Crisp vector logos for each supported PC launcher, sharp at 16px in the Sidebar & Onboarding.
 * Supports flat monochrome mode (default for sidebar) to keep the chrome calm and clutter-free.
 */
export function LauncherLogo({
  provider,
  monochrome = false,
  className = "w-4 h-4",
  ...props
}: { provider: string; monochrome?: boolean } & SVGProps<SVGSVGElement>) {
  if (monochrome) {
    switch (provider) {
      case "steam":
        return (
          <svg viewBox="0 0 24 24" className={className} fill="currentColor" {...props}>
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M12 2a10 10 0 0 0-9.9 8.6l5.3 2.2a2.8 2.8 0 0 1 1.56-.47l2.36-3.42v-.05a3.7 3.7 0 1 1 3.7 3.7h-.09l-3.36 2.4a2.8 2.8 0 0 1-5.57.45l-3.6-1.5A10 10 0 1 0 12 2Zm3.02 4.65a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4Zm-6.1 7.1a1.65 1.65 0 1 0 0 3.3 1.65 1.65 0 0 0 0-3.3Z"
            />
          </svg>
        );
      case "epic":
        return (
          <svg viewBox="0 0 24 24" className={className} fill="currentColor" {...props}>
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M4.5 3h15A1.5 1.5 0 0 1 21 4.5v12.1c0 .7-.4 1.3-1 1.6l-7.3 3.4c-.4.2-1 .2-1.4 0L4 18.2c-.6-.3-1-.9-1-1.6V4.5A1.5 1.5 0 0 1 4.5 3ZM8.5 7v10h7v-2h-4.7v-2.1h3.8V11h-3.8V9h4.7V7h-7Z"
            />
          </svg>
        );
      case "xbox":
        return (
          <svg viewBox="0 0 24 24" className={className} fill="currentColor" {...props}>
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM6.2 6.6a.9.9 0 0 1 1.1-.1c2.1 1.1 3.7 2.5 4.7 3.8 1-1.3 2.6-2.7 4.7-3.8a.9.9 0 1 1 .8 1.6c-1.8 1-3.3 2.3-4.3 3.6 1.6 1.5 3.1 3.3 4.2 5.4a.9.9 0 1 1-1.6.8c-1-1.9-2.4-3.6-3.8-4.9-1.4 1.3-2.8 3-3.8 4.9a.9.9 0 1 1-1.6-.8c1.1-2.1 2.6-3.9 4.2-5.4-1-1.3-2.5-2.6-4.3-3.6a.9.9 0 0 1-.3-1.5Z"
            />
          </svg>
        );
      case "riot":
        return (
          <svg viewBox="0 0 24 24" className={className} fill="currentColor" {...props}>
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M4.5 2.5h15a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2Zm1.8 12 1-5.8L12.7 6l5 2.4-1.2 6.4h-2.3l.5-3.4-1.3-.4-.6 3.8h-2.1l.4-3.2-1.2-.3-.6 3.5H6.3Zm2.1 2.2 8.2 1.2.4-1.7-8.2-.7-.4 1.2Z"
            />
          </svg>
        );
      case "ubisoft":
        return (
          <svg viewBox="0 0 24 24" className={className} fill="currentColor" {...props}>
            <path d="M12 2.5a9.5 9.5 0 1 0 9.5 9.5c0-4.2-3-7.5-7.2-7.5-3.4 0-6 2.3-6 5.5a4.5 4.5 0 0 0 4.5 4.5 3.4 3.4 0 0 0 3.4-3.4c0-1.6-1.2-2.8-2.8-2.8-1.2 0-2.1.9-2.1 2.1a1.5 1.5 0 1 0 3 0c0-.4-.3-.7-.7-.7s-.7.3-.7.7h-1.8a2.5 2.5 0 1 1 2.5 2.5 2.8 2.8 0 0 1-2.8-2.8c0-2.1 1.7-3.8 4-3.8 3.2 0 5.5 2.5 5.5 5.8a7.8 7.8 0 1 1-7.8-7.8V2.5Z" />
          </svg>
        );
      case "gog":
        return (
          <svg viewBox="0 0 24 24" className={className} fill="currentColor" {...props}>
            <rect x="3" y="3" width="18" height="18" rx="4.5" />
          </svg>
        );
      case "battlenet":
        return (
          <svg viewBox="0 0 24 24" className={className} fill="currentColor" {...props}>
            <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 7.2a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6Z" />
          </svg>
        );
      case "ea":
        return (
          <svg viewBox="0 0 24 24" className={className} fill="currentColor" {...props}>
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM5.8 14.8l1.4-5.6h4.2l-.4 1.5H8.5l-.3 1.1h2.3l-.4 1.4H7.8l-.3 1.2h2.8l-.4 1.4H5.5l.3-1Zm6.4 0 3.2-5.6h1.7l1.3 5.6h-1.8l-.2-1.1h-2.1l-.6 1.1h-1.5Zm2.9-2.4h1.3l-.3-1.7-1 1.7Z"
            />
          </svg>
        );
      default:
        return (
          <svg viewBox="0 0 24 24" className={className} fill="currentColor" {...props}>
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M4.5 3h15A1.5 1.5 0 0 1 21 4.5v15a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 19.5v-15A1.5 1.5 0 0 1 4.5 3ZM8 8.75a.85.85 0 0 0 0 1.7h8a.85.85 0 0 0 0-1.7H8Zm0 3.25a.85.85 0 0 0 0 1.7h8a.85.85 0 0 0 0-1.7H8Zm0 3.25a.85.85 0 0 0 0 1.7h5a.85.85 0 0 0 0-1.7H8Z"
            />
          </svg>
        );
    }
  }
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
