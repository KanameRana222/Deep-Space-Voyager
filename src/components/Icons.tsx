import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

const base = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.25,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  focusable: false,
};

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 40 40" fill="none" aria-hidden="true" focusable="false">
      <circle cx="20" cy="20" r="17.25" stroke="currentColor" strokeOpacity="0.28" strokeWidth="0.8" />
      <ellipse cx="20" cy="20" rx="17.5" ry="6.4" transform="rotate(-27 20 20)" stroke="currentColor" strokeWidth="0.9" />
      <ellipse cx="20" cy="20" rx="17.5" ry="6.4" transform="rotate(53 20 20)" stroke="currentColor" strokeOpacity="0.46" strokeWidth="0.75" strokeDasharray="1.5 3.2" />
      <circle cx="20" cy="20" r="6.1" stroke="currentColor" strokeWidth="0.85" />
      <circle cx="20" cy="20" r="2" fill="currentColor" />
      <circle cx="33.6" cy="12.6" r="1.35" fill="var(--accent, #e9b37d)" />
      <path d="M3.2 20h4.1M32.7 20h4.1" stroke="currentColor" strokeOpacity="0.34" strokeWidth="0.75" />
    </svg>
  );
}

export function ArrowUpRight(props: IconProps) {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" {...base} {...props}>
      <path d="M4 12 12 4M5.5 4H12v6.5" />
    </svg>
  );
}

export function ArrowRight(props: IconProps) {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" {...base} {...props}>
      <path d="M2.5 8h11M9.5 4l4 4-4 4" />
    </svg>
  );
}

export function ArrowDown(props: IconProps) {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" {...base} {...props}>
      <path d="M8 2.5v11M4 9.5l4 4 4-4" />
    </svg>
  );
}

export function Close(props: IconProps) {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" {...base} {...props}>
      <path d="M3.2 3.2l9.6 9.6M12.8 3.2l-9.6 9.6" />
    </svg>
  );
}

export function SoundOn(props: IconProps) {
  return (
    <svg viewBox="0 0 18 18" width="15" height="15" {...base} {...props}>
      <path d="M2.6 6.5h2.7L8.4 4v10L5.3 11.5H2.6z" />
      <path d="M11 6.3a2.6 2.6 0 0 1 0 5.4M13.2 4.2a5.6 5.6 0 0 1 0 9.6" />
    </svg>
  );
}

export function SoundOff(props: IconProps) {
  return (
    <svg viewBox="0 0 18 18" width="15" height="15" {...base} {...props}>
      <path d="M2.6 6.5h2.7L8.4 4v10L5.3 11.5H2.6z" />
      <path d="M11.3 6.5l4 4M15.3 6.5l-4 4" />
    </svg>
  );
}

export function Sliders(props: IconProps) {
  return (
    <svg viewBox="0 0 18 18" width="15" height="15" {...base} {...props}>
      <path d="M2.5 5h13M2.5 9h13M2.5 13h13" />
      <circle cx="6.2" cy="5" r="1.45" fill="var(--ink, #050809)" />
      <circle cx="11.8" cy="9" r="1.45" fill="var(--ink, #050809)" />
      <circle cx="7.7" cy="13" r="1.45" fill="var(--ink, #050809)" />
    </svg>
  );
}

export function EyeIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 18 18" width="15" height="15" {...base} {...props}>
      <path d="M1.7 9s2.6-4.6 7.3-4.6S16.3 9 16.3 9s-2.6 4.6-7.3 4.6S1.7 9 1.7 9z" />
      <circle cx="9" cy="9" r="2.1" />
    </svg>
  );
}

export function KeyboardIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 18 18" width="15" height="15" {...base} {...props}>
      <rect x="1.8" y="4.6" width="14.4" height="8.8" rx="1.2" />
      <path d="M4.4 7.3h.1M7 7.3h.1M9.6 7.3h.1M12.2 7.3h.1M4.8 10.7h8.4" />
    </svg>
  );
}

export function RotateCcw(props: IconProps) {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" {...base} {...props}>
      <path d="M3 5.6A5.7 5.7 0 1 1 2.7 9M3 2.6v3.2h3.2" />
    </svg>
  );
}

export function PlayIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true" focusable="false" {...props}>
      <path d="M5 3.1v9.8l7.5-4.9z" />
    </svg>
  );
}
