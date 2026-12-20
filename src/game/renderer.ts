import { clamp, lerp } from './rules';
import type {
  Enemy,
  FloatingCallout,
  Particle,
  Pickup,
  PlayerState,
  Projectile,
  Vec2,
  VhagarState,
} from './types';

export interface RenderContextState {
  width: number;
  height: number;
  waterY: number;
  time: number;
  scrollX: number;
  envMix: number; // 0 = Stormy Stepstones, 1 = Gods Eye Sunset
  lightningFlash: number;
  shakeX: number;
  shakeY: number;
  player: PlayerState;
  enemies: Enemy[];
  projectiles: Projectile[];
  pickups: Pickup[];
  vhagar: VhagarState;
  particles: Particle[];
  callouts: FloatingCallout[];
  isTitle: boolean;
}

const CARAXES_NECK_LEN = 58;

export function getCaraxesMawPos(player: PlayerState): Vec2 {
  const cos = Math.cos(player.angle);
  const sin = Math.sin(player.angle);
  const neckLift = clamp(player.neckCurve * 26, -18, 22);
  // Head offset relative to torso center in facing direction
  const localX = 24 + CARAXES_NECK_LEN;
  const localY = -6 + neckLift;
  return {
    x: player.x + localX * cos - localY * sin,
    y: player.y + localX * sin + localY * cos,
  };
}

export function getVhagarMawPos(vhagar: VhagarState): Vec2 {
  const s = vhagar.scale * 0.62;
  const facing = vhagar.lungeDir < 0 ? -1 : -1; // Vhagar faces left toward player
  const lungeOffset = vhagar.attack === 'lunge' && vhagar.subPhase === 'active' ? -18 * s : 0;
  const headDrop = vhagar.attack === 'inferno' ? Math.sin(vhagar.fireAngle - Math.PI) * 18 * s : 0;
  return {
    x: vhagar.x + facing * (108 * s) + lungeOffset,
    y: vhagar.y - 22 * s + headDrop,
  };
}

function rgbMix(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
  alpha = 1,
): string {
  const r = Math.round(lerp(a[0], b[0], t));
  const g = Math.round(lerp(a[1], b[1], t));
  const bl = Math.round(lerp(a[2], b[2], t));
  return alpha >= 1 ? `rgb(${r},${g},${bl})` : `rgba(${r},${g},${bl},${alpha.toFixed(3)})`;
}

