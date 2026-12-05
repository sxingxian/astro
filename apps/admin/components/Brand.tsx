export function Brand({ size = 22 }: { size?: number }) {
  return (
    <span className="flex items-center gap-2">
      <svg width={size - 2} height={size - 2} viewBox="0 0 24 24" aria-hidden="true">
        <ellipse cx="12" cy="12" rx="10.5" ry="4.6" fill="none" stroke="#8CB2FF" strokeWidth="1.4" transform="rotate(-24 12 12)" />
        <circle cx="12" cy="12" r="3.6" fill="#E9B44C" />
        <circle cx="20.6" cy="6.7" r="1.6" fill="#E6ECF5" />
      </svg>
      <span className="font-semibold lowercase tracking-[-0.03em]" style={{ fontSize: size }}>Astro</span>
    </span>
  );
}
