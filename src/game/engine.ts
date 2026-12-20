import { DragonAudio } from './audio';
import { getCaraxesMawPos, getVhagarMawPos, renderGame } from './renderer';
import {
  circleIntersects,
  clamp,
  computeFireConeHit,
  computeStepstonesDifficulty,
  createInitialVhagar,
  damp,
  formatBossHpLabel,
  lerp,
  pickNextVhagarAttack,
  shouldDropPickup,
  shouldTriggerBossPhase,
  stepStamina,
  updateHighScore,
} from './rules';
import {
  GAME_CONFIG,
  HIGH_SCORE_STORAGE_KEY,
  type BattlePhase,
  type Enemy,
  type FloatingCallout,
  type GameMode,
  type HudSnapshot,
  type Particle,
  type Pickup,
  type PlayerState,
  type Projectile,
  type RunSummary,
  type VhagarState,
} from './types';

export interface MeterDomRefs {
  hpFill: HTMLDivElement | null;
  hpRally: HTMLDivElement | null;
  hpText: HTMLSpanElement | null;
  staminaFill: HTMLDivElement | null;
  staminaRally: HTMLDivElement | null;
  staminaText: HTMLSpanElement | null;
  scoreText: HTMLSpanElement | null;
  highScoreText: HTMLSpanElement | null;
  bossFill: HTMLDivElement | null;
  bossRally: HTMLDivElement | null;
  bossHpText: HTMLSpanElement | null;
  goalText: HTMLSpanElement | null;
}

const PARTICLE_POOL_SIZE = 920;

function readHighScore(): number {
  try {
    const raw = window.localStorage.getItem(HIGH_SCORE_STORAGE_KEY);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 0;
  } catch {
    return 0;
  }
}

function saveHighScore(score: number): void {
  try {
    window.localStorage.setItem(HIGH_SCORE_STORAGE_KEY, String(Math.round(score)));
  } catch {
    // Ignore storage errors
  }
}

