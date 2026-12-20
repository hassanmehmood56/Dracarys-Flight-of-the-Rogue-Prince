export function TitleEmblem() {
  return (
    <div className="flex flex-col items-start gap-3">
      <svg
        width="84"
        height="52"
        viewBox="0 0 84 52"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="drop-shadow-[0_4px_14px_rgba(0,0,0,0.85)]"
      >
        <path
          d="M6 34C14 26 20 14 34 10C40 8.5 46 9.5 52 12L66 6L61 17C67 19 72 23 78 24L67 28C63 32 56 35 48 34C42 33 38 30 33 31C26 32.5 22 40 16 45C17 38 14 34 6 34Z"
          fill="#8e151a"
          stroke="#d79c4a"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M25 27C31 20 40 16 50 18L59 23L46 27C38 29 31 28 25 27Z"
          fill="#cf3229"
        />
        <path
          d="M14 28L28 19M19 37L34 25"
          stroke="#f0c376"
          strokeWidth="1.1"
          strokeLinecap="round"
          opacity="0.7"
        />
        <circle cx="58" cy="18.5" r="1.6" fill="#ffd97a" />
        <path d="M6 48H78" stroke="#d79c4a" strokeWidth="1.2" opacity="0.55" />
        <path d="M42 44L46 48L42 52L38 48L42 44Z" fill="#d79c4a" />
      </svg>

      <h1 className="font-display text-shadow-ember text-[clamp(2.2rem,5vw,4.1rem)] font-bold leading-[0.98] tracking-[0.08em] text-[#f5e7cf] [text-wrap:balance]">
        CARAXES
      </h1>
      <p className="font-display text-shadow-iron text-[clamp(0.95rem,1.65vw,1.32rem)] font-semibold tracking-[0.22em] text-[#dfb06d]">
        BATTLE ABOVE THE GODS EYE
      </p>
    </div>
  );
}
