import type { Category } from "./data";

type Props = { className?: string };

const base = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

/** Theatre mask — theatre, musicals, opera, dance */
function Stage({ className }: Props) {
  return (
    <svg {...base} className={className} aria-hidden>
      <path d="M4 4h16v7a8 8 0 0 1-16 0V4Z" />
      <path d="M9 9h.01M15 9h.01" />
      <path d="M9.5 13.5a3.5 3.5 0 0 0 5 0" />
    </svg>
  );
}

/** Microphone — stand-up and comedy nights */
function Comedy({ className }: Props) {
  return (
    <svg {...base} className={className} aria-hidden>
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8" />
    </svg>
  );
}

/** Music note — concerts, festivals */
function Music({ className }: Props) {
  return (
    <svg {...base} className={className} aria-hidden>
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
    </svg>
  );
}

/** Film strip — open-air cinema */
function Screen({ className }: Props) {
  return (
    <svg {...base} className={className} aria-hidden>
      <rect x="2" y="3" width="20" height="18" rx="2" />
      <path d="M7 3v18M17 3v18M2 12h20M2 7.5h5M2 16.5h5M17 7.5h5M17 16.5h5" />
    </svg>
  );
}

/** Sparkle — anything the payload's `kind` doesn't map onto a known bucket */
function Other({ className }: Props) {
  return (
    <svg {...base} className={className} aria-hidden>
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z" />
      <path d="M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8Z" />
    </svg>
  );
}

/** Child's face — children's plays and family films. Material Symbols "child_care" (Apache 2.0). */
function Kids({ className }: Props) {
  return (
    <svg viewBox="0 -960 960 960" fill="currentColor" className={className} aria-hidden>
      <path d="M580-490q-21 0-35.5-14.5T530-540q0-21 14.5-35.5T580-590q21 0 35.5 14.5T630-540q0 21-14.5 35.5T580-490Zm-200 0q-21 0-35.5-14.5T330-540q0-21 14.5-35.5T380-590q21 0 35.5 14.5T430-540q0 21-14.5 35.5T380-490Zm100 210q-60 0-108.5-33T300-400h360q-23 54-71.5 87T480-280Zm0 160q-75 0-140.5-28.5t-114-77q-48.5-48.5-77-114T120-480q0-75 28.5-140.5t77-114q48.5-48.5 114-77T480-840q75 0 140.5 28.5t114 77q48.5 48.5 77 114T840-480q0 75-28.5 140.5t-77 114q-48.5 48.5-114 77T480-120Zm0-80q116 0 198-82t82-198q0-116-82-198t-198-82h-12q-6 0-12 2-6 6-8 13t-2 15q0 21 14.5 35.5T496-680q9 0 16.5-3t15.5-3q12 0 20 9t8 21q0 23-21.5 29.5T496-620q-45 0-77.5-32.5T386-730v-6q0-3 1-8-83 30-135 101t-52 163q0 116 82 198t198 82Zm0-280Z" />
    </svg>
  );
}

export const CATEGORY_ICON: Record<Category, (p: Props) => React.ReactElement> = {
  stage: Stage,
  comedy: Comedy,
  music: Music,
  screen: Screen,
  kids: Kids,
  other: Other,
};