export class CaraxesGameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHudChange: (snapshot: HudSnapshot) => void;
  private meterRefs: MeterDomRefs;
  private audio = new DragonAudio();

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private width = 1440;
  private height = 810;
  private waterY = 810 * 0.8;
  private dpr = 1;

  private mode: GameMode = 'title';
  private phase: BattlePhase = 'stepstones';
  private endlessActive = false;
  private endlessWave = 1;
  private nextEndlessBossScore = 0;

  private time = 0;
  private runElapsedSec = 0;
  private scrollX = 0;
  private envMix = 0;
  private targetEnvMix = 0;
  private transitionTimer = 0;
  private phaseBannerTimer = 0;
  private phaseBannerText = '';
  private bossBannerTimer = 0;

  private score = 0;
  private highScore = 0;
  private shipsBurned = 0;
  private ballistasBurned = 0;
  private damageTaken = 0;
  private vhagarDefeatedCount = 0;
  private summary: RunSummary | null = null;

  private hitstopTimer = 0;
  private slowMoTimer = 0;
  private trauma = 0;
  private shakeX = 0;
  private shakeY = 0;
  private lightningTimer = 3.5;
  private lightningFlash = 0;

  private shipSpawnTimer = 1.1;
  private ballistaSpawnTimer = 3.2;
  private ambientTimer = 0;
  private nextEntityId = 1;
  private fireTickSound = 0;

  private player: PlayerState;
  private vhagar: VhagarState;
  private enemies: Enemy[] = [];
  private projectiles: Projectile[] = [];
  private pickups: Pickup[] = [];
  private callouts: FloatingCallout[] = [];
  private particles: Particle[] = [];
  private particleCursor = 0;

  private keys = new Set<string>();
  private pointerDown = false;
  private touchMove = { x: 0, y: 0 };
  private touchFire = false;
  private isTouchDevice = false;

  private resizeObserver: ResizeObserver | null = null;
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundBlur: () => void;
  private boundVisibility: () => void;
  private boundMouseDown: (e: MouseEvent) => void;
  private boundMouseUp: () => void;
  private boundResize: () => void;

  constructor(
    canvas: HTMLCanvasElement,
    onHudChange: (snapshot: HudSnapshot) => void,
    meterRefs: MeterDomRefs,
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context.');
    }
    this.ctx = context;
    this.onHudChange = onHudChange;
    this.meterRefs = meterRefs;
    this.highScore = readHighScore();
    this.isTouchDevice =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window);

    // Allocate zero-GC particle pool upfront
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        kind: 'spark',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 2,
        endSize: 0,
        life: 0,
        maxLife: 1,
        color: '#fff',
        alpha: 1,
        rotation: 0,
        vRot: 0,
      });
    }

    this.player = this.createInitialPlayer();
    this.vhagar = createInitialVhagar(this.width, this.height, 1);

    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundBlur = this.handleFocusLoss.bind(this);
    this.boundVisibility = this.handleVisibilityChange.bind(this);
    this.boundMouseDown = this.handleMouseDown.bind(this);
    this.boundMouseUp = this.handleMouseUp.bind(this);
    this.boundResize = this.updateCanvasSize.bind(this);

    this.updateCanvasSize();
    this.seedAmbientScene();
    this.attachListeners();
    this.syncBodyState();
    this.emitHudSnapshot();
    this.syncMeterDom();

    // Support ?autostart=1 to bypass title screen directly without triggering autoplay audio warnings
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        this.startNewRun(false, false);
      }
    }
  }

  public startLoop(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = clamp(rawDt, 0.001, 0.05);
      this.update(dt);
      this.render();
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.audio.stopLoops();
    this.resizeObserver?.disconnect();
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundBlur);
    window.removeEventListener('resize', this.boundResize);
    window.removeEventListener('mouseup', this.boundMouseUp);
    this.canvas.removeEventListener('mousedown', this.boundMouseDown);
    document.removeEventListener('visibilitychange', this.boundVisibility);
  }

  public setTouchMove(x: number, y: number): void {
    this.touchMove.x = clamp(x, -1, 1);
    this.touchMove.y = clamp(y, -1, 1);
  }

  public setTouchFire(firing: boolean): void {
    if (firing) this.audio.unlock();
    this.touchFire = firing;
  }

  public startNewRun(endless = false, unlockAudio = true): void {
    if (unlockAudio) {
      this.audio.unlock();
    }
    this.clearInputs();

    this.mode = 'playing';
    this.endlessActive = endless;
    this.endlessWave = 1;
    this.phase = endless ? 'endless' : 'stepstones';
    this.targetEnvMix = endless ? 1 : 0;
    this.envMix = endless ? 1 : 0;
    this.transitionTimer = 0;

    this.score = 0;
    this.runElapsedSec = 0;
    this.shipsBurned = 0;
    this.ballistasBurned = 0;
    this.damageTaken = 0;
    this.vhagarDefeatedCount = 0;
    this.nextEndlessBossScore = 650;
    this.summary = null;

    this.hitstopTimer = 0;
    this.slowMoTimer = 0;
    this.trauma = 0;
    this.shipSpawnTimer = 0.8;
    this.ballistaSpawnTimer = 2.8;

    this.enemies = [];
    this.projectiles = [];
    this.pickups = [];
    this.callouts = [];

    this.player = this.createInitialPlayer();
    this.vhagar = createInitialVhagar(this.width, this.height, 1);

    // Clear combat particles while leaving light atmosphere
    for (const p of this.particles) {
      if (p.kind !== 'rain' && p.kind !== 'ash') p.active = false;
    }

    // Immediate opening sightline: two Triarchy ships ahead on the horizon
    this.spawnShip(this.width * 0.68, 2.2);
    this.spawnShip(this.width * 0.94, 3.1);

    this.phaseBannerText = endless ? 'ENDLESS SKIES — THE GODS EYE' : 'THE STEPSTONES';
    this.phaseBannerTimer = 2.4;
    this.bossBannerTimer = 0;

    if (unlockAudio) {
      this.audio.playCaraxesScreech();
    }
    this.syncBodyState();
    this.emitHudSnapshot();
    this.syncMeterDom();
  }

  public enterEndlessMode(): void {
    this.audio.unlock();
    this.clearInputs();
    this.mode = 'playing';
    this.phase = 'endless';
    this.endlessActive = true;
    this.endlessWave = Math.max(1, this.vhagarDefeatedCount + 1);
    this.nextEndlessBossScore = this.score + 650;
    this.targetEnvMix = 1;
    this.envMix = 1;
    this.summary = null;
    this.slowMoTimer = 0;
    this.hitstopTimer = 0;
    this.vhagar = createInitialVhagar(this.width, this.height, this.endlessWave + 1);
    this.player.hp = Math.min(this.player.maxHp, Math.max(this.player.hp, 65));
    this.player.rallyHp = this.player.hp;
    this.player.invulnTimer = 1.2;
    this.shipSpawnTimer = 0.7;
    this.ballistaSpawnTimer = 2.4;
    this.phaseBannerText = 'ENDLESS SKIES — THE GODS EYE';
    this.phaseBannerTimer = 2.4;
    this.audio.playCaraxesScreech();
    this.syncBodyState();
    this.emitHudSnapshot();
    this.syncMeterDom();
  }

  public togglePause(): void {
    if (this.mode === 'playing') {
      this.mode = 'paused';
      this.audio.stopLoops();
      this.clearInputs();
      this.syncBodyState();
      this.emitHudSnapshot();
    } else if (this.mode === 'paused') {
      this.resume();
    }
  }

  public resume(): void {
    if (this.mode !== 'paused') return;
    this.mode = 'playing';
    this.clearInputs();
    this.syncBodyState();
    this.emitHudSnapshot();
  }

  public returnToTitle(): void {
    this.audio.stopLoops();
    this.clearInputs();
    this.mode = 'title';
    this.phase = 'stepstones';
    this.envMix = 0;
    this.targetEnvMix = 0;
    this.summary = null;
    this.phaseBannerTimer = 0;
    this.bossBannerTimer = 0;
    this.player = this.createInitialPlayer();
    this.vhagar = createInitialVhagar(this.width, this.height, 1);
    this.enemies = [];
    this.projectiles = [];
    this.pickups = [];
    this.callouts = [];
    this.seedAmbientScene();
    this.syncBodyState();
    this.emitHudSnapshot();
  }

  public toggleMute(): boolean {
    this.audio.unlock();
    const muted = this.audio.toggleMute();
    this.emitHudSnapshot();
    return muted;
  }

  private createInitialPlayer(): PlayerState {
    return {
      x: Math.max(150, this.width * 0.22),
      y: this.height * 0.42,
      vx: 0,
      vy: 0,
      angle: 0,
      bank: 0,
      hp: GAME_CONFIG.playerMaxHp,
      maxHp: GAME_CONFIG.playerMaxHp,
      rallyHp: GAME_CONFIG.playerMaxHp,
      stamina: GAME_CONFIG.playerMaxStamina,
      maxStamina: GAME_CONFIG.playerMaxStamina,
      rallyStamina: GAME_CONFIG.playerMaxStamina,
      overheated: false,
      firing: false,
      jawOpen: 0,
      neckCurve: 0,
      wingPhase: 0,
      tailPhase: 0,
      invulnTimer: 0,
      hitFlash: 0,
      screechCooldown: 0,
    };
  }

  private seedAmbientScene(): void {
    this.enemies = [];
    this.spawnShip(this.width * 0.34, 99);
    this.spawnShip(this.width * 0.72, 99);
    // Position Caraxes gracefully on the right side for balanced Title composition
    this.player.x = this.width * 0.72;
    this.player.y = this.height * 0.48;
    // Scatter initial rain streaks and ash evenly across viewport so Frame 1 feels atmospheric
    for (let i = 0; i < 38; i++) {
      this.spawnParticle({
        kind: 'rain',
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        vx: -290 - Math.random() * 90,
        vy: 740 + Math.random() * 140,
        size: 1.4,
        endSize: 1.4,
        maxLife: 0.5 + Math.random() * 0.7,
        color: 'rgba(182, 206, 224, 0.45)',
        alpha: 0.28,
      });
    }
    for (let i = 0; i < 20; i++) {
      this.spawnParticle({
        kind: 'ash',
        x: Math.random() * this.width,
        y: Math.random() * this.waterY,
        vx: -48 - Math.random() * 48,
        vy: -12 + Math.random() * 28,
        size: 1.6 + Math.random() * 2,
        endSize: 0.5,
        maxLife: 2 + Math.random() * 2.5,
        color: '#9aa4ad',
        alpha: 0.35,
      });
    }
  }

  private attachListeners(): void {
    window.addEventListener('keydown', this.boundKeyDown, { passive: false });
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundBlur);
    window.addEventListener('resize', this.boundResize);
    window.addEventListener('mouseup', this.boundMouseUp);
    this.canvas.addEventListener('mousedown', this.boundMouseDown);
    document.addEventListener('visibilitychange', this.boundVisibility);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.updateCanvasSize());
      this.resizeObserver.observe(this.canvas.parentElement ?? this.canvas);
    }
  }

  private updateCanvasSize(): void {
    const parent = this.canvas.parentElement;
    const cssW = Math.max(320, parent ? parent.clientWidth : window.innerWidth);
    const cssH = Math.max(320, parent ? parent.clientHeight : window.innerHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);

    // Keep logical height comfortable across viewports while preserving full-bleed aspect
    const aspect = cssW / cssH;
    this.height = cssW < 640 ? 760 : 810;
    this.width = clamp(Math.round(this.height * aspect), 440, 1920);
    this.waterY = this.height * 0.8;

    this.player.x = clamp(this.player.x, 80, this.width - 90);
    this.player.y = clamp(this.player.y, 70, this.waterY - 58);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const code = e.code;
    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    if (code === 'KeyM' && !e.repeat) {
      this.toggleMute();
      return;
    }

    if ((code === 'Escape' || code === 'KeyP') && !e.repeat) {
      if (this.mode === 'playing' || this.mode === 'paused') {
        this.togglePause();
      }
      return;
    }

    if (this.mode === 'title' && (code === 'Enter' || code === 'Space') && !e.repeat) {
      this.startNewRun(false);
      return;
    }

    if ((this.mode === 'victory' || this.mode === 'defeat') && code === 'Enter' && !e.repeat) {
      this.startNewRun(false);
      return;
    }

    if (code === 'KeyR' && !e.repeat && (this.mode === 'playing' || this.mode === 'paused' || this.mode === 'defeat')) {
      this.startNewRun(false);
      return;
    }

    this.audio.unlock();
    this.keys.add(code);
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private handleMouseDown(e: MouseEvent): void {
    if (e.button !== 0) return;
    if (this.mode !== 'playing') return;
    this.audio.unlock();
    this.pointerDown = true;
  }

  private handleMouseUp(): void {
    this.pointerDown = false;
  }

  private handleFocusLoss(): void {
    this.clearInputs();
  }

  private handleVisibilityChange(): void {
    if (document.hidden) {
      this.clearInputs();
      this.audio.stopLoops();
    }
  }

  private clearInputs(): void {
    this.keys.clear();
    this.pointerDown = false;
    this.touchFire = false;
    this.touchMove.x = 0;
    this.touchMove.y = 0;
  }

  private syncBodyState(): void {
    if (typeof document === 'undefined') return;
    document.body.dataset.state =
      this.mode === 'victory' || this.mode === 'defeat' ? 'gameover' : this.mode;
  }

  private emitHudSnapshot(): void {
    this.onHudChange({
      mode: this.mode,
      phase: this.phase,
      score: Math.round(this.score),
      highScore: Math.round(this.highScore),
      bossActive: this.vhagar.active && !this.vhagar.dying,
      bossWave: this.vhagar.waveIndex,
      bossBannerText: 'VHAGAR — QUEEN OF ALL DRAGONS',
      bossBannerVisible: this.bossBannerTimer > 0,
      phaseBannerText: this.phaseBannerText,
      phaseBannerVisible: this.phaseBannerTimer > 0,
      muted: this.audio.isMuted(),
      summary: this.summary,
      endlessActive: this.endlessActive,
      isTouchDevice: this.isTouchDevice,
    });
  }

  private syncMeterDom(): void {
    const p = this.player;
    const refs = this.meterRefs;
    const hpPct = clamp((p.hp / p.maxHp) * 100, 0, 100);
    const hpRallyPct = clamp((p.rallyHp / p.maxHp) * 100, 0, 100);
    const stPct = clamp((p.stamina / p.maxStamina) * 100, 0, 100);
    const stRallyPct = clamp((p.rallyStamina / p.maxStamina) * 100, 0, 100);

    if (refs.hpFill) refs.hpFill.style.transform = `scaleX(${(hpPct / 100).toFixed(4)})`;
    if (refs.hpRally) refs.hpRally.style.transform = `scaleX(${(hpRallyPct / 100).toFixed(4)})`;
    if (refs.hpText) refs.hpText.textContent = `${Math.round(p.hp)}`;

    if (refs.staminaFill) {
      refs.staminaFill.style.transform = `scaleX(${(stPct / 100).toFixed(4)})`;
      refs.staminaFill.style.filter = p.overheated ? 'saturate(0.35) brightness(0.85)' : 'none';
    }
    if (refs.staminaRally) {
      refs.staminaRally.style.transform = `scaleX(${(stRallyPct / 100).toFixed(4)})`;
    }
    if (refs.staminaText) {
      refs.staminaText.textContent = p.overheated ? 'COOL' : `${Math.round(p.stamina)}`;
    }

    if (refs.scoreText) refs.scoreText.textContent = `${Math.round(this.score)}`;
    if (refs.highScoreText) refs.highScoreText.textContent = `${Math.round(this.highScore)}`;
    if (refs.goalText) {
      if (this.phase === 'stepstones') {
        refs.goalText.textContent = `${Math.min(GAME_CONFIG.bossTriggerScore, Math.round(this.score))} / ${GAME_CONFIG.bossTriggerScore} to Gods Eye`;
      } else if (this.phase === 'transition') {
        refs.goalText.textContent = 'Approaching Gods Eye...';
      } else if (this.phase === 'vhagar') {
        refs.goalText.textContent = 'Slay the Queen of Dragons';
      } else {
        refs.goalText.textContent = `Endless · Vhagar at ${this.nextEndlessBossScore}`;
      }
    }

    if (this.vhagar.active && !this.vhagar.dying) {
      const bPct = clamp((this.vhagar.hp / this.vhagar.maxHp) * 100, 0, 100);
      const bRallyPct = clamp((this.vhagar.rallyHp / this.vhagar.maxHp) * 100, 0, 100);
      if (refs.bossFill) refs.bossFill.style.transform = `scaleX(${(bPct / 100).toFixed(4)})`;
      if (refs.bossRally) refs.bossRally.style.transform = `scaleX(${(bRallyPct / 100).toFixed(4)})`;
      if (refs.bossHpText) refs.bossHpText.textContent = formatBossHpLabel(this.vhagar.hp, this.vhagar.maxHp);
    }
  }

  private update(dt: number): void {
    this.time += dt;

    // Camera trauma decay ticks in real time even during hitstop
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    const shakeMag = this.trauma * this.trauma * 24;
    this.shakeX = (Math.random() * 2 - 1) * shakeMag;
    this.shakeY = (Math.random() * 2 - 1) * shakeMag;

    if (this.mode === 'paused') {
      return;
    }

    // Banner countdowns
    let hudDirty = false;
    if (this.phaseBannerTimer > 0) {
      this.phaseBannerTimer = Math.max(0, this.phaseBannerTimer - dt);
      if (this.phaseBannerTimer === 0) hudDirty = true;
    }
    if (this.bossBannerTimer > 0) {
      this.bossBannerTimer = Math.max(0, this.bossBannerTimer - dt);
      if (this.bossBannerTimer === 0) hudDirty = true;
    }

    // Hitstop freezes simulation physics briefly on massive hits
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.player.hitFlash = Math.max(0, this.player.hitFlash - dt);
      this.vhagar.hitFlash = Math.max(0, this.vhagar.hitFlash - dt);
      return;
    }

    const timeScale = this.slowMoTimer > 0 ? 0.34 : 1;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - dt);
    }
    const simDt = dt * timeScale;

    // Scroll world & smoothly interpolate sky environment
    const scrollSpeed = this.mode === 'title' ? 85 : this.phase === 'vhagar' ? 115 : 155;
    this.scrollX += scrollSpeed * simDt;
    this.envMix = damp(this.envMix, this.targetEnvMix, 0.9, simDt);

    // Storm lightning flickers during Stepstones phase
    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 2.8);
    if (this.envMix < 0.55) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningFlash = 0.85 + Math.random() * 0.25;
        this.lightningTimer = 4.2 + Math.random() * 5.2;
      }
    }

    // Ambient atmosphere particles (rain in Stepstones, glowing ash/embers at Gods Eye)
    this.updateAtmosphere(simDt);

    if (this.mode === 'title') {
      this.updateTitleShowcase(simDt);
      this.updateParticles(simDt);
      return;
    }

    if (this.mode === 'victory' || this.mode === 'defeat') {
      this.updateParticles(simDt);
      this.updateCallouts(simDt);
      this.audio.stopLoops();
      return;
    }

    this.runElapsedSec += dt;

    // Player flight & dragonfire
    this.updatePlayer(simDt, dt);

    // Phase progression
    if (shouldTriggerBossPhase(this.score, this.phase, this.endlessActive)) {
      this.beginGodsEyeTransition();
      hudDirty = true;
    } else if (this.phase === 'transition') {
      this.transitionTimer -= simDt;
      if (this.transitionTimer <= 0) {
        this.spawnVhagarBoss(1);
        hudDirty = true;
      }
    } else if (this.phase === 'endless' && !this.vhagar.active && this.score >= this.nextEndlessBossScore) {
      this.endlessWave += 1;
      this.spawnVhagarBoss(this.endlessWave);
      hudDirty = true;
    }

    // Spawn Stepstones enemies (and endless skies enemies while Vhagar isn't active)
    if (this.phase === 'stepstones' || (this.phase === 'endless' && !this.vhagar.active)) {
      this.updateSpawners(simDt);
    }

    this.updateEnemies(simDt);
    if (this.vhagar.active) {
      const changed = this.updateVhagar(simDt, dt);
      if (changed) hudDirty = true;
    }
    this.updateProjectiles(simDt);
    this.updatePickups(simDt);
    this.updateParticles(simDt);
    this.updateCallouts(simDt);

    // Keep trailing rally bars smoothly chasing live values
    this.player.rallyHp = damp(this.player.rallyHp, this.player.hp, 4.2, dt);
    this.player.rallyStamina = damp(this.player.rallyStamina, this.player.stamina, 5.5, dt);
    this.vhagar.rallyHp = damp(this.vhagar.rallyHp, this.vhagar.hp, 3.6, dt);

    // Update high score live in memory
    if (this.score > this.highScore) {
      this.highScore = Math.round(this.score);
    }

    this.syncMeterDom();
    if (hudDirty) {
      this.emitHudSnapshot();
    }
  }

  private updateTitleShowcase(dt: number): void {
    const p = this.player;
    p.x = this.width * 0.7 + Math.sin(this.time * 0.55) * 44;
    p.y = this.height * 0.48 + Math.sin(this.time * 1.1) * 26;
    p.angle = Math.cos(this.time * 1.1) * 0.1;
    p.bank = Math.cos(this.time * 1.1) * 0.35;
    p.neckCurve = Math.sin(this.time * 1.3) * 0.3;
    p.wingPhase += dt * 4.4;
    p.tailPhase += dt * 6.2;
    p.jawOpen = 0.08 + Math.max(0, Math.sin(this.time * 0.9 - 0.5)) * 0.12;

    for (const enemy of this.enemies) {
      enemy.x -= 42 * dt;
      enemy.y = enemy.baseY + Math.sin(this.time * 2.1 + enemy.bobPhase) * 5;
      if (enemy.x < -120) {
        enemy.x = this.width + 130;
      }
    }
  }

  private updateAtmosphere(dt: number): void {
    this.ambientTimer += dt;
    if (this.envMix < 0.75 && this.ambientTimer > 0.03) {
      this.ambientTimer = 0;
      // Diagonal driving storm rain
      for (let i = 0; i < 2; i++) {
        this.spawnParticle({
          kind: 'rain',
          x: Math.random() * (this.width + 240),
          y: -20,
          vx: -290 - Math.random() * 90,
          vy: 740 + Math.random() * 140,
          size: 1.4,
          endSize: 1.4,
          maxLife: 1.15,
          color: 'rgba(182, 206, 224, 0.45)',
          alpha: 0.34 * (1 - this.envMix),
        });
      }
    }

    if (Math.random() < (0.28 + this.envMix * 0.55) * (dt * 60)) {
      this.spawnParticle({
        kind: 'ash',
        x: this.width + 18,
        y: Math.random() * (this.waterY - 20),
        vx: -48 - Math.random() * 68,
        vy: -14 + Math.random() * 34,
        size: 1.8 + Math.random() * 2.6,
        endSize: 0.6,
        maxLife: 3.4 + Math.random() * 2.2,
        color: this.envMix > 0.4 ? (Math.random() > 0.45 ? '#ff9d3b' : '#c83424') : '#8d969c',
        alpha: 0.45 + this.envMix * 0.35,
      });
    }
  }

  private updatePlayer(simDt: number, realDt: number): void {
    const p = this.player;
    p.invulnTimer = Math.max(0, p.invulnTimer - realDt);
    p.hitFlash = Math.max(0, p.hitFlash - realDt);
    p.screechCooldown = Math.max(0, p.screechCooldown - realDt);

    let ix = this.touchMove.x;
    let iy = this.touchMove.y;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ix -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ix += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) iy -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) iy += 1;

    const len = Math.hypot(ix, iy);
    if (len > 1) {
      ix /= len;
      iy /= len;
    }

    const maxSpeedX = 420;
    const maxSpeedY = 390;
    const accel = 2150;
    const drag = 5.4;

    if (len > 0.01) {
      p.vx += ix * accel * simDt;
      p.vy += iy * accel * simDt;
    } else {
      p.vx = damp(p.vx, 0, drag, simDt);
      p.vy = damp(p.vy, 0, drag, simDt);
    }

    p.vx = clamp(p.vx, -maxSpeedX, maxSpeedX);
    p.vy = clamp(p.vy, -maxSpeedY, maxSpeedY);

    p.x += p.vx * simDt;
    p.y += p.vy * simDt;

    // Gentle viewport bounds keeping Caraxes above the churning sea
    const marginX = 76;
    const topMargin = 86;
    const bottomMargin = this.waterY - 52;
    p.x = clamp(p.x, marginX, this.width - marginX - 30);
    p.y = clamp(p.y, topMargin, bottomMargin);

    // Smooth banking, angle, and serpentine neck curve following velocity
    const targetAngle = clamp(p.vy / 640 + (p.vx > 80 ? 0.02 : p.vx < -80 ? -0.02 : 0), -0.46, 0.54);
    const targetBank = clamp(p.vy / 380, -1, 1);
    const targetNeck = clamp(p.vy / 340, -1, 1);

    p.angle = damp(p.angle, targetAngle, 9.5, simDt);
    p.bank = damp(p.bank, targetBank, 8, simDt);
    p.neckCurve = damp(p.neckCurve, targetNeck, 7.2, simDt);

    // Faster wingbeats when climbing
    const flapSpeed = iy < -0.2 ? 9.8 : iy > 0.2 ? 4.4 : 6.4;
    p.wingPhase += simDt * flapSpeed;
    p.tailPhase += simDt * 8.4;

    // Dragonfire breath + stamina mechanics
    const wantsFire = this.keys.has('Space') || this.pointerDown || this.touchFire;
    const wasFiring = p.firing;
    const stam = stepStamina(p.stamina, p.maxStamina, p.overheated, wantsFire, simDt);
    p.stamina = stam.stamina;
    p.overheated = stam.overheated;
    p.firing = stam.firing;

    p.jawOpen = damp(p.jawOpen, p.firing ? 1 : 0, 14, simDt);
    this.audio.setPlayerFire(p.firing, clamp(p.stamina / 40, 0.45, 1));

    if (p.firing) {
      if (!wasFiring && p.screechCooldown <= 0) {
        this.audio.playCaraxesScreech();
        p.screechCooldown = 5.5;
      }
      this.trauma = Math.max(this.trauma, 0.16);
      this.emitCaraxesFire(simDt);
      this.applyCaraxesFireDamage(simDt);
    }
  }

  private emitCaraxesFire(dt: number): void {
    const maw = getCaraxesMawPos(this.player);
    const aimAngle = this.player.angle + clamp(this.player.neckCurve * 0.24, -0.24, 0.3);
    const count = Math.max(2, Math.round(dt * 185));

    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 0.34;
      const a = aimAngle + spread;
      const speed = 560 + Math.random() * 260;
      this.spawnParticle({
        kind: 'fire',
        x: maw.x + (Math.random() - 0.5) * 8,
        y: maw.y + (Math.random() - 0.5) * 8,
        vx: Math.cos(a) * speed + this.player.vx * 0.22,
        vy: Math.sin(a) * speed + this.player.vy * 0.2,
        size: 11 + Math.random() * 9,
        endSize: 38 + Math.random() * 18,
        maxLife: 0.42 + Math.random() * 0.18,
        color: '#ff9628',
        alpha: 0.88,
      });
    }

    // Occasional billowing soot smoke & gold sparks
    if (Math.random() < 0.65) {
      const a = aimAngle + (Math.random() - 0.5) * 0.42;
      this.spawnParticle({
        kind: 'smoke',
        x: maw.x + Math.cos(a) * 140,
        y: maw.y + Math.sin(a) * 140,
        vx: Math.cos(a) * 120 - 40,
        vy: Math.sin(a) * 60 - 70,
        size: 16,
        endSize: 48,
        maxLife: 0.72,
        color: '#2d1c16',
        alpha: 0.34,
      });
    }
    if (Math.random() < 0.7) {
      const a = aimAngle + (Math.random() - 0.5) * 0.5;
      this.spawnParticle({
        kind: 'spark',
        x: maw.x,
        y: maw.y,
        vx: Math.cos(a) * (480 + Math.random() * 280),
        vy: Math.sin(a) * (480 + Math.random() * 280),
        size: 3.2,
        endSize: 0.5,
        maxLife: 0.35 + Math.random() * 0.2,
        color: '#ffe88a',
        alpha: 0.95,
      });
    }

    this.fireTickSound += dt;
    if (this.fireTickSound > 0.18) {
      this.fireTickSound = 0;
    }
  }

  private applyCaraxesFireDamage(dt: number): void {
    const maw = getCaraxesMawPos(this.player);
    const aimAngle = this.player.angle + clamp(this.player.neckCurve * 0.24, -0.24, 0.3);
    const range = 410;
    const halfSpread = 0.28;
    const dps = 185;

    // Damage Triarchy ships & cliffside ballistas
    for (const enemy of this.enemies) {
      if (enemy.dying) continue;
      const targetY = enemy.kind === 'ship' ? enemy.y - 24 : enemy.y - 10;
      const hitRadius = enemy.kind === 'ship' ? 62 : 44;
      if (computeFireConeHit(maw.x, maw.y, aimAngle, range, halfSpread, enemy.x, targetY, hitRadius)) {
        enemy.hp -= dps * dt;
        enemy.hitFlash = 0.08;
        enemy.burnLevel = clamp(1 - enemy.hp / enemy.maxHp, 0.25, 1);

        if (Math.random() < 0.45) {
          this.spawnParticle({
            kind: 'spark',
            x: enemy.x + (Math.random() - 0.5) * 44,
            y: targetY + (Math.random() - 0.5) * 28,
            vx: (Math.random() - 0.5) * 140,
            vy: -90 - Math.random() * 120,
            size: 3.4,
            endSize: 0.4,
            maxLife: 0.4,
            color: '#ffd068',
            alpha: 0.95,
          });
        }

        if (enemy.hp <= 0) {
          this.killEnemy(enemy);
        }
      }
    }

    // Damage Vhagar!
    if (this.vhagar.active && !this.vhagar.dying) {
      const hit =
        computeFireConeHit(maw.x, maw.y, aimAngle, range, halfSpread, this.vhagar.x - 10, this.vhagar.y, 118) ||
        computeFireConeHit(maw.x, maw.y, aimAngle, range, halfSpread, this.vhagar.x - 115, this.vhagar.y - 20, 62);
      if (hit) {
        this.vhagar.hp -= dps * 1.12 * dt;
        this.vhagar.hitFlash = 0.06;
        if (Math.random() < 0.65) {
          this.spawnParticle({
            kind: 'spark',
            x: this.vhagar.x - 50 + (Math.random() - 0.5) * 90,
            y: this.vhagar.y + (Math.random() - 0.5) * 70,
            vx: (Math.random() - 0.5) * 190,
            vy: -60 - Math.random() * 120,
            size: 4,
            endSize: 0.5,
            maxLife: 0.38,
            color: '#ffe07a',
            alpha: 0.95,
          });
        }
        if (this.vhagar.hp <= 0) {
          this.beginVhagarDeath();
        }
      }
    }

    // Melt incoming wooden flaming arrows in midair (rewarding skilled defense!)
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i];
      if (proj.kind !== 'arrow') continue;
      if (computeFireConeHit(maw.x, maw.y, aimAngle, range * 0.85, halfSpread, proj.x, proj.y, 16)) {
        this.spawnBurst(proj.x, proj.y, 4, '#ffae38', 110);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private killEnemy(enemy: Enemy): void {
    enemy.dying = true;
    enemy.dyingTimer = 0.85;
    enemy.burnLevel = 1;
    if (!enemy.scored) {
      enemy.scored = true;
      const pts = enemy.kind === 'ship' ? GAME_CONFIG.shipScore : GAME_CONFIG.ballistaScore;
      this.score += pts;
      if (enemy.kind === 'ship') this.shipsBurned += 1;
      else this.ballistasBurned += 1;

      this.callouts.push({
        x: enemy.x,
        y: enemy.y - 46,
        vy: -54,
        text: `+${pts}`,
        color: '#ffd26a',
        life: 0.95,
        maxLife: 0.95,
        size: 26,
      });

      // Occasional health pickup drop
      if (shouldDropPickup(Math.random, this.player.hp / this.player.maxHp)) {
        this.pickups.push({
          id: this.nextEntityId++,
          x: enemy.x,
          y: Math.min(enemy.y - 36, this.waterY - 64),
          vy: -125,
          healAmount: GAME_CONFIG.pickupHealAmount,
          bobPhase: Math.random() * Math.PI * 2,
          life: 12,
        });
      }
    }

    this.trauma = Math.min(1, this.trauma + 0.48);
    this.hitstopTimer = 0.04;
    this.audio.playExplosion(enemy.kind === 'ship' ? 1.0 : 1.15);

    // Explosion fireball + flying timber splinters
    for (let i = 0; i < 20; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 70 + Math.random() * 220;
      this.spawnParticle({
        kind: i % 3 === 0 ? 'smoke' : 'fire',
        x: enemy.x + (Math.random() - 0.5) * 44,
        y: enemy.y - 18 + (Math.random() - 0.5) * 28,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 95,
        size: 14 + Math.random() * 14,
        endSize: 40 + Math.random() * 20,
        maxLife: 0.65 + Math.random() * 0.35,
        color: i % 3 === 0 ? '#2b1b15' : '#ff8e28',
        alpha: i % 3 === 0 ? 0.55 : 0.95,
      });
    }
    for (let i = 0; i < 12; i++) {
      this.spawnParticle({
        kind: 'splinter',
        x: enemy.x + (Math.random() - 0.5) * 40,
        y: enemy.y - 12,
        vx: (Math.random() - 0.5) * 280,
        vy: -150 - Math.random() * 220,
        size: 8 + Math.random() * 8,
        endSize: 4,
        maxLife: 1.05,
        color: i % 2 === 0 ? '#5c351e' : '#361e11',
        alpha: 0.95,
        rotation: Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 14,
      });
    }
  }

  private beginGodsEyeTransition(): void {
    this.phase = 'transition';
    this.targetEnvMix = 1;
    this.transitionTimer = 2.9;
    this.phaseBannerText = 'THE GODS EYE — SUNSET';
    this.phaseBannerTimer = 2.7;
    this.audio.playVhagarRoar(1.7);
    this.trauma = Math.min(1, this.trauma + 0.35);

    // Clear active Stepstones fleet smoothly
    for (const enemy of this.enemies) {
      if (!enemy.dying) {
        enemy.dying = true;
        enemy.dyingTimer = 0.85;
      }
    }
    this.projectiles = this.projectiles.filter((p) => p.kind === 'ember');
  }

  private spawnVhagarBoss(waveIndex: number): void {
    this.phase = this.endlessActive ? 'endless' : 'vhagar';
    this.vhagar = createInitialVhagar(this.width, this.height, waveIndex);
    this.vhagar.active = true;
    this.vhagar.x = this.width + 240;
    this.vhagar.targetX = this.width * 0.77;
    this.vhagar.targetY = this.height * 0.36;
    this.bossBannerTimer = 3.2;
    this.audio.playVhagarRoar(1.9);
    this.trauma = Math.min(1, this.trauma + 0.5);
  }

  private updateSpawners(dt: number): void {
    const diff = computeStepstonesDifficulty(this.score, this.runElapsedSec, this.endlessWave);
    const livingCount = this.enemies.filter((e) => !e.dying).length;

    this.shipSpawnTimer -= dt;
    if (this.shipSpawnTimer <= 0 && livingCount < diff.maxConcurrentEnemies) {
      this.spawnShip(this.width + 110);
      this.shipSpawnTimer = diff.shipSpawnInterval * (0.85 + Math.random() * 0.35);
    }

    this.ballistaSpawnTimer -= dt;
    if (this.ballistaSpawnTimer <= 0 && livingCount < diff.maxConcurrentEnemies) {
      this.spawnBallista(this.width + 110);
      this.ballistaSpawnTimer = diff.ballistaSpawnInterval * (0.85 + Math.random() * 0.35);
    }
  }

  private spawnShip(x: number, initialDelay?: number): void {
    const tints = ['#7f2a22', '#6e4c2e', '#5d262b', '#864228'];
    const baseY = this.waterY - 4 + (Math.random() - 0.5) * 14;
    this.enemies.push({
      id: this.nextEntityId++,
      kind: 'ship',
      x,
      y: baseY,
      baseY,
      vx: -72 - Math.random() * 28,
      width: 112,
      height: 82,
      hp: 82,
      maxHp: 82,
      burnLevel: 0,
      hitFlash: 0,
      attackTimer: initialDelay ?? 1.45 + Math.random() * 1.1,
      aimAngle: -Math.PI * 0.72,
      telegraphTimer: 0,
      hasFiredInTelegraph: false,
      bobPhase: Math.random() * Math.PI * 2,
      dying: false,
      dyingTimer: 0.85,
      scored: false,
      sailTint: tints[Math.floor(Math.random() * tints.length)],
    });
  }

  private spawnBallista(x: number): void {
    const cliffY = this.waterY - 82 - Math.random() * 68;
    this.enemies.push({
      id: this.nextEntityId++,
      kind: 'ballista',
      x,
      y: cliffY,
      baseY: cliffY,
      vx: -54,
      width: 78,
      height: 92,
      hp: 105,
      maxHp: 105,
      burnLevel: 0,
      hitFlash: 0,
      attackTimer: 1.7 + Math.random() * 0.9,
      aimAngle: Math.PI,
      telegraphTimer: 0,
      hasFiredInTelegraph: false,
      bobPhase: 0,
      dying: false,
      dyingTimer: 0.85,
      scored: false,
      sailTint: '',
    });
  }

  private updateEnemies(dt: number): void {
    const diff = computeStepstonesDifficulty(this.score, this.runElapsedSec, this.endlessWave);

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.hitFlash = Math.max(0, e.hitFlash - dt);

      if (e.dying) {
        e.dyingTimer -= dt;
        e.x += e.vx * 0.35 * dt;
        if (Math.random() < 0.35) {
          this.spawnParticle({
            kind: 'smoke',
            x: e.x + (Math.random() - 0.5) * 32,
            y: e.y - 16,
            vx: -20,
            vy: -75,
            size: 10,
            endSize: 32,
            maxLife: 0.65,
            color: '#291c18',
            alpha: 0.5,
          });
        }
        if (e.dyingTimer <= 0) {
          this.enemies.splice(i, 1);
        }
        continue;
      }

      e.x += e.vx * dt;
      if (e.kind === 'ship') {
        e.y = e.baseY + Math.sin(this.time * 2.2 + e.bobPhase) * 5;
      }

      // Only shoot when comfortably inside the screen
      if (e.x > 60 && e.x < this.width - 40) {
        if (e.telegraphTimer > 0) {
          e.telegraphTimer -= dt;
          if (e.kind === 'ballista') {
            const targetAngle = Math.atan2(this.player.y - (e.y - 12), this.player.x - e.x);
            e.aimAngle = damp(e.aimAngle, targetAngle, 5.2, dt);
          }
          if (e.telegraphTimer <= 0 && !e.hasFiredInTelegraph) {
            e.hasFiredInTelegraph = true;
            if (e.kind === 'ship') {
              this.fireArrowVolley(e, diff.arrowVolleyCount, diff.projectileSpeedScale);
            } else {
              this.fireBallistaBolt(e, diff.projectileSpeedScale);
            }
            e.attackTimer = e.kind === 'ship' ? 2.5 + Math.random() * 1.1 : 3.1 + Math.random() * 0.9;
          }
        } else {
          e.attackTimer -= dt;
          if (e.attackTimer <= 0) {
            e.telegraphTimer = e.kind === 'ship' ? 0.52 : 0.72;
            e.hasFiredInTelegraph = false;
            if (e.kind === 'ballista') {
              e.aimAngle = Math.atan2(this.player.y - (e.y - 12), this.player.x - e.x);
            }
          }
        }
      }

      if (e.x < -160) {
        this.enemies.splice(i, 1);
      }
    }
  }

  private fireArrowVolley(ship: Enemy, count: number, speedScale: number): void {
    this.audio.playArrowVolley();
    const baseAngle = Math.atan2(this.player.y - (ship.y - 24), this.player.x - ship.x);
    for (let i = 0; i < count; i++) {
      const spread = (i - (count - 1) / 2) * 0.14;
      const a = baseAngle + spread;
      const speed = 350 * speedScale;
      this.projectiles.push({
        id: this.nextEntityId++,
        kind: 'arrow',
        x: ship.x,
        y: ship.y - 26,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        radius: 9,
        damage: 11,
        angle: a,
        life: 3.6,
        maxLife: 3.6,
        hitPlayer: false,
      });
    }
  }

  private fireBallistaBolt(ballista: Enemy, speedScale: number): void {
    this.audio.playBallistaTwang();
    const speed = 560 * speedScale;
    this.projectiles.push({
      id: this.nextEntityId++,
      kind: 'bolt',
      x: ballista.x + Math.cos(ballista.aimAngle) * 28,
      y: ballista.y - 12 + Math.sin(ballista.aimAngle) * 28,
      vx: Math.cos(ballista.aimAngle) * speed,
      vy: Math.sin(ballista.aimAngle) * speed,
      radius: 13,
      damage: 20,
      angle: ballista.aimAngle,
      life: 3.2,
      maxLife: 3.2,
      hitPlayer: false,
    });
  }

  private beginVhagarDeath(): void {
    if (this.vhagar.dying) return;
    this.vhagar.dying = true;
    this.vhagar.hp = 0;
    this.vhagar.dyingTimer = 2.3;
    this.vhagar.breathActive = false;
    this.audio.setVhagarFire(false);
    this.audio.playVhagarRoar(2.2);
    this.audio.playExplosion(1.6);

    this.slowMoTimer = 1.65;
    this.hitstopTimer = 0.08;
    this.trauma = 1.0;

    // Clear enemy projectiles so victory feels heroic
    this.projectiles = [];
    this.vhagarDefeatedCount += 1;

    const bonus = GAME_CONFIG.vhagarDefeatBonus;
    this.score += bonus;
    this.callouts.push({
      x: this.vhagar.x - 20,
      y: this.vhagar.y - 80,
      vy: -36,
      text: `VHAGAR FALLS  +${bonus}`,
      color: '#ffe07d',
      life: 2.0,
      maxLife: 2.0,
      size: 36,
    });
    this.emitHudSnapshot();
  }

  private updateVhagar(simDt: number, realDt: number): boolean {
    const v = this.vhagar;
    v.hitFlash = Math.max(0, v.hitFlash - realDt);
    v.tailPhase += simDt * 3.8;

    // Dying plummet into the Gods Eye lake
    if (v.dying) {
      v.dyingTimer -= realDt;
      v.x -= 48 * realDt;
      v.y += (155 + (2.3 - v.dyingTimer) * 140) * realDt;
      v.wingPhase += simDt * 1.4;
      this.trauma = Math.max(this.trauma, 0.35);

      if (Math.random() < 0.72) {
        this.spawnParticle({
          kind: Math.random() > 0.35 ? 'fire' : 'smoke',
          x: v.x + (Math.random() - 0.5) * 180,
          y: v.y + (Math.random() - 0.5) * 90,
          vx: (Math.random() - 0.5) * 90,
          vy: -80 - Math.random() * 140,
          size: 20 + Math.random() * 22,
          endSize: 64,
          maxLife: 0.75,
          color: '#2c1814',
          alpha: 0.85,
        });
      }

      if (!v.splashed && v.y >= this.waterY - 12) {
        v.splashed = true;
        this.audio.playSplash();
        this.trauma = 1.0;
        // Colossal lake splash plumes
        for (let i = 0; i < 65; i++) {
          const spread = (Math.random() - 0.5) * 440;
          this.spawnParticle({
            kind: 'splash',
            x: v.x + spread * 0.45,
            y: this.waterY + 4,
            vx: spread * 0.9,
            vy: -240 - Math.random() * 440,
            size: 12 + Math.random() * 20,
            endSize: 38 + Math.random() * 22,
            maxLife: 1.05 + Math.random() * 0.55,
            color: i % 3 === 0 ? '#ffd2a0' : '#d8dce6',
            alpha: 0.78,
          });
        }
      }

      if (v.dyingTimer <= 0) {
        v.active = false;
        this.audio.setVhagarFire(false);
        if (this.endlessActive) {
          this.nextEndlessBossScore = this.score + 750;
          this.phaseBannerText = 'ENDLESS SKIES CONTINUE';
          this.phaseBannerTimer = 2.4;
          return true;
        } else {
          this.finishRun('victory');
          return true;
        }
      }
      return false;
    }

    // Slow, powerful ancient wingbeats
    const wingSpeed = v.attack === 'tempest' && v.subPhase === 'active' ? 6.5 : 2.6;
    v.wingPhase += simDt * wingSpeed;

    // Gentle hover drift when idle
    if (v.attack === 'idle') {
      v.breathActive = false;
      this.audio.setVhagarFire(false);
      v.throatGlow = damp(v.throatGlow, 0, 5, simDt);
      v.jawOpen = damp(v.jawOpen, 0.08, 6, simDt);

      const hoverY = this.height * 0.36 + Math.sin(this.time * 0.9) * 115;
      const hoverX = this.width * 0.76 + Math.cos(this.time * 0.55) * 42;
      v.x = damp(v.x, hoverX, 2.4, simDt);
      v.y = damp(v.y, clamp(hoverY, 175, this.waterY - 170), 2.2, simDt);

      v.attackCooldown -= simDt;
      if (v.attackCooldown <= 0 && v.x < this.width - 80) {
        const chosen = pickNextVhagarAttack(v.lastAttack, v.hp / v.maxHp);
        v.attack = chosen;
        v.lastAttack = chosen;
        v.subPhase = 'windup';
        v.phaseTimer = chosen === 'inferno' ? 0.95 : chosen === 'lunge' ? 0.8 : 0.72;
        if (chosen === 'lunge') {
          this.audio.playVhagarRoar(1.1);
        } else if (chosen === 'inferno') {
          this.audio.playVhagarRoar(0.95);
        }
      }
    } else if (v.attack === 'inferno') {
      // Attack 1: Inferno Sweep — throat glows orange, wide roaring torrent across half the screen
      v.phaseTimer -= simDt;
      const desiredY = clamp(this.player.y + 8, 175, this.waterY - 175);
      if (v.subPhase === 'windup') {
        v.y = damp(v.y, desiredY, 2.4, simDt);
        v.throatGlow = damp(v.throatGlow, 1.0, 6, simDt);
        v.jawOpen = damp(v.jawOpen, 0.55, 6, simDt);
        v.fireAngle = Math.PI;
        if (v.phaseTimer <= 0) {
          v.subPhase = 'active';
          v.phaseTimer = 1.65;
          v.breathActive = true;
          this.audio.setVhagarFire(true);
        }
      } else if (v.subPhase === 'active') {
        v.jawOpen = damp(v.jawOpen, 1.0, 10, simDt);
        v.throatGlow = 0.88 + Math.sin(this.time * 28) * 0.12;
        // Sweep beam gracefully up and down across half the sky
        v.fireAngle = Math.PI + Math.sin((1.65 - v.phaseTimer) * 2.1 - 0.8) * 0.24;
        this.trauma = Math.max(this.trauma, 0.28);
        this.emitVhagarInferno(simDt);

        if (v.phaseTimer <= 0) {
          v.subPhase = 'recover';
          v.phaseTimer = 0.65;
          v.breathActive = false;
          this.audio.setVhagarFire(false);
        }
      } else {
        v.throatGlow = damp(v.throatGlow, 0, 4, simDt);
        v.jawOpen = damp(v.jawOpen, 0, 5, simDt);
        if (v.phaseTimer <= 0) {
          v.attack = 'idle';
          v.attackCooldown = 1.75;
        }
      }
    } else if (v.attack === 'lunge') {
      // Attack 2: Colossus Lunge — pull back with roar, charge horizontally with snapping jaws
      v.phaseTimer -= simDt;
      if (v.subPhase === 'windup') {
        v.x = damp(v.x, Math.min(this.width - 90, this.width * 0.86), 4.5, simDt);
        v.y = damp(v.y, clamp(this.player.y, 170, this.waterY - 165), 3.4, simDt);
        v.jawOpen = damp(v.jawOpen, 0.9, 9, simDt);
        if (v.phaseTimer <= 0) {
          v.subPhase = 'active';
          v.phaseTimer = 0.78;
          this.trauma = Math.max(this.trauma, 0.42);
        }
      } else if (v.subPhase === 'active') {
        v.x -= 920 * simDt;
        v.jawOpen = 0.4 + Math.abs(Math.sin(this.time * 24)) * 0.6;
        // Contact bite damage check
        if (circleIntersects(this.player.x, this.player.y, 34, v.x - 105, v.y - 12, 74)) {
          this.damagePlayer(26);
        }
        if (v.phaseTimer <= 0 || v.x < -120) {
          v.subPhase = 'recover';
          v.phaseTimer = 0.9;
          v.x = this.width + 200;
        }
      } else {
        v.x = damp(v.x, this.width * 0.77, 4.2, simDt);
        v.jawOpen = damp(v.jawOpen, 0, 5, simDt);
        if (v.phaseTimer <= 0) {
          v.attack = 'idle';
          v.attackCooldown = 1.65;
        }
      }
    } else if (v.attack === 'tempest') {
      // Attack 3: Wing Tempest — heavy wingbeat sends shockwave + falling ember barrage
      v.phaseTimer -= simDt;
      if (v.subPhase === 'windup') {
        v.y = damp(v.y, this.height * 0.34, 2.8, simDt);
        if (v.phaseTimer <= 0) {
          v.subPhase = 'active';
          v.phaseTimer = 0.85;
          this.audio.playWingTempest();
          this.trauma = Math.max(this.trauma, 0.52);

          // Expanding shockwave ring burst
          this.spawnParticle({
            kind: 'ring',
            x: v.x - 40,
            y: v.y,
            vx: 0,
            vy: 0,
            size: 65,
            endSize: 440,
            maxLife: 0.72,
            color: 'rgba(255, 224, 152, 0.9)',
            alpha: 0.88,
          });

          // Traveling air shockwave arcs
          for (let k = -1; k <= 1; k++) {
            this.projectiles.push({
              id: this.nextEntityId++,
              kind: 'shockwave',
              x: v.x - 95,
              y: v.y + k * 58,
              vx: -430,
              vy: k * 65,
              radius: 52,
              damage: 16,
              angle: Math.PI,
              life: 2.6,
              maxLife: 2.6,
              hitPlayer: false,
            });
          }

          // Barrage of falling fiery embers across the sky
          const emberCount = 8;
          for (let i = 0; i < emberCount; i++) {
            const ex = (this.width * 0.08) + i * (this.width * 0.095) + (Math.random() - 0.5) * 40;
            this.projectiles.push({
              id: this.nextEntityId++,
              kind: 'ember',
              x: ex,
              y: -30 - Math.random() * 140,
              vx: -65 + (Math.random() - 0.5) * 40,
              vy: 235 + Math.random() * 95,
              radius: 13,
              damage: 14,
              angle: Math.PI * 0.5,
              life: 4.2,
              maxLife: 4.2,
              hitPlayer: false,
            });
          }
        }
      } else {
        if (v.phaseTimer <= 0) {
          v.attack = 'idle';
          v.attackCooldown = 1.9;
        }
      }
    }

    // Contact damage if player flies straight into Vhagar's jaws/torso
    if (circleIntersects(this.player.x, this.player.y, 28, v.x - 10, v.y, 92)) {
      this.damagePlayer(16);
    }

    return false;
  }

  private emitVhagarInferno(dt: number): void {
    const v = this.vhagar;
    const maw = getVhagarMawPos(v);
    const count = Math.max(4, Math.round(dt * 230));
    const range = Math.min(this.width * 0.72, 920);

    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 0.42;
      const a = v.fireAngle + spread;
      const sp = 640 + Math.random() * 280;
      this.spawnParticle({
        kind: 'vhagarFire',
        x: maw.x,
        y: maw.y + (Math.random() - 0.5) * 18,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 22 + Math.random() * 16,
        endSize: 64 + Math.random() * 24,
        maxLife: 0.78 + Math.random() * 0.25,
        color: '#ff7c1c',
        alpha: 0.85,
      });
    }

    // Player hit check against Vhagar's inferno torrent
    if (computeFireConeHit(maw.x, maw.y, v.fireAngle, range, 0.2, this.player.x, this.player.y, 22)) {
      this.damagePlayer(18);
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.kind === 'arrow') {
        p.vy += 48 * dt;
        p.angle = Math.atan2(p.vy, p.vx);
      } else if (p.kind === 'shockwave') {
        p.radius += 110 * dt;
      }

      if (p.kind === 'ember' && Math.random() < 0.45) {
        this.spawnParticle({
          kind: 'fire',
          x: p.x,
          y: p.y,
          vx: -p.vx * 0.1,
          vy: -40,
          size: 8,
          endSize: 18,
          maxLife: 0.28,
          color: '#ff9024',
          alpha: 0.7,
        });
      }

      if (!p.hitPlayer && circleIntersects(p.x, p.y, p.radius, this.player.x, this.player.y, 26)) {
        p.hitPlayer = true;
        this.damagePlayer(p.damage);
        if (p.kind !== 'shockwave') {
          this.spawnBurst(p.x, p.y, 9, '#ff9d3b', 160);
          this.projectiles.splice(i, 1);
          continue;
        }
      }

      if (
        p.life <= 0 ||
        p.x < -220 ||
        p.x > this.width + 220 ||
        p.y > this.waterY + 40 ||
        p.y < -260
      ) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updatePickups(dt: number): void {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.life -= dt;
      pk.vy = damp(pk.vy, 0, 2.2, dt);
      pk.y = clamp(pk.y + pk.vy * dt, 100, this.waterY - 62);
      pk.x -= 28 * dt;

      if (circleIntersects(pk.x, pk.y, 28, this.player.x, this.player.y, 46)) {
        const before = this.player.hp;
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + pk.healAmount);
        this.player.rallyHp = Math.max(this.player.rallyHp, this.player.hp);
        const gained = Math.round(this.player.hp - before);
        this.audio.playPickup();
        this.spawnBurst(pk.x, pk.y, 12, '#ffe694', 140, 'heal');
        this.callouts.push({
          x: pk.x,
          y: pk.y - 24,
          vy: -48,
          text: gained > 0 ? `+${gained} HP` : 'FULL HP',
          color: '#ffe89c',
          life: 0.9,
          maxLife: 0.9,
          size: 20,
        });
        this.pickups.splice(i, 1);
        continue;
      }

      if (pk.life <= 0 || pk.x < -60) {
        this.pickups.splice(i, 1);
      }
    }
  }

  private damagePlayer(amount: number): void {
    const p = this.player;
    if (p.invulnTimer > 0 || this.mode !== 'playing') return;

    p.hp = Math.max(0, p.hp - amount);
    this.damageTaken += amount;
    p.invulnTimer = 0.72;
    p.hitFlash = 0.16;
    this.hitstopTimer = 0.04;
    this.trauma = Math.min(1, this.trauma + 0.52);
    this.audio.playPlayerHit();
    this.spawnBurst(p.x, p.y, 14, '#ff6834', 190);

    if (p.hp <= 0) {
      this.finishRun('defeat');
    }
  }

  private finishRun(outcome: 'victory' | 'defeat'): void {
    this.mode = outcome;
    this.audio.stopLoops();
    this.clearInputs();

    const record = updateHighScore(this.score, this.highScore);
    this.highScore = record.highScore;
    saveHighScore(this.highScore);

    const bossHpPctLeft =
      this.vhagar.active && !this.vhagar.dying
        ? Math.round(clamp((this.vhagar.hp / this.vhagar.maxHp) * 100, 0, 100))
        : 0;

    this.summary = {
      mode: outcome,
      score: Math.round(this.score),
      highScore: this.highScore,
      isNewBest: record.isNewBest,
      phase: this.phase,
      shipsBurned: this.shipsBurned,
      ballistasBurned: this.ballistasBurned,
      clearTimeSec: Math.round(this.runElapsedSec),
      bossHpPercentLeft: bossHpPctLeft,
      damageTaken: Math.round(this.damageTaken),
      vhagarDefeatedCount: this.vhagarDefeatedCount,
    };

    if (outcome === 'victory') {
      this.audio.playVictory();
    } else {
      this.audio.playDefeat();
    }

    this.syncBodyState();
    this.emitHudSnapshot();
    this.syncMeterDom();
  }

  private spawnBurst(
    x: number,
    y: number,
    count: number,
    color: string,
    speed: number,
    kind: Particle['kind'] = 'spark',
  ): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random() * 0.7);
      this.spawnParticle({
        kind,
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 3.5 + Math.random() * 3.5,
        endSize: 0.4,
        maxLife: 0.35 + Math.random() * 0.25,
        color,
        alpha: 0.95,
      });
    }
  }

  private spawnParticle(cfg: {
    kind: Particle['kind'];
    x: number;
    y: number;
    vx: number;
    vy: number;
    size: number;
    endSize: number;
    maxLife: number;
    color: string;
    alpha: number;
    rotation?: number;
    vRot?: number;
  }): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;

    p.active = true;
    p.kind = cfg.kind;
    p.x = cfg.x;
    p.y = cfg.y;
    p.vx = cfg.vx;
    p.vy = cfg.vy;
    p.size = cfg.size;
    p.endSize = cfg.endSize;
    p.life = cfg.maxLife;
    p.maxLife = cfg.maxLife;
    p.color = cfg.color;
    p.alpha = cfg.alpha;
    p.rotation = cfg.rotation ?? 0;
    p.vRot = cfg.vRot ?? 0;
  }

  private updateParticles(dt: number): void {
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'splinter' || p.kind === 'splash') {
        p.vy += 580 * dt;
        p.rotation += p.vRot * dt;
      } else if (p.kind === 'smoke') {
        p.vy -= 24 * dt;
      }
    }
  }

  private updateCallouts(dt: number): void {
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.life -= dt;
      c.y += c.vy * dt;
      c.vy *= 0.96;
      if (c.life <= 0) {
        this.callouts.splice(i, 1);
      }
    }
  }

  private render(): void {
    const cssW = this.canvas.width / this.dpr;
    const cssH = this.canvas.height / this.dpr;
    const scaleX = (cssW / this.width) * this.dpr;
    const scaleY = (cssH / this.height) * this.dpr;

    this.ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

    renderGame(this.ctx, {
      width: this.width,
      height: this.height,
      waterY: this.waterY,
      time: this.time,
      scrollX: this.scrollX,
      envMix: this.envMix,
      lightningFlash: this.lightningFlash,
      shakeX: this.shakeX,
      shakeY: this.shakeY,
      player: this.player,
      enemies: this.enemies,
      projectiles: this.projectiles,
      pickups: this.pickups,
      vhagar: this.vhagar,
      particles: this.particles,
      callouts: this.callouts,
      isTitle: this.mode === 'title',
    });
  }
}
