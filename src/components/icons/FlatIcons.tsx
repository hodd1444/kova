import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

/** Solid flat-filled Home icon */
export function IconHome({ className = "w-4 h-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} {...props}>
      <path d="M11.3 2.5a1.1 1.1 0 0 1 1.4 0l8.4 7.3a1 1 0 0 1-.65 1.75H19v8.2a1.25 1.25 0 0 1-1.25 1.25h-3.5a1 1 0 0 1-1-1v-4.5a1.25 1.25 0 0 0-2.5 0V20a1 1 0 0 1-1 1h-3.5A1.25 1.25 0 0 1 5 19.75v-8.2H3.55a1 1 0 0 1-.65-1.75l8.4-7.3Z" />
    </svg>
  );
}

/** Solid flat-filled Clock / Recent icon */
export function IconClock({ className = "w-4 h-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} {...props}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2.25a9.75 9.75 0 1 0 0 19.5 9.75 9.75 0 0 0 0-19.5ZM12.75 7a.75.75 0 0 0-1.5 0v5.25c0 .27.14.52.37.65l3.5 2a.75.75 0 1 0 .76-1.3l-3.13-1.78V7Z"
      />
    </svg>
  );
}

/** Solid flat-filled Bar Chart / Analytics icon */
export function IconChart({ className = "w-4 h-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} {...props}>
      <rect x="3.5" y="12.5" width="4.2" height="8.5" rx="1.2" />
      <rect x="9.9" y="8" width="4.2" height="13" rx="1.2" />
      <rect x="16.3" y="3.5" width="4.2" height="17.5" rx="1.2" />
    </svg>
  );
}

/** Solid flat-filled Toolbox / Briefcase icon */
export function IconToolbox({ className = "w-4 h-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} {...props}>
      <path d="M9 3.5A1.5 1.5 0 0 0 7.5 5v2H4.25A2.25 2.25 0 0 0 2 9.25v2.25h20V9.25A2.25 2.25 0 0 0 19.75 7H16.5V5A1.5 1.5 0 0 0 15 3.5H9Zm0 1.8h6V7H9V5.3Z" />
      <path d="M2 13v5.75A2.25 2.25 0 0 0 4.25 21h15.5A2.25 2.25 0 0 0 22 18.75V13h-7.5v1.5a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1V13H2Z" />
    </svg>
  );
}

/** Solid flat-filled 2x2 Apps Grid icon */
export function IconGrid({ className = "w-4 h-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} {...props}>
      <rect x="3" y="3" width="8" height="8" rx="2" />
      <rect x="13" y="3" width="8" height="8" rx="2" />
      <rect x="3" y="13" width="8" height="8" rx="2" />
      <rect x="13" y="13" width="8" height="8" rx="2" />
    </svg>
  );
}

/** Solid flat-filled List icon */
export function IconList({ className = "w-4 h-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} {...props}>
      <rect x="3" y="4.5" width="4" height="3.5" rx="1" />
      <rect x="9" y="5" width="12" height="2.5" rx="1" />
      <rect x="3" y="10.25" width="4" height="3.5" rx="1" />
      <rect x="9" y="10.75" width="12" height="2.5" rx="1" />
      <rect x="3" y="16" width="4" height="3.5" rx="1" />
      <rect x="9" y="16.5" width="12" height="2.5" rx="1" />
    </svg>
  );
}

/** Solid flat-filled Settings Gear icon */
export function IconSettings({ className = "w-4 h-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} {...props}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M10.3 2.5a1.2 1.2 0 0 1 1.18-1h1.04a1.2 1.2 0 0 1 1.18 1l.32 1.83c.57.18 1.12.4 1.63.68l1.53-1.08a1.2 1.2 0 0 1 1.54.13l.74.74a1.2 1.2 0 0 1 .13 1.54l-1.08 1.53c.28.51.5 1.06.68 1.63l1.83.32a1.2 1.2 0 0 1 1 1.18v1.04a1.2 1.2 0 0 1-1 1.18l-1.83.32c-.18.57-.4 1.12-.68 1.63l1.08 1.53a1.2 1.2 0 0 1-.13 1.54l-.74.74a1.2 1.2 0 0 1-1.54.13l-1.53-1.08c-.51.28-1.06.5-1.63.68l-.32 1.83a1.2 1.2 0 0 1-1.18 1h-1.04a1.2 1.2 0 0 1-1.18-1l-.32-1.83a7.9 7.9 0 0 1-1.63-.68l-1.53 1.08a1.2 1.2 0 0 1-1.54-.13l-.74-.74a1.2 1.2 0 0 1-.13-1.54l1.08-1.53a7.9 7.9 0 0 1-.68-1.63l-1.83-.32a1.2 1.2 0 0 1-1-1.18v-1.04a1.2 1.2 0 0 1 1-1.18l1.83-.32c.18-.57.4-1.12.68-1.63L4.4 6.34a1.2 1.2 0 0 1 .13-1.54l.74-.74a1.2 1.2 0 0 1 1.54-.13l1.53 1.08c.51-.28 1.06-.5 1.63-.68l.32-1.83ZM12 8.75a3.25 3.25 0 1 0 0 6.5 3.25 3.25 0 0 0 0-6.5Z"
      />
    </svg>
  );
}

