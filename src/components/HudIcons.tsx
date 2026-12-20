export function VitalityIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
      <path
        d="M12 2.5L21 12L12 21.5L3 12L12 2.5Z"
        fill="#a31c22"
        stroke="#e0aa58"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M12 7.5V16.5M7.5 12H16.5" stroke="#fff0cc" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function FlameIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
      <path
        d="M12.2 2.5C13.8 6.4 17.8 8.3 18 13.3C18.2 17.4 15.6 20.8 12 21.2C8.2 20.8 5.8 17.6 6 13.6C6.2 10.6 8 8.8 9.2 7.2C9.1 9.5 10.2 10.6 10.8 10.8C10.5 7.4 11.4 4.8 12.2 2.5Z"
        fill="#e05a1e"
        stroke="#f2c46c"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M12.1 10.4C13.4 12.8 14.8 13.8 14.7 16.4C14.6 18 13.5 19.2 12 19.4C10.5 19.2 9.4 18 9.4 16.4C9.4 14.4 11 12.8 12.1 10.4Z"
        fill="#ffea9c"
      />
    </svg>
  );
}

export function SoundIcon({ muted }: { muted: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M11 5L6 9H3V15H6L11 19V5Z"
        fill={muted ? 'rgba(230,210,180,0.2)' : '#e6c280'}
        stroke="#d79c4a"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      {muted ? (
        <path d="M16 9L21 15M21 9L16 15" stroke="#e0604c" strokeWidth="2" strokeLinecap="round" />
      ) : (
        <>
          <path d="M15.5 8.5C16.8 9.8 16.8 14.2 15.5 15.5" stroke="#f0d090" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M18.5 6C21 8.5 21 15.5 18.5 18" stroke="#f0d090" strokeWidth="1.6" strokeLinecap="round" opacity="0.7" />
        </>
      )}
    </svg>
  );
}

export function PauseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="6" y="5" width="4.2" height="14" rx="1" fill="#e6c280" stroke="#4a2810" strokeWidth="0.6" />
      <rect x="13.8" y="5" width="4.2" height="14" rx="1" fill="#e6c280" stroke="#4a2810" strokeWidth="0.6" />
    </svg>
  );
}
