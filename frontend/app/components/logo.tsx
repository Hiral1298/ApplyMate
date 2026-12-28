/**
 * The ApplyMate mark: an "A" peak with a check badge ("applied").
 * Colours follow the theme through --logo-bg and --logo-fg (design-system.css).
 * The same drawing is in app/icon.svg; keep them in step.
 */
export function Logo({ size = 38, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <rect width="64" height="64" rx="18" fill="var(--logo-bg, #17231f)" />
      <path d="M14 46 L32 14 L50 46" fill="none" stroke="var(--logo-fg, #d8ee7c)" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="32" cy="40" r="9" fill="var(--logo-fg, #d8ee7c)" />
      <path d="M28 40 l3 3 l5.5 -6" fill="none" stroke="var(--logo-bg, #17231f)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
