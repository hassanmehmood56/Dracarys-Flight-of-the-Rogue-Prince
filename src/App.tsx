import { useEffect, useRef, useState } from 'react';
import { FlameIcon, PauseIcon, SoundIcon, VitalityIcon } from './components/HudIcons';
import { TitleEmblem } from './components/TitleEmblem';
import { CaraxesGameEngine, type MeterDomRefs } from './game/engine';
import type { HudSnapshot } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  mode: 'title',
  phase: 'stepstones',
  score: 0,
  highScore: 0,
  bossActive: false,
  bossWave: 1,
  bossBannerText: 'VHAGAR — QUEEN OF ALL DRAGONS',
  bossBannerVisible: false,
  phaseBannerText: '',
  phaseBannerVisible: false,
  muted: false,
  summary: null,
  endlessActive: false,
  isTouchDevice: false,
};

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<CaraxesGameEngine | null>(null);

  const hpFillRef = useRef<HTMLDivElement | null>(null);
  const hpRallyRef = useRef<HTMLDivElement | null>(null);
  const hpTextRef = useRef<HTMLSpanElement | null>(null);
  const staminaFillRef = useRef<HTMLDivElement | null>(null);
  const staminaRallyRef = useRef<HTMLDivElement | null>(null);
  const staminaTextRef = useRef<HTMLSpanElement | null>(null);
  const scoreTextRef = useRef<HTMLSpanElement | null>(null);
  const highScoreTextRef = useRef<HTMLSpanElement | null>(null);
  const goalTextRef = useRef<HTMLSpanElement | null>(null);
  const bossFillRef = useRef<HTMLDivElement | null>(null);
  const bossRallyRef = useRef<HTMLDivElement | null>(null);
  const bossHpTextRef = useRef<HTMLSpanElement | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const meterRefs: MeterDomRefs = {
      get hpFill() {
        return hpFillRef.current;
      },
      get hpRally() {
        return hpRallyRef.current;
      },
      get hpText() {
        return hpTextRef.current;
      },
      get staminaFill() {
        return staminaFillRef.current;
      },
      get staminaRally() {
        return staminaRallyRef.current;
      },
      get staminaText() {
        return staminaTextRef.current;
      },
      get scoreText() {
        return scoreTextRef.current;
      },
      get highScoreText() {
        return highScoreTextRef.current;
      },
      get goalText() {
        return goalTextRef.current;
      },
      get bossFill() {
        return bossFillRef.current;
      },
      get bossRally() {
        return bossRallyRef.current;
      },
      get bossHpText() {
        return bossHpTextRef.current;
      },
    };

    const engine = new CaraxesGameEngine(canvas, setHud, meterRefs);
    engineRef.current = engine;
    engine.startLoop();

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const handleStart = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    engineRef.current?.startNewRun(false);
    canvasRef.current?.focus();
  };

  const handleEndless = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    engineRef.current?.enterEndlessMode();
    canvasRef.current?.focus();
  };

  const handleResume = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    engineRef.current?.resume();
    canvasRef.current?.focus();
  };

  const handlePause = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    engineRef.current?.togglePause();
  };

  const handleMute = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    engineRef.current?.toggleMute();
  };

  const handleTitle = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    engineRef.current?.returnToTitle();
  };

  const showHud = hud.mode === 'playing' || hud.mode === 'paused';

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#090b10]">
      {/* Isolated Full-Viewport Procedural Canvas */}
      <canvas
        ref={canvasRef}
        tabIndex={0}
        data-testid="game-canvas"
        aria-label="Caraxes Battle Above the Gods Eye game arena"
        className="block h-full w-full outline-none"
      />

      {/* Pointer Pass-Through Overlay Layer */}
      <div className="pointer-events-none fixed inset-0">
        {/* TITLE SCREEN */}
        {hud.mode === 'title' && (
          <div className="flex h-full w-full flex-col justify-between p-6 sm:p-10 md:p-14">
            <div className="max-w-xl pt-6 sm:pt-12 md:pt-16">
              <TitleEmblem />

              <div className="pointer-events-auto mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  data-start="true"
                  onClick={handleStart}
                  className="btn-valyrian font-display cursor-pointer rounded-sm px-10 py-3.5 text-lg font-bold tracking-[0.18em] text-[#fff2d6] uppercase whitespace-nowrap shrink-0"
                >
                  Fly
                </button>
                <button
                  type="button"
                  onClick={handleMute}
                  tabIndex={-1}
                  aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
                  className="btn-iron flex h-[52px] w-[52px] cursor-pointer items-center justify-center rounded-sm"
                >
                  <SoundIcon muted={hud.muted} />
                </button>
              </div>

              {hud.highScore > 0 && (
                <p className="text-shadow-iron mt-5 text-sm tracking-[0.14em] text-[#d9bd8c] uppercase">
                  High Score <span className="font-num ml-2 font-bold text-[#fff0cf]">{hud.highScore}</span>
                </p>
              )}
            </div>

            <div className="text-shadow-iron flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tracking-[0.16em] text-[#d7cab6]/90 uppercase sm:text-[13px]">
              <span>WASD / Arrows Fly</span>
              <span aria-hidden="true" className="text-[#d79c4a]">·</span>
              <span>Space / Click Dragonfire</span>
              <span aria-hidden="true" className="text-[#d79c4a]">·</span>
              <span>P Pause</span>
              <span aria-hidden="true" className="text-[#d79c4a]">·</span>
              <span>M Mute</span>
            </div>
          </div>
        )}

        {/* PLAYING HUD (Minimalist perimeter clusters, >85% unobstructed sky) */}
        {showHud && (
          <>
            {/* Top-Left: Vitality & Fire Stamina */}
            <div className="fixed left-4 top-4 flex flex-col gap-2.5 sm:left-6 sm:top-5">
              {/* Health Bar */}
              <div className="flex items-center gap-2">
                <VitalityIcon />
                <div className="w-40 sm:w-52">
                  <div className="mb-0.5 flex items-baseline justify-between text-[11px] tracking-[0.16em] text-[#f0dec0] uppercase text-shadow-iron">
                    <span>Vitality</span>
                    <span ref={hpTextRef} className="font-num font-bold text-[#fff2d6]">100</span>
                  </div>
                  <div className="hud-bar-bevel relative h-3 overflow-hidden rounded-[2px] border border-[#c9954c]/70 bg-[#1a0d0e]">
                    <div
                      ref={hpRallyRef}
                      className="absolute inset-0 origin-left bg-[#f2a85c]/80"
                      style={{ transform: 'scaleX(1)' }}
                    />
                    <div
                      ref={hpFillRef}
                      className="absolute inset-0 origin-left bg-gradient-to-r from-[#7f1016] via-[#c42428] to-[#eb5334]"
                      style={{ transform: 'scaleX(1)' }}
                    />
                  </div>
                </div>
              </div>

              {/* Fire Stamina Bar */}
              <div className="flex items-center gap-2">
                <FlameIcon />
                <div className="w-36 sm:w-44">
                  <div className="mb-0.5 flex items-baseline justify-between text-[11px] tracking-[0.16em] text-[#f0dec0] uppercase text-shadow-iron">
                    <span>Dragonfire</span>
                    <span ref={staminaTextRef} className="font-num font-bold text-[#ffd27a]">100</span>
                  </div>
                  <div className="hud-bar-bevel relative h-2.5 overflow-hidden rounded-[2px] border border-[#c9954c]/60 bg-[#1a1109]">
                    <div
                      ref={staminaRallyRef}
                      className="absolute inset-0 origin-left bg-[#fff0ba]/65"
                      style={{ transform: 'scaleX(1)' }}
                    />
                    <div
                      ref={staminaFillRef}
                      className="absolute inset-0 origin-left bg-gradient-to-r from-[#b83714] via-[#f07d1e] to-[#ffdc70]"
                      style={{ transform: 'scaleX(1)' }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Top-Right: Score, High Score & Utility Icon Buttons */}
            <div className="fixed right-4 top-4 flex items-start gap-4 sm:right-6 sm:top-5">
              <div className="text-right text-shadow-iron">
                <div className="flex items-baseline justify-end gap-2">
                  <span className="text-[11px] tracking-[0.16em] text-[#d9bd8c] uppercase">Score</span>
                  <span
                    ref={scoreTextRef}
                    data-testid="score-value"
                    className="font-num text-2xl font-bold leading-none text-[#fff2d6] sm:text-3xl"
                  >
                    0
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-end gap-2 text-[11px] tracking-[0.12em] text-[#d7cab6]/85 uppercase">
                  <span>Best</span>
                  <span ref={highScoreTextRef} className="font-num font-semibold text-[#f0cf8c]">0</span>
                </div>
                <span
                  ref={goalTextRef}
                  className="mt-0.5 block text-[10px] tracking-[0.14em] text-[#d7b888]/80 uppercase"
                >
                  0 / 500 to Gods Eye
                </span>
              </div>

              <div className="pointer-events-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleMute}
                  tabIndex={-1}
                  aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
                  className="btn-iron flex h-10 w-10 cursor-pointer items-center justify-center rounded-[2px]"
                >
                  <SoundIcon muted={hud.muted} />
                </button>
                <button
                  type="button"
                  onClick={handlePause}
                  tabIndex={-1}
                  aria-label="Pause game"
                  className="btn-iron flex h-10 w-10 cursor-pointer items-center justify-center rounded-[2px]"
                >
                  <PauseIcon />
                </button>
              </div>
            </div>

            {/* Dramatic Top-Screen Boss Health Bar (Vhagar) */}
            {hud.bossActive && (
              <div
                data-testid="boss-bar"
                className="fixed left-1/2 top-4 w-[min(560px,calc(100vw-2rem))] -translate-x-1/2 pt-16 sm:top-5 sm:pt-0"
              >
                <div className="mb-1 flex items-baseline justify-between px-0.5 text-shadow-iron">
                  <span className="font-display text-xs font-bold tracking-[0.2em] text-[#f5d59c] uppercase sm:text-sm">
                    {hud.bossBannerText}
                  </span>
                  <span ref={bossHpTextRef} className="font-num text-[11px] font-semibold text-[#f0d8b2]">
                    1000 / 1000 (100%)
                  </span>
                </div>
                <div className="hud-bar-bevel relative h-4 overflow-hidden rounded-[2px] border border-[#d7a454] bg-[#140c0a]">
                  <div
                    ref={bossRallyRef}
                    className="absolute inset-0 origin-left bg-[#f0be6a]/85"
                    style={{ transform: 'scaleX(1)' }}
                  />
                  <div
                    ref={bossFillRef}
                    className="absolute inset-0 origin-left bg-gradient-to-r from-[#3f4b28] via-[#7c6e38] to-[#cf5622]"
                    style={{ transform: 'scaleX(1)' }}
                  />
                </div>
              </div>
            )}

            {/* Atmospheric Phase Transition Banner */}
            {(hud.phaseBannerVisible || hud.bossBannerVisible) && !hud.bossActive && (
              <div className="fixed inset-x-0 top-[22%] flex flex-col items-center text-center">
                <p className="font-display text-shadow-ember text-[clamp(1.3rem,3.4vw,2.6rem)] font-bold tracking-[0.22em] text-[#fff0cf] uppercase">
                  {hud.bossBannerVisible ? hud.bossBannerText : hud.phaseBannerText}
                </p>
                <div className="mt-2 h-[1px] w-48 bg-gradient-to-r from-transparent via-[#e0a854] to-transparent" />
              </div>
            )}

            {/* Touch Controls (Only shown on coarse-pointer / touch devices) */}
            {hud.isTouchDevice && hud.mode === 'playing' && (
              <div className="pointer-events-auto fixed inset-x-4 bottom-5 flex items-end justify-between">
                <div className="grid grid-cols-3 gap-1.5">
                  <div />
                  <button
                    type="button"
                    aria-label="Fly up"
                    onTouchStart={() => engineRef.current?.setTouchMove(0, -1)}
                    onTouchEnd={() => engineRef.current?.setTouchMove(0, 0)}
                    className="btn-iron h-12 w-12 rounded-sm text-sm text-[#f5e7cf]"
                  >
                    ▲
                  </button>
                  <div />
                  <button
                    type="button"
                    aria-label="Fly left"
                    onTouchStart={() => engineRef.current?.setTouchMove(-1, 0)}
                    onTouchEnd={() => engineRef.current?.setTouchMove(0, 0)}
                    className="btn-iron h-12 w-12 rounded-sm text-sm text-[#f5e7cf]"
                  >
                    ◀
                  </button>
                  <button
                    type="button"
                    aria-label="Fly down"
                    onTouchStart={() => engineRef.current?.setTouchMove(0, 1)}
                    onTouchEnd={() => engineRef.current?.setTouchMove(0, 0)}
                    className="btn-iron h-12 w-12 rounded-sm text-sm text-[#f5e7cf]"
                  >
                    ▼
                  </button>
                  <button
                    type="button"
                    aria-label="Fly right"
                    onTouchStart={() => engineRef.current?.setTouchMove(1, 0)}
                    onTouchEnd={() => engineRef.current?.setTouchMove(0, 0)}
                    className="btn-iron h-12 w-12 rounded-sm text-sm text-[#f5e7cf]"
                  >
                    ▶
                  </button>
                </div>

                <button
                  type="button"
                  aria-label="Breathe dragonfire"
                  onTouchStart={() => engineRef.current?.setTouchFire(true)}
                  onTouchEnd={() => engineRef.current?.setTouchFire(false)}
                  className="btn-valyrian font-display h-20 w-24 rounded-sm text-xs font-bold tracking-[0.14em] text-[#fff2d6] uppercase"
                >
                  Fire
                </button>
              </div>
            )}
          </>
        )}

        {/* PAUSED MODAL */}
        {hud.mode === 'paused' && (
          <div className="pointer-events-auto fixed inset-0 flex items-center justify-center bg-black/58 p-4">
            <div className="modal-plate w-full max-w-sm rounded-sm p-8 text-center">
              <h2 className="font-display text-2xl font-bold tracking-[0.2em] text-[#f5e7cf] uppercase">
                Paused
              </h2>
              <div className="mx-auto mt-3 mb-6 h-[1px] w-24 bg-[#d79c4a]/60" />

              <div className="flex flex-col gap-3">
                <button
                  type="button"
                  onClick={handleResume}
                  className="btn-valyrian font-display cursor-pointer rounded-sm py-3 text-sm font-bold tracking-[0.18em] text-[#fff2d6] uppercase"
                >
                  Resume
                </button>
                <button
                  type="button"
                  onClick={handleStart}
                  className="btn-iron font-display cursor-pointer rounded-sm py-3 text-sm font-semibold tracking-[0.16em] text-[#f0dec0] uppercase"
                >
                  Restart
                </button>
                <button
                  type="button"
                  onClick={handleTitle}
                  className="btn-iron font-display cursor-pointer rounded-sm py-3 text-sm font-semibold tracking-[0.16em] text-[#d5be98] uppercase"
                >
                  Title
                </button>
              </div>
            </div>
          </div>
        )}

        {/* VICTORY MODAL */}
        {hud.mode === 'victory' && hud.summary && (
          <div className="pointer-events-auto fixed inset-0 flex items-center justify-center bg-black/62 p-4">
            <div className="modal-plate w-full max-w-md rounded-sm p-8 text-center">
              <h2 className="font-display text-shadow-ember text-3xl font-bold tracking-[0.16em] text-[#ffe29e] uppercase">
                Victory
              </h2>
              <p className="mt-1.5 text-sm tracking-[0.14em] text-[#dfb06d] uppercase">
                Vhagar Falls Into the Gods Eye
              </p>
              <div className="mx-auto my-5 h-[1px] w-32 bg-gradient-to-r from-transparent via-[#d79c4a] to-transparent" />

              <div className="grid grid-cols-2 gap-4 text-center">
                <div className="border border-[#c9954c]/30 bg-black/30 py-3">
                  <div className="text-[11px] tracking-[0.14em] text-[#d0b68a] uppercase">Final Score</div>
                  <div className="font-num mt-1 text-2xl font-bold text-[#fff2d6]">{hud.summary.score}</div>
                </div>
                <div className="border border-[#c9954c]/30 bg-black/30 py-3">
                  <div className="text-[11px] tracking-[0.14em] text-[#d0b68a] uppercase">
                    {hud.summary.isNewBest ? 'New Best' : 'High Score'}
                  </div>
                  <div className="font-num mt-1 text-2xl font-bold text-[#ffd27a]">{hud.summary.highScore}</div>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-center gap-3 text-xs tracking-[0.1em] text-[#d7cab6]">
                <span>Time {formatTime(hud.summary.clearTimeSec)}</span>
                <span aria-hidden="true" className="text-[#d79c4a]">·</span>
                <span>Ships {hud.summary.shipsBurned}</span>
                <span aria-hidden="true" className="text-[#d79c4a]">·</span>
                <span>Damage {hud.summary.damageTaken}</span>
              </div>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <button
                  type="button"
                  data-start="true"
                  onClick={handleStart}
                  className="btn-valyrian font-display flex-1 cursor-pointer rounded-sm py-3 text-sm font-bold tracking-[0.16em] text-[#fff2d6] uppercase whitespace-nowrap"
                >
                  Fly Again
                </button>
                <button
                  type="button"
                  onClick={handleEndless}
                  className="btn-iron font-display flex-1 cursor-pointer rounded-sm py-3 text-sm font-semibold tracking-[0.16em] text-[#f5d59c] uppercase whitespace-nowrap"
                >
                  Endless Mode
                </button>
              </div>
            </div>
          </div>
        )}

        {/* DEFEAT / GAME OVER MODAL */}
        {hud.mode === 'defeat' && hud.summary && (
          <div className="pointer-events-auto fixed inset-0 flex items-center justify-center bg-black/68 p-4">
            <div className="modal-plate w-full max-w-md rounded-sm p-8 text-center">
              <h2 className="font-display text-3xl font-bold tracking-[0.16em] text-[#e0523c] uppercase">
                Fallen
              </h2>
              <p className="mt-1.5 text-sm tracking-[0.14em] text-[#c9b296] uppercase">
                {hud.summary.phase === 'vhagar'
                  ? `Vhagar Endured at ${hud.summary.bossHpPercentLeft}% Vitality`
                  : hud.summary.phase === 'endless'
                    ? 'Claimed Above the Gods Eye'
                    : 'Claimed Above the Stepstones'}
              </p>
              <div className="mx-auto my-5 h-[1px] w-32 bg-gradient-to-r from-transparent via-[#a33024] to-transparent" />

              <div className="grid grid-cols-2 gap-4 text-center">
                <div className="border border-[#c9954c]/30 bg-black/30 py-3">
                  <div className="text-[11px] tracking-[0.14em] text-[#d0b68a] uppercase">Score</div>
                  <div className="font-num mt-1 text-2xl font-bold text-[#fff2d6]">{hud.summary.score}</div>
                </div>
                <div className="border border-[#c9954c]/30 bg-black/30 py-3">
                  <div className="text-[11px] tracking-[0.14em] text-[#d0b68a] uppercase">
                    {hud.summary.isNewBest ? 'New Best' : 'High Score'}
                  </div>
                  <div className="font-num mt-1 text-2xl font-bold text-[#ffd27a]">{hud.summary.highScore}</div>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-center gap-3 text-xs tracking-[0.1em] text-[#d7cab6]">
                <span>Ships {hud.summary.shipsBurned}</span>
                <span aria-hidden="true" className="text-[#d79c4a]">·</span>
                <span>Ballistas {hud.summary.ballistasBurned}</span>
                <span aria-hidden="true" className="text-[#d79c4a]">·</span>
                <span>Time {formatTime(hud.summary.clearTimeSec)}</span>
              </div>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <button
                  type="button"
                  data-start="true"
                  onClick={handleStart}
                  className="btn-valyrian font-display flex-1 cursor-pointer rounded-sm py-3 text-sm font-bold tracking-[0.16em] text-[#fff2d6] uppercase whitespace-nowrap"
                >
                  Fly Again
                </button>
                <button
                  type="button"
                  onClick={handleTitle}
                  className="btn-iron font-display flex-1 cursor-pointer rounded-sm py-3 text-sm font-semibold tracking-[0.16em] text-[#d5be98] uppercase whitespace-nowrap"
                >
                  Title
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
