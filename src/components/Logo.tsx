interface Props {
  size?: number;
  withWord?: boolean;
}

/** Original AIRSTRINGS mark: an "A" built from two taut strings with a vibrating third string. */
export function Logo({ size = 36, withWord = true }: Props) {
  return (
    <span className="logo" aria-label="AIRSTRINGS">
      <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-hidden="true">
        <defs>
          <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#22e5ff" />
            <stop offset="1" stopColor="#a45cff" />
          </linearGradient>
        </defs>
        <path d="M9 40 24 8l15 32" fill="none" stroke="url(#lg)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <path className="logo-wave" d="M13 31q2.8-5 5.6 0t5.6 0 5.6 0 5.6 0" fill="none" stroke="#ff4fd8" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
      {withWord && <span className="logo-word">AIRSTRINGS</span>}
    </span>
  );
}