/** Solid flat-filled Plus Square icon */
export function IconPlusSquare({ className = "w-4 h-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} {...props}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M5.5 3h13A2.5 2.5 0 0 1 21 5.5v13a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 18.5v-13A2.5 2.5 0 0 1 5.5 3Zm6.5 4.25a.9.9 0 0 0-.9.9v2.95H8.15a.9.9 0 1 0 0 1.8h2.95v2.95a.9.9 0 1 0 1.8 0V12.9h2.95a.9.9 0 1 0 0-1.8H12.9V8.15a.9.9 0 0 0-.9-.9Z"
      />
    </svg>
  );
}

/** Solid flat-filled Lightning Bolt icon */
export function IconBolt({ className = "w-4 h-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} {...props}>
      <path d="M13.6 2.3a.75.75 0 0 0-1.35-.44L4.7 12.1a.75.75 0 0 0 .6 1.2h5.25l-1.15 8.4a.75.75 0 0 0 1.35.54l8.55-10.3a.75.75 0 0 0-.58-1.24h-5.3L13.6 2.3Z" />
    </svg>
  );
}

/** Solid flat-filled Heart icon */
export function IconHeart({ className = "w-4 h-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} {...props}>
      <path d="M12 20.6c-.35 0-.7-.12-.98-.35C7.1 17.05 3 13.6 3 9.25 3 6.1 5.45 3.75 8.45 3.75c1.66 0 3.05.75 3.55 1.8.5-1.05 1.89-1.8 3.55-1.8C18.55 3.75 21 6.1 21 9.25c0 4.35-4.1 7.8-8.02 11-.28.23-.63.35-.98.35Z" />
    </svg>
  );
}

/** Solid flat-filled Play triangle icon */
export function IconPlay({ className = "w-4 h-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} {...props}>
      <path d="M6.5 4.85c0-1.15 1.24-1.87 2.24-1.3l11.4 6.55c1 .58 1 2.02 0 2.6l-11.4 6.55c-1 .57-2.24-.15-2.24-1.3V4.85Z" />
    </svg>
  );
}

/** Solid flat-filled Stop square icon */
export function IconStop({ className = "w-4 h-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} {...props}>
      <rect x="5" y="5" width="14" height="14" rx="2.5" />
    </svg>
  );
}

/** Solid flat-filled Gamepad icon */
export function IconGamepad({ className = "w-4 h-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} {...props}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M6.8 6.5h10.4c2.55 0 4.55 2.2 4.3 4.75l-.55 5.25c-.2 1.8-1.75 3-3.45 2.75-1.1-.16-2.05-.9-2.6-1.9l-.6-1.1H9.7l-.6 1.1c-.55 1-1.5 1.74-2.6 1.9-1.7.25-3.25-.95-3.45-2.75l-.55-5.25C2.25 8.7 4.25 6.5 6.8 6.5ZM7.75 9.25a.75.75 0 0 0-.75.75v1H6a.75.75 0 0 0 0 1.5h1v1a.75.75 0 0 0 1.5 0v-1h1a.75.75 0 0 0 0-1.5h-1v-1a.75.75 0 0 0-.75-.75Zm8.75.75a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm-2 2a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z"
      />
    </svg>
  );
}

/** Solid flat-filled Tag icon */
export function IconTag({ className = "w-4 h-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} {...props}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M3.5 5.5A2 2 0 0 1 5.5 3.5h5.17a2 2 0 0 1 1.42.59l8.32 8.32a2 2 0 0 1 0 2.83l-5.17 5.17a2 2 0 0 1-2.83 0L4.09 12.1a2 2 0 0 1-.59-1.42V5.5Zm4.25 1.25a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z"
      />
    </svg>
  );
}

/** Solid flat-filled Check Square icon */
export function IconCheckSquare({ className = "w-4 h-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} {...props}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M5.5 3h13A2.5 2.5 0 0 1 21 5.5v13a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 18.5v-13A2.5 2.5 0 0 1 5.5 3Zm10.72 6.72a.9.9 0 0 0-1.27-1.27l-4.2 4.2-1.7-1.7a.9.9 0 0 0-1.27 1.27l2.33 2.34a.9.9 0 0 0 1.28 0l4.83-4.84Z"
      />
    </svg>
  );
}

/** Solid flat-filled Folder / Collections icon */
export function IconLayers({ className = "w-4 h-4", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} {...props}>
      <path d="M11.35 2.65a1.2 1.2 0 0 1 1.3 0l8.2 5.2a1 1 0 0 1 0 1.7l-8.2 5.2a1.2 1.2 0 0 1-1.3 0l-8.2-5.2a1 1 0 0 1 0-1.7l8.2-5.2Z" />
      <path d="M3.15 13.45a1 1 0 0 1 1.38-.3L12 17.88l7.47-4.73a1 1 0 1 1 1.07 1.69l-8 5.07a1.2 1.2 0 0 1-1.08 0l-8-5.07a1 1 0 0 1-.31-1.39Z" />
    </svg>
  );
}
