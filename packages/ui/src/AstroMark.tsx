/** The Astro mark (Orbit look): a gold planet on a blue orbit, with a small moon. Decorative; pair it with the name. */
export function AstroMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <ellipse cx="12" cy="12" rx="10.5" ry="4.6" fill="none" stroke="#8CB2FF" strokeWidth="1.4" transform="rotate(-24 12 12)" />
      <circle cx="12" cy="12" r="3.6" fill="#E9B44C" />
      <circle cx="20.6" cy="6.7" r="1.6" fill="#E6ECF5" />
    </svg>
  );
}