export function renderGame(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
  const { width, height, waterY, envMix, time, scrollX, lightningFlash } = state;

  ctx.save();
  ctx.translate(state.shakeX, state.shakeY);

  // 1. Sky gradient (Stormy Stepstones -> Blood-Red Gods Eye Sunset)
  const skyGrad = ctx.createLinearGradient(0, 0, 0, waterY + 40);
  skyGrad.addColorStop(0, rgbMix([10, 15, 25], [24, 9, 18], envMix));
  skyGrad.addColorStop(0.32, rgbMix([21, 31, 45], [76, 18, 28], envMix));
  skyGrad.addColorStop(0.66, rgbMix([37, 51, 64], [156, 38, 30], envMix));
  skyGrad.addColorStop(0.92, rgbMix([58, 70, 80], [224, 102, 42], envMix));
  skyGrad.addColorStop(1, rgbMix([72, 82, 88], [248, 174, 78], envMix));
  ctx.fillStyle = skyGrad;
  ctx.fillRect(-20, -20, width + 40, waterY + 60);

  // Lightning sheet flash in Stepstones storm
  if (lightningFlash > 0.01 && envMix < 0.85) {
    ctx.fillStyle = `rgba(195, 220, 245, ${(lightningFlash * (1 - envMix) * 0.42).toFixed(3)})`;
    ctx.fillRect(-20, -20, width + 40, height + 40);
  }

  // 2. Setting Blood-Red Sun over the Gods Eye
  if (envMix > 0.02) {
    drawSunsetSun(ctx, width, waterY, envMix, time);
  }

  // 3. Layered parallax storm clouds
  drawCloudLayer(ctx, width, waterY, scrollX * 0.06, time, 0.2, envMix, 1.05, 1);
  drawCloudLayer(ctx, width, waterY, scrollX * 0.14, time, 0.36, envMix, 0.78, 2);

  // Distant lightning bolt fork
  if (lightningFlash > 0.35 && envMix < 0.6) {
    drawLightningBolt(ctx, width, waterY, time, lightningFlash * (1 - envMix));
  }

  // 4. Far Parallax Terrain: Stepstones sea stacks & Gods Eye Isle of Faces
  if (envMix < 0.99) {
    ctx.save();
    ctx.globalAlpha = 1 - envMix;
    drawStepstonesHorizon(ctx, width, waterY, scrollX * 0.12);
    ctx.restore();
  }
  if (envMix > 0.01) {
    ctx.save();
    ctx.globalAlpha = envMix;
    drawIsleOfFaces(ctx, width, waterY, scrollX * 0.06, time);
    ctx.restore();
  }

  // Atmospheric mist band above water
  const mistGrad = ctx.createLinearGradient(0, waterY - 120, 0, waterY + 12);
  mistGrad.addColorStop(0, 'rgba(0,0,0,0)');
  mistGrad.addColorStop(1, rgbMix([68, 82, 92], [218, 92, 54], envMix, 0.28 + envMix * 0.12));
  ctx.fillStyle = mistGrad;
  ctx.fillRect(-20, waterY - 120, width + 40, 136);

  // 5. Midground Water Body
  drawWater(ctx, width, height, waterY, scrollX, time, envMix, state);

  // 6. Mid-parallax rocky cliffs & enemies
  for (const enemy of state.enemies) {
    if (enemy.kind === 'ballista') {
      drawBallistaCliff(ctx, enemy, waterY, height, time, envMix);
    }
  }
  for (const enemy of state.enemies) {
    if (enemy.kind === 'ship') {
      drawTriarchyShip(ctx, enemy, time, envMix);
    }
  }

  // 7. Vhagar telegraph & boss body (drawn behind/around Caraxes depending on depth)
  if (state.vhagar.active) {
    drawVhagarTelegraph(ctx, state.vhagar, width, height, time);
    drawVhagar(ctx, state.vhagar, time, envMix);
  }

  // 8. Pickups
  for (const pickup of state.pickups) {
    drawPickup(ctx, pickup, time);
  }

  // 9. Caraxes (The Blood Wyrm)
  drawCaraxes(ctx, state.player, time, envMix);

  // 10. Foreground Particles (fire cones, sparks, smoke, ash, rain, splashes)
  drawParticles(ctx, state.particles);

  // 11. Projectiles (flaming arrows, scorpion bolts, embers, shockwaves)
  for (const p of state.projectiles) {
    drawProjectile(ctx, p, time);
  }

  // 12. Foreground water crest shimmer for grounded depth
  drawForegroundWaves(ctx, width, height, waterY, scrollX, time, envMix);

  // 13. Floating score / combat callouts
  for (const c of state.callouts) {
    const t = clamp(c.life / c.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = Math.min(1, t * 1.4);
    ctx.font = `700 ${Math.round(c.size)}px "Palatino Linotype", Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.lineWidth = 4;
    ctx.strokeText(c.text, c.x, c.y);
    ctx.fillStyle = c.color;
    ctx.fillText(c.text, c.x, c.y);
    ctx.restore();
  }

  // 14. Subtle peripheral vignette (stronger when low HP)
  const hpRatio = state.player.hp / Math.max(1, state.player.maxHp);
  const lowHpPulse = !state.isTitle && hpRatio < 0.35 ? (0.35 - hpRatio) * (0.9 + Math.sin(time * 7) * 0.25) : 0;
  const vig = ctx.createRadialGradient(
    width * 0.5,
    height * 0.45,
    Math.min(width, height) * 0.32,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.72,
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  if (lowHpPulse > 0.01) {
    vig.addColorStop(1, `rgba(128, 12, 16, ${(0.34 + lowHpPulse * 0.85).toFixed(3)})`);
  } else {
    vig.addColorStop(1, `rgba(6, 6, 10, ${(0.38 - envMix * 0.04).toFixed(3)})`);
  }
  ctx.fillStyle = vig;
  ctx.fillRect(-20, -20, width + 40, height + 40);

  ctx.restore();
}

function drawSunsetSun(
  ctx: CanvasRenderingContext2D,
  width: number,
  waterY: number,
  envMix: number,
  time: number,
): void {
  const sunX = width * 0.52;
  const sunY = waterY - lerp(30, 88, envMix);
  const radius = Math.min(width, 1440) * 0.088;

  // Outer crimson corona
  const halo = ctx.createRadialGradient(sunX, sunY, radius * 0.4, sunX, sunY, radius * 4.2);
  halo.addColorStop(0, `rgba(255, 198, 110, ${(0.42 * envMix).toFixed(3)})`);
  halo.addColorStop(0.28, `rgba(220, 74, 34, ${(0.28 * envMix).toFixed(3)})`);
  halo.addColorStop(0.65, `rgba(128, 22, 24, ${(0.12 * envMix).toFixed(3)})`);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, width, waterY + 20);

  // Sun disc
  ctx.save();
  ctx.globalAlpha = envMix;
  const disc = ctx.createLinearGradient(sunX, sunY - radius, sunX, sunY + radius);
  disc.addColorStop(0, '#fff0c4');
  disc.addColorStop(0.45, '#f6a847');
  disc.addColorStop(1, '#c83b22');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(sunX, sunY, radius * (1 + Math.sin(time * 0.6) * 0.008), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCloudLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  waterY: number,
  offset: number,
  time: number,
  heightRatio: number,
  envMix: number,
  scale: number,
  seed: number,
): void {
  const baseY = waterY * heightRatio;
  const span = 380 * scale;
  const count = Math.ceil(width / span) + 3;
  const startIdx = Math.floor(offset / span) - 1;

  for (let i = startIdx; i < startIdx + count; i++) {
    const hash = Math.abs(Math.sin(i * 127.1 + seed * 311.7) * 43758.5453) % 1;
    const x = i * span - offset;
    const y = baseY + (hash - 0.5) * 58 * scale + Math.sin(time * 0.18 + i) * 3;
    const w = (180 + hash * 120) * scale;
    const h = (38 + hash * 28) * scale;

    // Multi-lobe billowing cloud bank with soft vertical fade gradient
    ctx.save();
    const cloudGrad = ctx.createLinearGradient(x, y - h * 1.25, x, y + h * 0.56);
    cloudGrad.addColorStop(0, rgbMix([14, 21, 31], [42, 12, 18], envMix, seed === 1 ? 0.58 : 0.44));
    cloudGrad.addColorStop(0.75, rgbMix([28, 40, 54], [96, 28, 28], envMix, seed === 1 ? 0.36 : 0.32));
    cloudGrad.addColorStop(1, rgbMix([58, 76, 94], [218, 86, 46], envMix, 0));
    ctx.fillStyle = cloudGrad;
    ctx.beginPath();
    ctx.moveTo(x - w, y + h * 0.45);
    ctx.bezierCurveTo(x - w * 0.85, y - h * 0.4, x - w * 0.55, y - h * 0.9, x - w * 0.28, y - h * 0.55);
    ctx.bezierCurveTo(x - w * 0.12, y - h * 1.25, x + w * 0.22, y - h * 1.2, x + w * 0.36, y - h * 0.52);
    ctx.bezierCurveTo(x + w * 0.62, y - h * 0.88, x + w * 0.9, y - h * 0.3, x + w, y + h * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawLightningBolt(
  ctx: CanvasRenderingContext2D,
  width: number,
  waterY: number,
  time: number,
  alpha: number,
): void {
  const startX = width * (0.28 + ((Math.floor(time * 2) * 37) % 45) / 100);
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  // Soft outer glow stroke (zero shadowBlur overhead)
  ctx.strokeStyle = 'rgba(140, 198, 255, 0.38)';
  ctx.lineWidth = 8;
  const pts: Vec2[] = [];
  let x = startX;
  let y = 0;
  pts.push({ x, y });
  for (let i = 0; i < 6; i++) {
    x += Math.sin(i * 4.7 + time * 12) * 30;
    y += waterY * 0.13;
    pts.push({ x, y });
  }
  ctx.beginPath();
  pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.stroke();

  ctx.strokeStyle = '#edf5ff';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.restore();
}

function drawStepstonesHorizon(
  ctx: CanvasRenderingContext2D,
  width: number,
  waterY: number,
  offset: number,
): void {
  // Distant hazy mountain range across the horizon
  ctx.fillStyle = '#182433';
  ctx.beginPath();
  ctx.moveTo(-20, waterY + 6);
  for (let x = -20; x <= width + 60; x += 50) {
    const r =
      Math.sin((x + offset * 0.35) * 0.0065) * 38 +
      Math.cos((x + offset * 0.35) * 0.0155) * 20 +
      Math.sin((x + offset * 0.35) * 0.032) * 10;
    ctx.lineTo(x, waterY - 22 - Math.max(0, r));
  }
  ctx.lineTo(width + 60, waterY + 6);
  ctx.closePath();
  ctx.fill();

  // Mid-distance jagged Stepstones sea stacks with sculpted shadow facets
  const span = 340;
  const start = Math.floor(offset / span) - 1;
  const end = start + Math.ceil(width / span) + 3;

  for (let i = start; i < end; i++) {
    const hHash = Math.abs(Math.sin(i * 78.233) * 43758.5453) % 1;
    const wHash = Math.abs(Math.sin(i * 19.19) * 19234.12) % 1;
    if (hHash < 0.28) continue;
    const x = i * span - offset;
    const peakH = 54 + hHash * 125;
    const baseW = 140 + wHash * 120;

    // Dark side of jagged stack
    ctx.fillStyle = '#101824';
    ctx.beginPath();
    ctx.moveTo(x - baseW * 0.56, waterY + 6);
    ctx.lineTo(x - baseW * 0.42, waterY - peakH * 0.32);
    ctx.lineTo(x - baseW * 0.3, waterY - peakH * 0.62);
    ctx.lineTo(x - baseW * 0.16, waterY - peakH * 0.86);
    ctx.lineTo(x - baseW * 0.04, waterY - peakH * 0.78);
    ctx.lineTo(x + baseW * 0.08, waterY - peakH);
    ctx.lineTo(x + baseW * 0.2, waterY - peakH * 0.72);
    ctx.lineTo(x + baseW * 0.34, waterY - peakH * 0.54);
    ctx.lineTo(x + baseW * 0.46, waterY - peakH * 0.25);
    ctx.lineTo(x + baseW * 0.58, waterY + 6);
    ctx.closePath();
    ctx.fill();

    // Sculpted storm-lit eastern facet plane
    ctx.fillStyle = '#1c2938';
    ctx.beginPath();
    ctx.moveTo(x + baseW * 0.08, waterY - peakH);
    ctx.lineTo(x + baseW * 0.2, waterY - peakH * 0.72);
    ctx.lineTo(x + baseW * 0.34, waterY - peakH * 0.54);
    ctx.lineTo(x + baseW * 0.46, waterY - peakH * 0.25);
    ctx.lineTo(x + baseW * 0.58, waterY + 6);
    ctx.lineTo(x + baseW * 0.14, waterY + 6);
    ctx.lineTo(x + baseW * 0.06, waterY - peakH * 0.48);
    ctx.closePath();
    ctx.fill();

    // Thin pale sea-mist rim highlight along upper crags
    ctx.strokeStyle = 'rgba(130, 158, 178, 0.24)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x - baseW * 0.16, waterY - peakH * 0.86);
    ctx.lineTo(x - baseW * 0.04, waterY - peakH * 0.78);
    ctx.lineTo(x + baseW * 0.08, waterY - peakH);
    ctx.lineTo(x + baseW * 0.2, waterY - peakH * 0.72);
    ctx.stroke();
  }
}

function drawIsleOfFaces(
  ctx: CanvasRenderingContext2D,
  width: number,
  waterY: number,
  offset: number,
  time: number,
): void {
  const islandX = width * 0.52 - ((offset * 0.2) % 180) + 90;
  const baseW = Math.min(width * 0.42, 460);

  // Far shore mountains
  ctx.fillStyle = '#2c1016';
  ctx.beginPath();
  ctx.moveTo(-20, waterY + 4);
  for (let x = -20; x <= width + 40; x += 60) {
    const ridge = Math.sin(x * 0.008 + offset * 0.002) * 26 + Math.cos(x * 0.019) * 14;
    ctx.lineTo(x, waterY - 24 - Math.max(0, ridge));
  }
  ctx.lineTo(width + 40, waterY + 4);
  ctx.closePath();
  ctx.fill();

  // Isle of Faces silhouette
  ctx.fillStyle = '#1b0b0f';
  ctx.beginPath();
  ctx.moveTo(islandX - baseW * 0.55, waterY + 4);
  ctx.quadraticCurveTo(islandX - baseW * 0.35, waterY - 38, islandX - baseW * 0.1, waterY - 50);
  ctx.quadraticCurveTo(islandX + baseW * 0.12, waterY - 62, islandX + baseW * 0.38, waterY - 34);
  ctx.quadraticCurveTo(islandX + baseW * 0.48, waterY - 12, islandX + baseW * 0.55, waterY + 4);
  ctx.closePath();
  ctx.fill();

  // Ancient weirwood grove canopies silhouetted against the blood sun
  const trees = [-0.28, -0.18, -0.05, 0.07, 0.19, 0.3];
  for (let i = 0; i < trees.length; i++) {
    const tx = islandX + trees[i] * baseW;
    const th = 28 + (i % 3) * 14;
    const base = waterY - 34 - Math.cos(trees[i] * 4) * 10;
    ctx.strokeStyle = '#14080b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(tx, base + 12);
    ctx.lineTo(tx + Math.sin(i * 2.1) * 6, base - th * 0.55);
    ctx.stroke();

    ctx.fillStyle = i % 2 === 0 ? '#2c0d11' : '#1b080b';
    ctx.beginPath();
    ctx.ellipse(tx, base - th * 0.72, 26 + (i % 2) * 8, 13, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Drifting mist ribbon across the lake base
  ctx.fillStyle = `rgba(244, 138, 86, ${(0.12 + Math.sin(time * 0.5) * 0.03).toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(islandX, waterY - 4, baseW * 0.68, 11, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawWater(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  waterY: number,
  scrollX: number,
  time: number,
  envMix: number,
  state: RenderContextState,
): void {
  const waterGrad = ctx.createLinearGradient(0, waterY, 0, height + 20);
  waterGrad.addColorStop(0, rgbMix([28, 46, 58], [134, 42, 32], envMix));
  waterGrad.addColorStop(0.28, rgbMix([15, 27, 38], [62, 18, 22], envMix));
  waterGrad.addColorStop(1, rgbMix([6, 12, 18], [22, 7, 10], envMix));
  ctx.fillStyle = waterGrad;
  ctx.fillRect(-20, waterY, width + 40, height - waterY + 40);

  // Shimmering sun/horizon reflection bands on Gods Eye lake
  if (envMix > 0.02) {
    const sunX = width * 0.52;
    ctx.save();
    for (let i = 0; i < 14; i++) {
      const y = waterY + 8 + i * ((height - waterY) / 14);
      const spread = 60 + i * 16 + Math.sin(time * 3 + i * 1.4) * 18;
      ctx.fillStyle = `rgba(255, 168, 76, ${(envMix * (0.28 - i * 0.016)).toFixed(3)})`;
      ctx.fillRect(sunX - spread * 0.5, y, spread, 2.5 + i * 0.25);
    }
    ctx.restore();
  }

  // Reactive fire reflection under Caraxes's breath
  if (state.player.firing) {
    const maw = getCaraxesMawPos(state.player);
    const rx = maw.x + Math.cos(state.player.angle) * 120;
    const g = ctx.createRadialGradient(rx, waterY + 12, 12, rx, waterY + 18, 175);
    g.addColorStop(0, 'rgba(255, 150, 44, 0.34)');
    g.addColorStop(1, 'rgba(255, 90, 20, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(rx - 190, waterY, 380, 90);
  }

  // Wave horizontal sheen lines
  ctx.strokeStyle = rgbMix([96, 126, 144], [244, 142, 76], envMix, 0.22);
  ctx.lineWidth = 1.6;
  for (let row = 0; row < 5; row++) {
    const yBase = waterY + 14 + row * ((height - waterY) / 5.2);
    const speed = scrollX * (0.35 + row * 0.16);
    ctx.beginPath();
    for (let x = -20; x <= width + 30; x += 48) {
      const waveY = yBase + Math.sin((x + speed) * 0.018 + time * (1.8 + row * 0.3) + row) * (3.5 + row * 1.1);
      if (x === -20) ctx.moveTo(x, waveY);
      else ctx.lineTo(x, waveY);
    }
    ctx.stroke();
  }
}

function drawForegroundWaves(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  waterY: number,
  scrollX: number,
  time: number,
  envMix: number,
): void {
  const yBase = height - 22;
  ctx.fillStyle = rgbMix([8, 15, 22], [28, 9, 12], envMix, 0.72);
  ctx.beginPath();
  ctx.moveTo(-20, height + 20);
  for (let x = -20; x <= width + 40; x += 36) {
    const wy = yBase + Math.sin((x + scrollX * 0.85) * 0.02 + time * 2.8) * 7;
    ctx.lineTo(x, wy);
  }
  ctx.lineTo(width + 40, height + 20);
  ctx.closePath();
  ctx.fill();

  // subtle water horizon line highlight
  ctx.strokeStyle = rgbMix([116, 146, 162], [248, 162, 82], envMix, 0.25);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, waterY);
  ctx.lineTo(width, waterY);
  ctx.stroke();
}

function drawTriarchyShip(
  ctx: CanvasRenderingContext2D,
  enemy: Enemy,
  time: number,
  envMix: number,
): void {
  const sinkOffset = enemy.dying ? (1 - enemy.dyingTimer / 0.85) * 78 : 0;
  const tilt = enemy.dying
    ? (1 - enemy.dyingTimer / 0.85) * 0.58
    : Math.sin(time * 2.2 + enemy.bobPhase) * 0.05;
  const flash = enemy.hitFlash > 0;

  ctx.save();
  ctx.translate(enemy.x, enemy.y + sinkOffset);
  ctx.rotate(tilt);

  // Water foam shadow beneath hull
  ctx.fillStyle = 'rgba(220, 232, 240, 0.2)';
  ctx.beginPath();
  ctx.ellipse(0, 18, enemy.width * 0.62, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Back mast & rigging stays
  ctx.strokeStyle = flash ? '#ffcf80' : '#2d1c13';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-4, 0);
  ctx.lineTo(-4, -76);
  ctx.stroke();

  // Fore mast
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(28, -4);
  ctx.lineTo(28, -58);
  ctx.stroke();

  // Diagonal rigging ropes
  ctx.strokeStyle = 'rgba(42, 28, 18, 0.55)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-4, -74);
  ctx.lineTo(-48, -18);
  ctx.moveTo(-4, -74);
  ctx.lineTo(28, -54);
  ctx.moveTo(28, -54);
  ctx.lineTo(66, -24);
  ctx.stroke();

  // Bowsprit timber projecting ahead
  ctx.strokeStyle = '#3b2416';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(50, -14);
  ctx.lineTo(72, -26);
  ctx.stroke();

  // Crow's nest
  ctx.fillStyle = '#311d12';
  ctx.fillRect(-10, -70, 12, 6);

  // Tattered Triarchy mainsail
  const billow = Math.sin(time * 3 + enemy.bobPhase) * 5;
  ctx.fillStyle = flash ? '#ffdfa3' : enemy.sailTint;
  ctx.beginPath();
  ctx.moveTo(-26, -64);
  ctx.quadraticCurveTo(-4 + billow, -60, 18, -64);
  ctx.quadraticCurveTo(22 + billow * 1.4, -38, 16, -18);
  ctx.lineTo(6, -23);
  ctx.lineTo(-2, -16);
  ctx.lineTo(-14, -22);
  ctx.lineTo(-28, -18);
  ctx.quadraticCurveTo(-20 + billow, -40, -26, -64);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(24,10,8,0.6)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Triarchy dark emblem stripe on sail
  ctx.fillStyle = 'rgba(18, 10, 10, 0.45)';
  ctx.fillRect(-10 + billow * 0.4, -54, 12, 24);

  // Fore sail
  ctx.fillStyle = flash ? '#ffdfa3' : '#733022';
  ctx.beginPath();
  ctx.moveTo(16, -50);
  ctx.quadraticCurveTo(34 + billow, -48, 42, -32);
  ctx.quadraticCurveTo(30, -20, 16, -24);
  ctx.closePath();
  ctx.fill();

  // Wooden ship hull
  const hullGrad = ctx.createLinearGradient(0, -14, 0, 20);
  hullGrad.addColorStop(0, flash ? '#ffba6a' : rgbMix([98, 60, 36], [108, 52, 34], envMix));
  hullGrad.addColorStop(1, flash ? '#ff8e3c' : '#2a170e');
  ctx.fillStyle = hullGrad;
  ctx.beginPath();
  ctx.moveTo(-58, -14); // raised stern
  ctx.lineTo(-48, -22);
  ctx.lineTo(-32, -8);
  ctx.lineTo(36, -6);
  ctx.lineTo(58, -18); // sharp ramming bow
  ctx.lineTo(44, 12);
  ctx.quadraticCurveTo(0, 20, -48, 14);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#1d0f08';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Oars
  ctx.strokeStyle = '#402617';
  ctx.lineWidth = 2;
  for (let i = -32; i <= 26; i += 14) {
    const stroke = Math.sin(time * 4.5 + enemy.bobPhase + i * 0.1) * 4;
    ctx.beginPath();
    ctx.moveTo(i, 6);
    ctx.lineTo(i - 6 + stroke, 22);
    ctx.stroke();
  }

  // Stern lantern glow
  ctx.fillStyle = '#ffbf5e';
  ctx.beginPath();
  ctx.arc(-52, -24, 3.5, 0, Math.PI * 2);
  ctx.fill();

  // Telegraph glow when archers prepare flaming arrow volley
  if (!enemy.dying && enemy.telegraphTimer > 0) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 28);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(255, 140, 36, ${(0.55 + pulse * 0.35).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(0, -14, 12 + pulse * 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Burning ship damage overlay
  if (enemy.burnLevel > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const fx = -22 + i * 22;
      const fh = 12 + enemy.burnLevel * 22 + Math.sin(time * 18 + i * 2) * 5;
      ctx.fillStyle = 'rgba(255, 118, 28, 0.7)';
      ctx.beginPath();
      ctx.ellipse(fx, -12, 9 + enemy.burnLevel * 6, fh * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Subtle HP bar when damaged
  if (!enemy.dying && enemy.hp < enemy.maxHp) {
    const bw = 54;
    const ratio = clamp(enemy.hp / enemy.maxHp, 0, 1);
    ctx.fillStyle = 'rgba(10, 6, 6, 0.78)';
    ctx.fillRect(-bw / 2, -88, bw, 5);
    ctx.fillStyle = '#e04f26';
    ctx.fillRect(-bw / 2, -88, bw * ratio, 5);
  }

  ctx.restore();
}

function drawBallistaCliff(
  ctx: CanvasRenderingContext2D,
  enemy: Enemy,
  waterY: number,
  height: number,
  time: number,
  envMix: number,
): void {
  const flash = enemy.hitFlash > 0;
  ctx.save();

  // Rocky sea cliff promontory anchored to bottom of viewport
  const cliffTopY = enemy.y + 8;
  ctx.fillStyle = flash ? '#9e5331' : rgbMix([32, 38, 44], [52, 24, 22], envMix);
  ctx.beginPath();
  ctx.moveTo(enemy.x - 68, height + 20);
  ctx.lineTo(enemy.x - 54, waterY - 22);
  ctx.lineTo(enemy.x - 42, cliffTopY);
  ctx.lineTo(enemy.x + 38, cliffTopY - 4);
  ctx.lineTo(enemy.x + 58, waterY - 12);
  ctx.lineTo(enemy.x + 76, height + 20);
  ctx.closePath();
  ctx.fill();

  // Cliff face edge highlight
  ctx.strokeStyle = rgbMix([84, 98, 108], [164, 72, 42], envMix, 0.45);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(enemy.x - 54, waterY - 22);
  ctx.lineTo(enemy.x - 42, cliffTopY);
  ctx.lineTo(enemy.x + 38, cliffTopY - 4);
  ctx.stroke();

  // Stone parapet rim
  ctx.fillStyle = '#25262a';
  ctx.fillRect(enemy.x - 36, cliffTopY - 10, 72, 12);

  // Aim telegraph laser/sightline when winding up heavy bolt
  if (!enemy.dying && enemy.telegraphTimer > 0) {
    const pulse = 0.55 + 0.45 * Math.sin(time * 32);
    ctx.save();
    ctx.strokeStyle = `rgba(255, 110, 48, ${(0.35 + pulse * 0.4).toFixed(3)})`;
    ctx.lineWidth = 2 + pulse * 1.4;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.moveTo(enemy.x, enemy.y - 12);
    ctx.lineTo(
      enemy.x + Math.cos(enemy.aimAngle) * 760,
      enemy.y - 12 + Math.sin(enemy.aimAngle) * 760,
    );
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Rotating Scorpion Ballista turret
  ctx.translate(enemy.x, enemy.y - 12);
  if (enemy.dying) {
    ctx.globalAlpha = clamp(enemy.dyingTimer / 0.85, 0, 1);
    ctx.rotate(0.45);
  } else {
    ctx.rotate(enemy.aimAngle);
  }

  // Timber frame & iron tip
  ctx.fillStyle = flash ? '#ffcf80' : '#513420';
  ctx.fillRect(-16, -6, 48, 12);

  // Bow arms
  ctx.strokeStyle = '#3b2416';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(22, -26);
  ctx.quadraticCurveTo(10, 0, 22, 26);
  ctx.stroke();

  // Bowstring + drawn heavy bolt
  const pull = enemy.telegraphTimer > 0 ? -12 : -2;
  ctx.strokeStyle = '#c8b494';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(22, -26);
  ctx.lineTo(pull, 0);
  ctx.lineTo(22, 26);
  ctx.stroke();

  // Iron bolt shaft
  ctx.strokeStyle = '#d8dce0';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(pull, 0);
  ctx.lineTo(38, 0);
  ctx.stroke();

  if (enemy.telegraphTimer > 0) {
    ctx.fillStyle = '#ff9234';
    ctx.beginPath();
    ctx.arc(38, 0, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  // Subtle HP bar when damaged
  if (!enemy.dying && enemy.hp < enemy.maxHp) {
    const bw = 48;
    const ratio = clamp(enemy.hp / enemy.maxHp, 0, 1);
    ctx.fillStyle = 'rgba(10, 6, 6, 0.78)';
    ctx.fillRect(enemy.x - bw / 2, enemy.y - 52, bw, 5);
    ctx.fillStyle = '#e04f26';
    ctx.fillRect(enemy.x - bw / 2, enemy.y - 52, bw * ratio, 5);
  }
}

/**
 * Caraxes — The Blood Wyrm
 * Procedural four-winged silhouette: large main wings + distinctive hind-leg membranes,
 * unusually long flexible serpentine neck, elongated lean body, whip-like tail,
 * deep crimson/blood-red scales, hinged roaring jaws.
 */
function drawCaraxes(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  time: number,
  envMix: number,
): void {
  const flap = Math.sin(player.wingPhase);
  const flapLag = Math.sin(player.wingPhase - 0.65);
  const hindFlap = Math.sin(player.wingPhase - 1.15);
  const flash = player.hitFlash > 0;
  const invulnBlink = player.invulnTimer > 0 && Math.floor(time * 16) % 2 === 0;

  ctx.save();
  if (invulnBlink) ctx.globalAlpha = 0.68;

  ctx.translate(player.x, player.y);
  ctx.rotate(player.angle);
  // Subtle banking squash on climb/dive
  ctx.scale(1, clamp(1 - Math.abs(player.bank) * 0.14, 0.84, 1.0));

  const scaleDark = flash ? '#ffcf8a' : '#4a080c';
  const scaleMid = flash ? '#ff9d52' : '#96151b';
  const scaleBright = flash ? '#fff1c4' : rgbMix([202, 42, 36], [228, 64, 42], envMix);
  const membraneFar = flash ? 'rgba(255, 195, 120, 0.82)' : 'rgba(66, 9, 14, 0.86)';
  const membraneNear = flash ? 'rgba(255, 180, 100, 0.88)' : 'rgba(116, 16, 22, 0.90)';

  // 1. Far main wing (behind body)
  drawDragonWing(ctx, 2, -6, -0.58 + flap * 0.56, 0.92, flapLag, membraneFar, scaleDark, false);

  // 2. Far hind-leg secondary wing membrane (distinctive four-winged Caraxes trait!)
  drawHindWing(ctx, -28, 6, 0.25 + hindFlap * 0.42, 0.84, membraneFar, scaleDark);

  // 3. Long whip-like serpentine tail
  ctx.save();
  const tailSegs = 9;
  const pts: Vec2[] = [];
  for (let i = 0; i <= tailSegs; i++) {
    const t = i / tailSegs;
    const tx = -24 - t * 116;
    const ty =
      Math.sin(player.tailPhase - t * 4.4) * (5 + t * 18) +
      player.bank * t * 14;
    pts.push({ x: tx, y: ty });
  }
  // Draw tapered crimson tail
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const w = lerp(9, 1.6, i / tailSegs);
    const p = pts[i];
    if (i === 0) ctx.moveTo(p.x, p.y - w);
    else ctx.lineTo(p.x, p.y - w);
  }
  for (let i = pts.length - 1; i >= 0; i--) {
    const w = lerp(9, 1.6, i / tailSegs);
    const p = pts[i];
    ctx.lineTo(p.x, p.y + w);
  }
  ctx.closePath();
  ctx.fillStyle = scaleMid;
  ctx.fill();
  ctx.strokeStyle = scaleDark;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Spiked tail ridge & barbed spade tip
  const tip = pts[pts.length - 1];
  ctx.fillStyle = scaleDark;
  ctx.beginPath();
  ctx.moveTo(tip.x + 12, tip.y - 2);
  ctx.lineTo(tip.x - 14, tip.y - 7);
  ctx.lineTo(tip.x - 6, tip.y);
  ctx.lineTo(tip.x - 14, tip.y + 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 4. Lean elongated body torso
  const bodyGrad = ctx.createLinearGradient(0, -14, 0, 14);
  bodyGrad.addColorStop(0, scaleBright);
  bodyGrad.addColorStop(0.55, scaleMid);
  bodyGrad.addColorStop(1, scaleDark);
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(-34, -3);
  ctx.quadraticCurveTo(-8, -15, 22, -10);
  ctx.quadraticCurveTo(32, -2, 26, 9);
  ctx.quadraticCurveTo(-4, 15, -34, 6);
  ctx.closePath();
  ctx.fill();

  // Underbelly bronze-red scutes
  ctx.strokeStyle = 'rgba(220, 128, 92, 0.35)';
  ctx.lineWidth = 1.5;
  for (let x = -22; x <= 18; x += 8) {
    ctx.beginPath();
    ctx.moveTo(x, 4);
    ctx.quadraticCurveTo(x + 2, 11, x + 5, 8);
    ctx.stroke();
  }

  // Dorsal spine crest along torso
  ctx.fillStyle = scaleDark;
  for (let x = -24; x <= 20; x += 9) {
    ctx.beginPath();
    ctx.moveTo(x - 3, -9);
    ctx.lineTo(x + 1, -18);
    ctx.lineTo(x + 5, -9);
    ctx.closePath();
    ctx.fill();
  }

  // 5. Unusually long, flexible serpentine neck curving with velocity
  const neckLift = clamp(player.neckCurve * 26, -18, 22);
  const neckStart: Vec2 = { x: 20, y: -3 };
  const ctrl1: Vec2 = { x: 42, y: -12 + neckLift * 0.45 };
  const ctrl2: Vec2 = { x: 64, y: 2 + neckLift * 0.9 };
  const headPos: Vec2 = { x: 24 + CARAXES_NECK_LEN, y: -6 + neckLift };

  ctx.save();
  ctx.lineCap = 'round';
  // Outer shadow neck
  ctx.strokeStyle = scaleDark;
  ctx.lineWidth = 17;
  ctx.beginPath();
  ctx.moveTo(neckStart.x, neckStart.y);
  ctx.bezierCurveTo(ctrl1.x, ctrl1.y, ctrl2.x, ctrl2.y, headPos.x, headPos.y);
  ctx.stroke();

  // Inner blood-red neck
  ctx.strokeStyle = scaleMid;
  ctx.lineWidth = 12;
  ctx.stroke();

  // Bright dorsal ridge stripe
  ctx.strokeStyle = scaleBright;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(neckStart.x, neckStart.y - 3);
  ctx.bezierCurveTo(ctrl1.x, ctrl1.y - 3, ctrl2.x, ctrl2.y - 3, headPos.x, headPos.y - 3);
  ctx.stroke();

  // Subtle furnace glow along throat when breathing fire
  if (player.jawOpen > 0.1) {
    ctx.strokeStyle = `rgba(255, 168, 52, ${(player.jawOpen * 0.72).toFixed(3)})`;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(neckStart.x + 12, neckStart.y + 4);
    ctx.bezierCurveTo(ctrl1.x, ctrl1.y + 4, ctrl2.x, ctrl2.y + 4, headPos.x - 4, headPos.y + 3);
    ctx.stroke();
  }
  ctx.restore();

  // 6. Elongated fierce dragon head & hinged roaring jaws
  ctx.save();
  ctx.translate(headPos.x, headPos.y);
  ctx.rotate(clamp(player.neckCurve * 0.35, -0.3, 0.3));

  const jawAngle = player.jawOpen * 0.52;

  // Inner mouth fire glow strictly when actively breathing fire
  if (player.firing || player.jawOpen > 0.28) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const mg = ctx.createRadialGradient(8, 2, 1, 14, 2, 22 + player.jawOpen * 16);
    mg.addColorStop(0, 'rgba(255, 246, 180, 0.95)');
    mg.addColorStop(0.5, 'rgba(255, 128, 26, 0.75)');
    mg.addColorStop(1, 'rgba(200, 32, 12, 0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(14, 2, 24 + player.jawOpen * 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Swept-back obsidian-crimson horns
  ctx.fillStyle = '#240507';
  ctx.beginPath();
  ctx.moveTo(-4, -5);
  ctx.lineTo(-28, -16);
  ctx.lineTo(-8, -2);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-6, -2);
  ctx.lineTo(-24, -7);
  ctx.lineTo(-6, 2);
  ctx.closePath();
  ctx.fill();

  // Lower jaw (hinged!)
  ctx.save();
  ctx.rotate(jawAngle);
  ctx.fillStyle = scaleDark;
  ctx.beginPath();
  ctx.moveTo(-6, 2);
  ctx.lineTo(18, 5);
  ctx.lineTo(13, 10);
  ctx.lineTo(-8, 8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Upper snout & skull
  ctx.fillStyle = scaleBright;
  ctx.beginPath();
  ctx.moveTo(-10, -7);
  ctx.lineTo(4, -9);
  ctx.lineTo(24, -1);
  ctx.lineTo(21, 4);
  ctx.lineTo(-8, 3);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = scaleDark;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Sharp golden-amber eye
  ctx.fillStyle = '#ffd15c';
  ctx.beginPath();
  ctx.ellipse(2, -4, 3.2, 1.9, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#180505';
  ctx.fillRect(2.2, -5.6, 1.1, 3.2);
  ctx.restore();

  // 7. Near hind-leg secondary wing membrane (prominent four-winged Caraxes silhouette!)
  drawHindWing(ctx, -20, 8, 0.22 + hindFlap * 0.48, 1.32, membraneNear, scaleDark);

  // 8. Near large main flapping wing
  drawDragonWing(ctx, 8, -4, -0.42 + flap * 0.68, 1.24, flapLag, membraneNear, scaleBright, true);

  ctx.restore();
}

function drawDragonWing(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  angle: number,
  size: number,
  lag: number,
  membraneColor: string,
  boneColor: string,
  isNear: boolean,
): void {
  ctx.save();
  ctx.translate(ox, oy);
  ctx.rotate(angle);
  ctx.scale(size, size);

  const elbowX = -26;
  const elbowY = -34;
  const tipX = -76 + lag * 10;
  const tipY = -88 + lag * 12;

  // Translucent scalloped bat-wing membrane
  ctx.fillStyle = membraneColor;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(elbowX, elbowY);
  ctx.lineTo(tipX, tipY);
  ctx.quadraticCurveTo(-56, -42, -72, -16);
  ctx.quadraticCurveTo(-48, -14, -50, 8);
  ctx.quadraticCurveTo(-28, 2, -20, 14);
  ctx.lineTo(0, 0);
  ctx.closePath();
  ctx.fill();

  // Membrane vein ribs & wing fingers
  ctx.strokeStyle = isNear ? 'rgba(224, 62, 48, 0.42)' : 'rgba(90, 16, 20, 0.45)';
  ctx.lineWidth = 1.6;
  const ribs: Array<[number, number]> = [
    [tipX, tipY],
    [-72, -16],
    [-50, 8],
    [-20, 14],
  ];
  for (const [rx, ry] of ribs) {
    ctx.beginPath();
    ctx.moveTo(elbowX, elbowY);
    ctx.lineTo(rx, ry);
    ctx.stroke();
  }

  // Main leading arm bone
  ctx.strokeStyle = boneColor;
  ctx.lineWidth = isNear ? 4.4 : 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(elbowX, elbowY);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();

  // Wing thumb claw
  ctx.fillStyle = '#1b0506';
  ctx.beginPath();
  ctx.moveTo(elbowX, elbowY);
  ctx.lineTo(elbowX + 8, elbowY - 7);
  ctx.lineTo(elbowX + 4, elbowY + 2);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawHindWing(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  angle: number,
  size: number,
  membraneColor: string,
  boneColor: string,
): void {
  ctx.save();
  ctx.translate(ox, oy);
  ctx.rotate(angle);
  ctx.scale(size, size);

  ctx.fillStyle = membraneColor;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-16, 22);
  ctx.lineTo(-42, 34);
  ctx.quadraticCurveTo(-30, 16, -24, 6);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = boneColor;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-16, 22);
  ctx.lineTo(-42, 34);
  ctx.stroke();

  ctx.restore();
}

/**
 * Vhagar — Queen of All Dragons (2.5x Caraxes size!)
 * Massive, ancient, weathered bronze and olive-green scales, tattered battle-worn wings,
 * heavy horned jaw, sagging glowing throat during Inferno Sweep.
 */
function drawVhagarTelegraph(
  ctx: CanvasRenderingContext2D,
  vhagar: VhagarState,
  width: number,
  height: number,
  time: number,
): void {
  if (vhagar.dying) return;
  const maw = getVhagarMawPos(vhagar);

  if (vhagar.attack === 'inferno' && vhagar.subPhase === 'windup') {
    const pulse = 0.5 + 0.5 * Math.sin(time * 24);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(maw.x, maw.y, maw.x - width * 0.65, maw.y + 80);
    g.addColorStop(0, `rgba(255, 168, 46, ${(0.24 + pulse * 0.2).toFixed(3)})`);
    g.addColorStop(0.5, `rgba(220, 62, 24, ${(0.14 + pulse * 0.1).toFixed(3)})`);
    g.addColorStop(1, 'rgba(200, 30, 10, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(maw.x, maw.y);
    ctx.lineTo(maw.x - width * 0.72, maw.y - 165);
    ctx.lineTo(maw.x - width * 0.72, maw.y + 240);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  } else if (vhagar.attack === 'lunge' && vhagar.subPhase === 'windup') {
    const pulse = 0.5 + 0.5 * Math.sin(time * 28);
    ctx.save();
    ctx.fillStyle = `rgba(255, 86, 42, ${(0.08 + pulse * 0.08).toFixed(3)})`;
    ctx.fillRect(0, vhagar.y - 72, vhagar.x, 144);
    ctx.strokeStyle = `rgba(255, 168, 72, ${(0.4 + pulse * 0.35).toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([18, 12]);
    ctx.beginPath();
    ctx.moveTo(vhagar.x - 90, vhagar.y - 68);
    ctx.lineTo(0, vhagar.y - 68);
    ctx.moveTo(vhagar.x - 90, vhagar.y + 68);
    ctx.lineTo(0, vhagar.y + 68);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  } else if (vhagar.attack === 'tempest' && vhagar.subPhase === 'windup') {
    const pulse = 0.5 + 0.5 * Math.sin(time * 20);
    ctx.save();
    ctx.strokeStyle = `rgba(248, 210, 124, ${(0.3 + pulse * 0.35).toFixed(3)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(vhagar.x - 20, vhagar.y, 120 + pulse * 65, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  void height;
}

function drawVhagar(
  ctx: CanvasRenderingContext2D,
  vhagar: VhagarState,
  time: number,
  envMix: number,
): void {
  const s = vhagar.scale * 0.62; // Visual ~2.5x bulkier than Caraxes
  const flap = Math.sin(vhagar.wingPhase);
  const flash = vhagar.hitFlash > 0;

  ctx.save();
  ctx.translate(vhagar.x, vhagar.y);
  if (vhagar.dying) {
    const deathProgress = clamp(1 - vhagar.dyingTimer / 2.2, 0, 1);
    ctx.rotate(-deathProgress * 0.92);
  } else if (vhagar.attack === 'lunge' && vhagar.subPhase === 'windup') {
    ctx.rotate(0.14);
  } else if (vhagar.attack === 'lunge' && vhagar.subPhase === 'active') {
    ctx.rotate(-0.08);
  } else {
    ctx.rotate(Math.sin(time * 1.4) * 0.03);
  }
  ctx.scale(s, s);

  const oliveDark = flash ? '#ffcf88' : '#252a1b';
  const oliveMid = flash ? '#ffa44a' : '#4a5335';
  const bronzeRidge = flash ? '#fff0c0' : rgbMix([124, 112, 74], [148, 120, 72], envMix);
  const bellyPale = flash ? '#ffe4aa' : '#857c5e';
  const membraneFar = flash ? 'rgba(255, 200, 120, 0.85)' : 'rgba(42, 46, 28, 0.88)';
  const membraneNear = flash ? 'rgba(255, 190, 110, 0.90)' : 'rgba(72, 70, 44, 0.92)';

  // 1. Far tattered battle-worn wing
  drawTatteredWing(ctx, -10, -20, 0.45 - flap * 0.44, 0.95, membraneFar, oliveDark, false);

  // 2. Massive heavy tail sweeping right
  ctx.save();
  const tailSegs = 8;
  ctx.beginPath();
  for (let i = 0; i <= tailSegs; i++) {
    const t = i / tailSegs;
    const x = 44 + t * 145;
    const y = Math.sin(vhagar.tailPhase - t * 3.1) * (8 + t * 22);
    const w = lerp(24, 5, t);
    if (i === 0) ctx.moveTo(x, y - w);
    else ctx.lineTo(x, y - w);
  }
  for (let i = tailSegs; i >= 0; i--) {
    const t = i / tailSegs;
    const x = 44 + t * 145;
    const y = Math.sin(vhagar.tailPhase - t * 3.1) * (8 + t * 22);
    const w = lerp(24, 5, t);
    ctx.lineTo(x, y + w);
  }
  ctx.closePath();
  ctx.fillStyle = oliveMid;
  ctx.fill();
  ctx.strokeStyle = oliveDark;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // 3. Hulking ancient barrel torso
  const torsoGrad = ctx.createLinearGradient(0, -48, 0, 46);
  torsoGrad.addColorStop(0, bronzeRidge);
  torsoGrad.addColorStop(0.5, oliveMid);
  torsoGrad.addColorStop(1, bellyPale);
  ctx.fillStyle = torsoGrad;
  ctx.beginPath();
  ctx.moveTo(76, -12);
  ctx.quadraticCurveTo(22, -52, -46, -42);
  ctx.quadraticCurveTo(-78, -28, -68, 22);
  ctx.quadraticCurveTo(-12, 54, 68, 28);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = oliveDark;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Battle scars & weathered belly scutes
  ctx.strokeStyle = 'rgba(34, 32, 22, 0.55)';
  ctx.lineWidth = 2;
  for (let x = -40; x <= 44; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 12);
    ctx.quadraticCurveTo(x + 4, 36, x + 10, 32);
    ctx.stroke();
  }

  // Thick gnarled neck curving left toward Caraxes
  ctx.fillStyle = oliveMid;
  ctx.beginPath();
  ctx.moveTo(-42, -36);
  ctx.quadraticCurveTo(-84, -46, -108, -32);
  ctx.lineTo(-104, 2);
  ctx.quadraticCurveTo(-78, 26, -42, 16);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = oliveDark;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Sagging ancient throat pouch (GLOWS BRIGHT ORANGE during Inferno Sweep!)
  ctx.save();
  ctx.fillStyle = bellyPale;
  ctx.beginPath();
  ctx.moveTo(-98, -2);
  ctx.quadraticCurveTo(-76, 30, -44, 14);
  ctx.lineTo(-56, -4);
  ctx.closePath();
  ctx.fill();

  if (vhagar.throatGlow > 0.04) {
    ctx.globalCompositeOperation = 'lighter';
    const tg = ctx.createRadialGradient(-78, 8, 4, -78, 8, 38 + vhagar.throatGlow * 20);
    tg.addColorStop(0, `rgba(255, 240, 168, ${(vhagar.throatGlow * 0.95).toFixed(3)})`);
    tg.addColorStop(0.5, `rgba(255, 118, 24, ${(vhagar.throatGlow * 0.85).toFixed(3)})`);
    tg.addColorStop(1, 'rgba(200, 32, 10, 0)');
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.arc(-78, 8, 48, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Heavy ancient horned skull facing left
  ctx.save();
  ctx.translate(-108, -22);
  const jawOpen = vhagar.jawOpen * 0.55;

  // Inner molten mouth glow
  if (vhagar.jawOpen > 0.1 || vhagar.throatGlow > 0.3) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const mg = ctx.createRadialGradient(-18, 4, 2, -22, 4, 34);
    mg.addColorStop(0, 'rgba(255, 242, 175, 0.95)');
    mg.addColorStop(0.55, 'rgba(255, 118, 22, 0.72)');
    mg.addColorStop(1, 'rgba(180, 24, 10, 0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(-22, 4, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Thick ridged horns
  ctx.fillStyle = '#2d261a';
  ctx.beginPath();
  ctx.moveTo(4, -14);
  ctx.lineTo(38, -26);
  ctx.lineTo(14, -4);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(8, -2);
  ctx.lineTo(34, -8);
  ctx.lineTo(12, 8);
  ctx.closePath();
  ctx.fill();

  // Heavy lower jaw (snaps open!)
  ctx.save();
  ctx.rotate(-jawOpen);
  ctx.fillStyle = oliveDark;
  ctx.beginPath();
  ctx.moveTo(8, 4);
  ctx.lineTo(-30, 12);
  ctx.lineTo(-22, 22);
  ctx.lineTo(12, 18);
  ctx.closePath();
  ctx.fill();
  // Jagged teeth
  ctx.fillStyle = '#d6c8a2';
  for (let tx = -24; tx <= -6; tx += 9) {
    ctx.beginPath();
    ctx.moveTo(tx, 10);
    ctx.lineTo(tx + 3, 2);
    ctx.lineTo(tx + 6, 10);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Upper armored skull
  ctx.fillStyle = bronzeRidge;
  ctx.beginPath();
  ctx.moveTo(16, -16);
  ctx.lineTo(-14, -18);
  ctx.lineTo(-36, -4);
  ctx.lineTo(-32, 6);
  ctx.lineTo(14, 6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = oliveDark;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Ancient glowing eye
  ctx.fillStyle = vhagar.attack === 'lunge' ? '#ff6f28' : '#e6a838';
  ctx.beginPath();
  ctx.ellipse(-4, -8, 4.5, 2.8, 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 4. Massive near tattered battle-worn wing
  drawTatteredWing(ctx, -6, -18, 0.28 - flap * 0.54, 1.08, membraneNear, bronzeRidge, true);

  ctx.restore();
}

function drawTatteredWing(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  angle: number,
  size: number,
  membraneColor: string,
  boneColor: string,
  isNear: boolean,
): void {
  ctx.save();
  ctx.translate(ox, oy);
  ctx.rotate(angle);
  ctx.scale(size, size);

  const elbowX = 36;
  const elbowY = -58;
  const tipX = 112;
  const tipY = -142;

  // Jagged notched trailing edge showing decades of war
  ctx.fillStyle = membraneColor;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(elbowX, elbowY);
  ctx.lineTo(tipX, tipY);
  ctx.lineTo(96, -86);
  ctx.lineTo(114, -52);
  ctx.lineTo(80, -34); // battle tear notch
  ctx.lineTo(92, -6);
  ctx.lineTo(54, 2);   // battle tear notch
  ctx.lineTo(42, 26);
  ctx.lineTo(14, 16);
  ctx.closePath();
  ctx.fill();

  // Battle-torn hole cutouts in ancient wing membrane
  if (isNear) {
    ctx.save();
    ctx.fillStyle = 'rgba(182, 62, 34, 0.58)';
    ctx.beginPath();
    ctx.ellipse(66, -68, 7, 13, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(58, -22, 6, 9, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Thick bone fingers
  ctx.strokeStyle = boneColor;
  ctx.lineWidth = isNear ? 7 : 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(elbowX, elbowY);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();

  ctx.lineWidth = 2.6;
  ctx.strokeStyle = isNear ? 'rgba(148, 132, 86, 0.45)' : 'rgba(62, 64, 42, 0.4)';
  for (const [rx, ry] of [
    [114, -52],
    [92, -6],
    [42, 26],
  ]) {
    ctx.beginPath();
    ctx.moveTo(elbowX, elbowY);
    ctx.lineTo(rx, ry);
    ctx.stroke();
  }

  ctx.restore();
}

function drawPickup(ctx: CanvasRenderingContext2D, pickup: Pickup, time: number): void {
  const pulse = 1 + Math.sin(time * 6 + pickup.bobPhase) * 0.12;
  ctx.save();
  ctx.translate(pickup.x, pickup.y + Math.sin(time * 3.5 + pickup.bobPhase) * 5);
  ctx.scale(pulse, pulse);

  // Soft amber-crimson aura
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const aura = ctx.createRadialGradient(0, 0, 2, 0, 0, 28);
  aura.addColorStop(0, 'rgba(255, 224, 152, 0.72)');
  aura.addColorStop(0.55, 'rgba(218, 56, 48, 0.42)');
  aura.addColorStop(1, 'rgba(200, 30, 30, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Golden chalice/ember drop diamond
  ctx.fillStyle = '#cf272e';
  ctx.strokeStyle = '#f2be6b';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.lineTo(11, 0);
  ctx.lineTo(0, 13);
  ctx.lineTo(-11, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Crisp inner vitality cross
  ctx.fillStyle = '#fff2d0';
  ctx.fillRect(-2, -6, 4, 12);
  ctx.fillRect(-6, -2, 12, 4);

  ctx.restore();
}

function drawProjectile(ctx: CanvasRenderingContext2D, p: Projectile, time: number): void {
  ctx.save();
  ctx.translate(p.x, p.y);

  if (p.kind === 'arrow') {
    ctx.rotate(p.angle);
    // Flaming arrow tail
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(255, 138, 36, 0.8)';
    ctx.beginPath();
    ctx.ellipse(-6, 0, 12, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = '#2d1a0e';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.lineTo(12, 0);
    ctx.stroke();

    ctx.fillStyle = '#ffd67a';
    ctx.beginPath();
    ctx.arc(10, 0, 4, 0, Math.PI * 2);
    ctx.fill();
  } else if (p.kind === 'bolt') {
    ctx.rotate(p.angle);
    // Heavy scorpion bolt with glowing ember wake
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(255, 108, 34, 0.65)';
    ctx.beginPath();
    ctx.ellipse(-10, 0, 22, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = '#1c1816';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-22, 0);
    ctx.lineTo(18, 0);
    ctx.stroke();

    ctx.fillStyle = '#e5e9ed';
    ctx.beginPath();
    ctx.moveTo(26, 0);
    ctx.lineTo(12, -6);
    ctx.lineTo(12, 6);
    ctx.closePath();
    ctx.fill();
  } else if (p.kind === 'ember') {
    const flicker = 0.88 + Math.sin(time * 24 + p.id) * 0.14;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, 0, 1, 0, 0, p.radius * 2.1 * flicker);
    g.addColorStop(0, 'rgba(255, 240, 165, 0.95)');
    g.addColorStop(0.45, 'rgba(255, 118, 24, 0.85)');
    g.addColorStop(1, 'rgba(180, 28, 12, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, p.radius * 2.1 * flicker, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (p.kind === 'shockwave') {
    const progress = 1 - p.life / p.maxLife;
    ctx.strokeStyle = `rgba(255, 222, 148, ${(1 - progress) * 0.78})`;
    ctx.lineWidth = Math.max(2, (1 - progress) * 10);
    ctx.beginPath();
    ctx.arc(0, 0, p.radius, -Math.PI * 0.85, Math.PI * 0.85);
    ctx.stroke();
  }

  ctx.restore();
}

function drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[]): void {
  // Normal blend pass (smoke, splinters, ash, rain, splash)
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    if (!p.active || p.kind === 'fire' || p.kind === 'vhagarFire' || p.kind === 'spark' || p.kind === 'heal') {
      continue;
    }
    const t = clamp(1 - p.life / p.maxLife, 0, 1);
    const size = lerp(p.size, p.endSize, t);
    const alpha = p.alpha * (1 - t);
    if (alpha <= 0.01) continue;

    ctx.save();
    ctx.globalAlpha = alpha;
    if (p.kind === 'rain') {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + p.vx * 0.032, p.y + p.vy * 0.032);
      ctx.stroke();
    } else if (p.kind === 'splinter') {
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;
      ctx.fillRect(-size, -size * 0.25, size * 2, size * 0.5);
    } else if (p.kind === 'ring') {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = Math.max(1.5, (1 - t) * 7);
      ctx.beginPath();
      ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.8, size), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Additive glow pass (dragonfire, Vhagar inferno, sparks, heal motes)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    if (!p.active) continue;
    if (p.kind !== 'fire' && p.kind !== 'vhagarFire' && p.kind !== 'spark' && p.kind !== 'heal') {
      continue;
    }
    const t = clamp(1 - p.life / p.maxLife, 0, 1);
    const size = lerp(p.size, p.endSize, t);
    const alpha = p.alpha * (1 - t * t);
    if (alpha <= 0.01) continue;

    ctx.globalAlpha = alpha;
    if (p.kind === 'fire') {
      // Shift color smoothly from white-gold -> orange -> deep crimson
      ctx.fillStyle = t < 0.22 ? '#fff4b8' : t < 0.55 ? '#ff9628' : '#d62e14';
    } else if (p.kind === 'vhagarFire') {
      ctx.fillStyle = t < 0.2 ? '#fff0c2' : t < 0.52 ? '#ff7c1c' : '#a81c0c';
    } else {
      ctx.fillStyle = p.color;
    }
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(1, size), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
