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

/** Teddy bear — children's plays and family films */
function Kids({ className }: Props) {
  return (
    <svg {...base} className={className} aria-hidden>
      <circle cx="6.5" cy="6.5" r="2.5" />
      <circle cx="17.5" cy="6.5" r="2.5" />
      <circle cx="12" cy="13" r="7.5" />
      <path d="M9.5 11.5h.01M14.5 11.5h.01" />
      <ellipse cx="12" cy="15.5" rx="2.5" ry="2" />
      <path d="M12 15v.5" />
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
