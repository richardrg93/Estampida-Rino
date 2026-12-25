import type {FruitVariant, ObstacleKind} from '../types';
import {
  isPupVehicle,
  type AnimalId,
  type RhinoSkinDef,
  type WorldThemeDef,
} from '../utils/shop';

const INK = '#18100c';

const SPRITE_KEYS = [
  'pup_police',
  'pup_fire',
  'pup_pilot',
  'pup_builder',
  'pup_eco',
  'pup_aqua',
  'rhino',
  'wolf',
  'trex',
  'triceratops',
  'stego',
  'lion',
  'fruit_watermelon',
  'fruit_pineapple',
  'fruit_banana',
  'obs_crate',
  'obs_trampoline',
  'obs_portal',
  'tree_savanna',
  'tree_snow',
  'tree_jungle',
  'obs_tent',
  'obs_boulder',
  'obs_ramp',
  'obs_barricade',
  'obs_jeep',
  'pet_bird',
  'obs_iceberg',
  'obs_totem',
  'obs_obsidian',
] as const;

const SPRITE_CACHE = new Map<string, HTMLImageElement>();
let spritesBooted = false;

function ensureSpritesLoaded(): void {
  if (spritesBooted || typeof window === 'undefined') return;
  spritesBooted = true;
  for (const key of SPRITE_KEYS) {
    const img = new Image();
    img.decoding = 'async';
    img.src = `./sprites/${key}.png`;
    SPRITE_CACHE.set(key, img);
  }
}

function getReadySprite(key: string): HTMLImageElement | null {
  ensureSpritesLoaded();
  const img = SPRITE_CACHE.get(key);
  if (img && img.complete && img.naturalWidth > 0) return img;
  return null;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawOutlinedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  lineW = 3,
) {
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = lineW;
  ctx.strokeStyle = INK;
  ctx.stroke();
}

function drawOutlinedCircle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  fill: string,
  lineW = 3,
) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = lineW;
  ctx.strokeStyle = INK;
  ctx.stroke();
}

/** Draws any of the 12 playable heroes (6 Rescue Pup Vehicles + 6 Wild Animals/Dinos) in crisp 2D Cartoon style! */
export function drawCartoonHero(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  opts: {
    animal: AnimalId;
    skin: RhinoSkinDef;
    t: number;
    steer: number;
    stampede: boolean;
    nitroActive: boolean;
    flipAngle: number;
    reverse: boolean;
    grounded: boolean;
    blinkOff?: boolean;
    label?: string;
  },
) {
  if (opts.blinkOff) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Tilt slightly when steering + full 360° cartoon flip!
  ctx.rotate(opts.steer * 0.14 + (opts.flipAngle ? -opts.flipAngle : 0));

  const bob = opts.grounded ? Math.abs(Math.sin(opts.t * 14)) * 4 : 0;
  ctx.translate(0, -bob);

  // Golden Stampede Halo
  if (opts.stampede) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, -34, 56 + Math.sin(opts.t * 18) * 5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(251, 191, 36, 0.28)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#fde047';
    ctx.stroke();
    ctx.restore();
  }

  // Blazing Rocket Nitro Flames behind exhaust!
  if (opts.nitroActive || opts.stampede) {
    const fl = 22 + Math.sin(opts.t * 32) * 10;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-20, -10);
    ctx.lineTo(0, 18 + fl);
    ctx.lineTo(20, -10);
    ctx.closePath();
    ctx.fillStyle = '#f97316';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = INK;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-11, -10);
    ctx.lineTo(0, 10 + fl * 0.72);
    ctx.lineTo(11, -10);
    ctx.closePath();
    ctx.fillStyle = '#38bdf8';
    ctx.fill();
    ctx.restore();
  }

  const heroSprite = getReadySprite(opts.animal);
  if (heroSprite) {
    // Lively cartoon squash-and-stretch + reverse mirror flip on the crisp illustrated sprite!
    ctx.save();
    const squash = opts.grounded ? 1 + Math.sin(opts.t * 16) * 0.045 : 1.06;
    const stretchX = opts.grounded ? 1 / Math.sqrt(squash) : 0.94;
    if (opts.reverse) ctx.scale(-stretchX, squash);
    else ctx.scale(stretchX, squash);
    const drawW = isPupVehicle(opts.animal) ? 132 : 126;
    const drawH = (heroSprite.naturalHeight / heroSprite.naturalWidth) * drawW;
    ctx.drawImage(heroSprite, -drawW / 2, -drawH + 6, drawW, drawH);
    ctx.restore();
  } else if (isPupVehicle(opts.animal)) {
    drawCartoonPupVehicle(ctx, opts.animal, opts.t, opts.reverse);
  } else {
    drawCartoonWildAnimal(ctx, opts.animal, opts.skin, opts.t, opts.reverse, opts.stampede);
  }

  // Optional multiplayer rival nameplate
  if (opts.label) {
    ctx.save();
    ctx.font = '900 13px Nunito, sans-serif';
    const w = Math.max(54, ctx.measureText(opts.label).width + 16);
    drawOutlinedRect(ctx, -w / 2, -104, w, 22, 10, '#0ea5e9', 2.5);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(opts.label, 0, -93);
    ctx.restore();
  }

  ctx.restore();
}

function drawCartoonPupVehicle(
  ctx: CanvasRenderingContext2D,
  animal: AnimalId,
  t: number,
  reverse: boolean,
) {
  const cfg =
    animal === 'pup_police'
      ? {main: '#2563eb', dark: '#1e3a8a', accent: '#38bdf8', fur: '#92400e', snout: '#f59e0b', hat: '#1d4ed8', badge: '🚔'}
      : animal === 'pup_fire'
        ? {main: '#dc2626', dark: '#991b1b', accent: '#f8fafc', fur: '#f8fafc', snout: '#f1f5f9', hat: '#ef4444', badge: '🚒'}
        : animal === 'pup_pilot'
          ? {main: '#ec4899', dark: '#9d174d', accent: '#fbcfe8', fur: '#d97706', snout: '#fde68a', hat: '#f472b6', badge: '🚁'}
          : animal === 'pup_builder'
            ? {main: '#f59e0b', dark: '#1e293b', accent: '#fde047', fur: '#b45309', snout: '#f8fafc', hat: '#facc15', badge: '🚧'}
            : animal === 'pup_eco'
              ? {main: '#16a34a', dark: '#14532d', accent: '#86efac', fur: '#64748b', snout: '#e2e8f0', hat: '#22c55e', badge: '♻️'}
              : {main: '#ea580c', dark: '#1e293b', accent: '#38bdf8', fur: '#78350f', snout: '#d97706', hat: '#fb923c', badge: '🌊'};

  // Side wings for Helicopter Pup!
  if (animal === 'pup_pilot') {
    drawOutlinedRect(ctx, -60, -34, 120, 12, 6, '#f472b6', 3);
  }

  // Chunky Tires (left & right)
  drawOutlinedRect(ctx, -46, -24, 16, 24, 5, '#1e293b', 3);
  drawOutlinedRect(ctx, 30, -24, 16, 24, 5, '#1e293b', 3);
  // Tire tread motion lines
  const tread = (t * 24) % 8;
  ctx.fillStyle = '#64748b';
  ctx.fillRect(-43, -20 + tread, 10, 3);
  ctx.fillRect(33, -20 + tread, 10, 3);

  // Vehicle Main Body (rounded cartoon chassis!)
  drawOutlinedRect(ctx, -38, -42, 76, 32, 12, cfg.main, 3.5);
  // Bright bumper / trim stripe
  drawOutlinedRect(ctx, -40, -22, 80, 11, 5, cfg.dark, 3);
  // Taillights / Headlights
  drawOutlinedCircle(ctx, -26, -28, 5.5, reverse ? '#fef08a' : '#ff2e4c', 2.2);
  drawOutlinedCircle(ctx, 26, -28, 5.5, reverse ? '#fef08a' : '#ff2e4c', 2.2);

  // Unique Vehicle Gear
  if (animal === 'pup_police') {
    const flash = Math.floor(t * 10) % 2 === 0;
    drawOutlinedRect(ctx, -18, -50, 18, 10, 3, flash ? '#38bdf8' : '#1e40af', 2.5);
    drawOutlinedRect(ctx, 0, -50, 18, 10, 3, flash ? '#991b1b' : '#ff2e4c', 2.5);
  } else if (animal === 'pup_fire') {
    // White Fire Ladder
    drawOutlinedRect(ctx, -16, -54, 32, 14, 4, '#f8fafc', 2.5);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-12, -50, 24, 3);
    ctx.fillRect(-12, -45, 24, 3);
  } else if (animal === 'pup_builder') {
    // Yellow/Black Hazard Stripes
    drawOutlinedRect(ctx, -30, -37, 60, 8, 3, '#facc15', 2);
  } else if (animal === 'pup_eco') {
    drawOutlinedRect(ctx, -26, -52, 52, 14, 5, '#4ade80', 2.5);
  } else if (animal === 'pup_aqua') {
    // Hovercraft Turbo Fan
    drawOutlinedCircle(ctx, 0, -34, 15, '#38bdf8', 3);
    ctx.save();
    ctx.translate(0, -34);
    ctx.rotate(t * 16);
    drawOutlinedRect(ctx, -11, -3, 22, 6, 2, '#f8fafc', 2);
    ctx.restore();
  }

  // --- CUTE CARTOON PUPPY DRIVER ON TOP! ---
  // Rescue Vest
  drawOutlinedRect(ctx, -17, -60, 34, 22, 8, cfg.main, 3);
  // Puppy Floppy Ears
  const earWiggle = Math.sin(t * 12) * 0.12;
  ctx.save();
  ctx.translate(-21, -68);
  ctx.rotate(0.25 + earWiggle);
  drawOutlinedRect(ctx, -7, -2, 12, 22, 6, animal === 'pup_fire' ? '#18181b' : cfg.fur, 2.5);
  ctx.restore();
  ctx.save();
  ctx.translate(21, -68);
  ctx.rotate(-0.25 - earWiggle);
  drawOutlinedRect(ctx, -5, -2, 12, 22, 6, animal === 'pup_fire' ? '#18181b' : cfg.fur, 2.5);
  ctx.restore();

  // Puppy Head
  drawOutlinedCircle(ctx, 0, -68, 20, cfg.fur, 3);
  if (animal === 'pup_fire') {
    // Cute Dalmatian spots
    ctx.fillStyle = '#18181b';
    ctx.beginPath();
    ctx.arc(-9, -70, 4, 0, Math.PI * 2);
    ctx.arc(10, -64, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Face (shown big & smiling when in reverse OR peeking warmly!)
  if (reverse) {
    drawOutlinedCircle(ctx, 0, -63, 9, cfg.snout, 2);
    drawOutlinedCircle(ctx, -7, -71, 4, '#ffffff', 1.8);
    drawOutlinedCircle(ctx, 7, -71, 4, '#ffffff', 1.8);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(-7, -71, 2.2, 0, Math.PI * 2);
    ctx.arc(7, -71, 2.2, 0, Math.PI * 2);
    ctx.arc(0, -65, 3.5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Cute side-peek eyes so kids see the puppy's charm even from behind!
    drawOutlinedCircle(ctx, -11, -70, 3.2, '#0f172a', 1.5);
    drawOutlinedCircle(ctx, 11, -70, 3.2, '#0f172a', 1.5);
  }

  // Rescue Helmet / Cap on Top!
  drawOutlinedRect(ctx, -21, -92, 42, 15, 7, cfg.hat, 3);
  drawOutlinedRect(ctx, -14, -84, 28, 6, 3, cfg.accent, 2);

  // Spinning Helicopter Rotor on top for Pilot Pup!
  if (animal === 'pup_pilot') {
    const rw = 44 * Math.abs(Math.cos(t * 22)) + 14;
    drawOutlinedRect(ctx, -rw, -100, rw * 2, 6, 3, '#f8fafc', 2.2);
  }
}

function drawCartoonWildAnimal(
  ctx: CanvasRenderingContext2D,
  animal: AnimalId,
  skin: RhinoSkinDef,
  t: number,
  reverse: boolean,
  stampede: boolean,
) {
  const cBody = stampede
    ? '#f59e0b'
    : skin.id !== 'classic' || animal === 'rhino'
      ? skin.body
      : animal === 'wolf'
        ? '#64748b'
        : animal === 'trex'
          ? '#16a34a'
          : animal === 'triceratops'
            ? '#0d9488'
            : animal === 'stego'
              ? '#0284c7'
              : '#d97706';
  const cDark = stampede
    ? '#b45309'
    : skin.id !== 'classic' || animal === 'rhino'
      ? skin.dark
      : animal === 'wolf'
        ? '#334155'
        : animal === 'trex'
          ? '#14532d'
          : animal === 'triceratops'
            ? '#115e59'
            : animal === 'stego'
              ? '#1e3a8a'
              : '#78350f';

  const stride = Math.sin(t * 16) * 7;

  // Cartoon Legs
  drawOutlinedRect(ctx, -28, -22 + stride * 0.5, 16, 22, 6, cDark, 3);
  drawOutlinedRect(ctx, 12, -22 - stride * 0.5, 16, 22, 6, cDark, 3);

  // Chunky Rounded Torso
  drawOutlinedRect(ctx, -34, -56, 68, 42, 18, cBody, 3.5);
  // Highlight shine on back
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  roundRectPath(ctx, -22, -50, 44, 12, 6);
  ctx.fill();

  // Spider-Rino Emblem!
  if (skin.id === 'spider') {
    drawOutlinedCircle(ctx, 0, -36, 7, '#0f172a', 2);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(-14, -36 + i * 6);
      ctx.lineTo(14, -36 + i * 6);
      ctx.stroke();
    }
  }

  // Species-specific silhouette details (Stego plates, Lion mane, Triceratops frill, Rhino horn)
  if (animal === 'stego') {
    for (let i = -2; i <= 2; i++) {
      drawOutlinedRect(ctx, i * 11 - 4, -68 - (i === 0 ? 6 : 0), 8, 16, 3, '#4ade80', 2.5);
    }
  } else if (animal === 'lion') {
    drawOutlinedCircle(ctx, 0, -64, 28, '#78350f', 3.5);
  } else if (animal === 'triceratops') {
    drawOutlinedRect(ctx, -30, -82, 60, 26, 10, cDark, 3);
  }

  // Head
  drawOutlinedCircle(ctx, 0, -64, 21, cBody, 3.5);

  // Ears
  drawOutlinedCircle(ctx, -18, -80, 7, cDark, 2.5);
  drawOutlinedCircle(ctx, 18, -80, 7, cDark, 2.5);

  // Horn (Rhino / Triceratops)
  if (animal === 'rhino' || animal === 'triceratops') {
    ctx.beginPath();
    ctx.moveTo(-8, -78);
    ctx.lineTo(0, -100);
    ctx.lineTo(8, -78);
    ctx.closePath();
    ctx.fillStyle = stampede ? '#fde047' : skin.horn;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }

  // Expressive Cartoon Eyes (super clear when facing camera in reverse!)
  if (reverse) {
    drawOutlinedCircle(ctx, -8, -66, 5, '#ffffff', 2);
    drawOutlinedCircle(ctx, 8, -66, 5, '#ffffff', 2);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(-8, -66, 2.5, 0, Math.PI * 2);
    ctx.arc(8, -66, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Wagging Tail
  ctx.save();
  ctx.translate(0, -24);
  ctx.rotate(Math.sin(t * 14) * 0.45);
  drawOutlinedRect(ctx, -4, 0, 8, 18, 4, cDark, 2.5);
  ctx.restore();
}

/** Draws crisp, colorful 2D Cartoon obstacles, fruits, portals, and finish arches! */
export function drawCartoonObstacle(
  ctx: CanvasRenderingContext2D,
  kind: ObstacleKind,
  x: number,
  y: number,
  scale: number,
  t: number,
  world: WorldThemeDef,
  fruitKind: FruitVariant = 'berry',
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  if (kind === 'worldPortal') {
    const portalSp = getReadySprite('obs_portal');
    if (portalSp) {
      const pulse = 1 + Math.sin(t * 7) * 0.04;
      const w = 185 * pulse;
      const h = (portalSp.naturalHeight / portalSp.naturalWidth) * w;
      ctx.drawImage(portalSp, -w / 2, -h + 8, w, h);
      ctx.restore();
      return;
    }
    // Swirling Cartoon Dimension Portal Archway!
    const grad = ctx.createRadialGradient(0, -68, 8, 0, -68, 88);
    grad.addColorStop(0, '#f0abfc');
    grad.addColorStop(0.55, '#22d3ee');
    grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, -68, 88, 0, Math.PI * 2);
    ctx.fill();
    drawOutlinedRect(ctx, -120, -132, 24, 132, 8, '#0ea5e9', 4);
    drawOutlinedRect(ctx, 96, -132, 24, 132, 8, '#0ea5e9', 4);
    drawOutlinedRect(ctx, -128, -148, 256, 26, 10, '#c026d3', 4);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 16px Nunito, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🌀 PORTAL 🌀', 0, -130);
    ctx.restore();
    return;
  }

  if (kind === 'finishLine') {
    drawOutlinedRect(ctx, -124, -135, 22, 135, 6, '#f59e0b', 4);
    drawOutlinedRect(ctx, 102, -135, 22, 135, 6, '#f59e0b', 4);
    for (let i = 0; i < 10; i++) {
      drawOutlinedRect(
        ctx,
        -112 + i * 22.4,
        -148,
        22.4,
        24,
        2,
        i % 2 === 0 ? '#ffffff' : '#0f172a',
        2.5,
      );
    }
    ctx.restore();
    return;
  }

  if (kind === 'fruit') {
    const bob = Math.sin(t * 5) * 6;
    ctx.translate(0, -32 + bob);
    const fruitKey =
      fruitKind === 'watermelon'
        ? 'fruit_watermelon'
        : fruitKind === 'pineapple'
          ? 'fruit_pineapple'
          : fruitKind === 'banana'
            ? 'fruit_banana'
            : '';
    const fruitSp = fruitKey ? getReadySprite(fruitKey) : null;
    if (fruitSp) {
      const w = fruitKind === 'pineapple' ? 46 : 62;
      const h = (fruitSp.naturalHeight / fruitSp.naturalWidth) * w;
      ctx.rotate(Math.sin(t * 4) * 0.1);
      ctx.drawImage(fruitSp, -w / 2, -h / 2, w, h);
      ctx.restore();
      return;
    }
    if (fruitKind === 'watermelon') {
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI);
      ctx.closePath();
      ctx.fillStyle = '#15803d';
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -1, 18, 0, Math.PI);
      ctx.closePath();
      ctx.fillStyle = '#ef4444';
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-7, 4, 3, 4);
      ctx.fillRect(0, 7, 3, 4);
      ctx.fillRect(6, 4, 3, 4);
    } else if (fruitKind === 'banana') {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, -4, 18, 0.3, Math.PI - 0.3);
      ctx.stroke();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 9;
      ctx.stroke();
    } else if (fruitKind === 'pineapple') {
      drawOutlinedRect(ctx, -14, -14, 28, 30, 10, '#f97316', 3);
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.moveTo(-12, -14);
      ctx.lineTo(0, -32);
      ctx.lineTo(12, -14);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = INK;
      ctx.stroke();
    } else if (fruitKind === 'rainbow') {
      const hue = Math.floor((t * 180) % 360);
      drawOutlinedCircle(ctx, 0, 0, 23, `hsl(${hue}, 95%, 60%)`, 3.5);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('★', 0, 1);
    } else {
      drawOutlinedCircle(ctx, 0, 0, 18, '#d946ef', 3);
      drawOutlinedRect(ctx, -7, -24, 14, 8, 4, '#4ade80', 2.2);
    }
    ctx.restore();
    return;
  }

  if (kind === 'heartPickup') {
    const bob = Math.sin(t * 5) * 6;
    ctx.translate(0, -32 + bob);
    drawOutlinedCircle(ctx, 0, 0, 20, '#ef4444', 3.5);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('♥', 0, 1);
    ctx.restore();
    return;
  }

  if (kind === 'magnetPickup') {
    const bob = Math.sin(t * 5) * 6;
    ctx.translate(0, -32 + bob);
    drawOutlinedCircle(ctx, 0, 0, 20, '#06b6d4', 3.5);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🧲', 0, 1);
    ctx.restore();
    return;
  }

  if (kind === 'trampoline') {
    const trampSp = getReadySprite('obs_trampoline');
    if (trampSp) {
      const w = 96;
      const h = (trampSp.naturalHeight / trampSp.naturalWidth) * w;
      ctx.drawImage(trampSp, -w / 2, -h + 6, w, h);
      ctx.restore();
      return;
    }
    drawOutlinedRect(ctx, -38, -14, 76, 14, 7, '#22d3ee', 3);
    drawOutlinedRect(ctx, -30, -20, 60, 10, 5, '#ef4444', 3);
    ctx.restore();
    return;
  }

  if (kind === 'ramp') {
    const rampSp = getReadySprite('obs_ramp');
    if (rampSp) {
      const w = 96;
      const h = (rampSp.naturalHeight / rampSp.naturalWidth) * w;
      ctx.drawImage(rampSp, -w / 2, -h + 6, w, h);
      ctx.restore();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(-36, 0);
    ctx.lineTo(36, 0);
    ctx.lineTo(28, -32);
    ctx.lineTo(-28, -32);
    ctx.closePath();
    ctx.fillStyle = '#2563eb';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.fillStyle = '#4ade80';
    ctx.font = '900 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('▲', 0, -9);
    ctx.restore();
    return;
  }

  if (kind === 'crate' || kind === 'sandstone') {
    if (kind === 'crate') {
      const crateSp = getReadySprite('obs_crate');
      if (crateSp) {
        const w = 72;
        const h = (crateSp.naturalHeight / crateSp.naturalWidth) * w;
        ctx.drawImage(crateSp, -w / 2, -h + 4, w, h);
        ctx.restore();
        return;
      }
    }
    const col = kind === 'sandstone' ? '#0d9488' : '#b45309';
    drawOutlinedRect(ctx, -26, -48, 52, 48, 7, col, 3.5);
    ctx.strokeStyle = kind === 'sandstone' ? '#67e8f9' : '#fde68a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-20, -42);
    ctx.lineTo(20, -6);
    ctx.moveTo(20, -42);
    ctx.lineTo(-20, -6);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (kind === 'fence') {
    drawOutlinedRect(ctx, -44, -36, 88, 12, 4, '#dc2626', 3);
    drawOutlinedRect(ctx, -44, -20, 88, 12, 4, '#f8fafc', 3);
    ctx.restore();
    return;
  }

  if (kind === 'tent' || kind === 'campGate') {
    const tentSp = getReadySprite('obs_tent');
    if (tentSp) {
      const w = kind === 'campGate' ? 148 : 112;
      const h = (tentSp.naturalHeight / tentSp.naturalWidth) * w;
      ctx.drawImage(tentSp, -w / 2, -h + 6, w, h);
      ctx.restore();
      return;
    }
    const w = kind === 'campGate' ? 68 : 44;
    ctx.beginPath();
    ctx.moveTo(-w, 0);
    ctx.lineTo(0, -68);
    ctx.lineTo(w, 0);
    ctx.closePath();
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = INK;
    ctx.stroke();
    drawOutlinedRect(ctx, -14, -28, 28, 28, 4, '#ef4444', 3);
    ctx.restore();
    return;
  }

  if (kind === 'explorer') {
    const wave = Math.sin(t * 12) * 8;
    drawOutlinedRect(ctx, -14, -36, 28, 28, 6, '#15803d', 3);
    drawOutlinedCircle(ctx, 0, -48, 13, '#f1b58d', 3);
    drawOutlinedRect(ctx, -18, -62, 36, 9, 4, '#0f766e', 2.5);
    drawOutlinedRect(ctx, -26, -44 + wave * 0.4, 10, 18, 4, '#f8fafc', 2.5);
    drawOutlinedRect(ctx, 16, -44 - wave * 0.4, 10, 18, 4, '#f8fafc', 2.5);
    ctx.restore();
    return;
  }

  if (kind === 'jeep') {
    const jeepSp = getReadySprite('obs_jeep');
    if (jeepSp) {
      const w = 114;
      const h = (jeepSp.naturalHeight / jeepSp.naturalWidth) * w;
      ctx.drawImage(jeepSp, -w / 2, -h + 8, w, h);
      ctx.restore();
      return;
    }
    drawOutlinedRect(ctx, -44, -46, 88, 36, 10, '#dc2626', 3.5);
    drawOutlinedRect(ctx, -32, -62, 64, 20, 6, '#7dd3fc', 3);
    drawOutlinedCircle(ctx, -28, -26, 7, '#fef08a', 2.5);
    drawOutlinedCircle(ctx, 28, -26, 7, '#fef08a', 2.5);
    drawOutlinedRect(ctx, -48, -16, 16, 16, 4, '#18181b', 3);
    drawOutlinedRect(ctx, 32, -16, 16, 16, 4, '#18181b', 3);
    ctx.restore();
    return;
  }

  if (kind === 'mud') {
    ctx.beginPath();
    ctx.ellipse(0, -6, 48, 16, 0, 0, Math.PI * 2);
    ctx.fillStyle = world.mudRim;
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#ff2e4c';
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, -6, 38, 11, 0, 0, Math.PI * 2);
    ctx.fillStyle = world.mudCenter;
    ctx.fill();
    ctx.restore();
    return;
  }

  if (kind === 'barricade') {
    const barSp = getReadySprite('obs_barricade');
    if (barSp) {
      const w = 104;
      const h = (barSp.naturalHeight / barSp.naturalWidth) * w;
      ctx.drawImage(barSp, -w / 2, -h + 6, w, h);
      ctx.restore();
      return;
    }
    drawOutlinedRect(ctx, -44, -36, 88, 32, 6, world.barricadeFrame, 3.5);
    drawOutlinedRect(ctx, -44, -26, 88, 10, 3, world.barricadeStripe, 2.5);
    for (let sx = -30; sx <= 30; sx += 20) {
      ctx.beginPath();
      ctx.moveTo(sx - 7, -36);
      ctx.lineTo(sx, -54);
      ctx.lineTo(sx + 7, -36);
      ctx.closePath();
      ctx.fillStyle = '#ff2e4c';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = INK;
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // World-specific main hazard ('boulder' | 'boulderGiant' | 'rollingBoulder')
  const r = kind === 'boulderGiant' ? 38 : 28;
  const wid = world.id;
  // Always-visible red danger shadow ring under hazard
  ctx.beginPath();
  ctx.ellipse(0, -4, r * 1.15, r * 0.35, 0, 0, Math.PI * 2);
  ctx.strokeStyle = '#ff2e4c';
  ctx.lineWidth = 4;
  ctx.stroke();

  const hazardSpriteKey =
    wid === 'snow'
      ? 'obs_iceberg'
      : wid === 'jungle'
        ? 'obs_totem'
        : wid === 'volcano'
          ? 'obs_obsidian'
          : wid === 'savanna'
            ? 'obs_boulder'
            : '';
  const hazSp = hazardSpriteKey ? getReadySprite(hazardSpriteKey) : null;
  if (hazSp) {
    const w = kind === 'boulderGiant' ? 108 : 82;
    const h = (hazSp.naturalHeight / hazSp.naturalWidth) * w;
    if (kind === 'rollingBoulder') {
      ctx.translate(0, -h * 0.45);
      ctx.rotate(t * 7);
      ctx.drawImage(hazSp, -w / 2, -h / 2, w, h);
    } else {
      ctx.drawImage(hazSp, -w / 2, -h + 6, w, h);
    }
    ctx.restore();
    return;
  }

  if (wid === 'snow') {
    // Deep Navy Ice Spire
    ctx.beginPath();
    ctx.moveTo(-r, -2);
    ctx.lineTo(0, -r * 2.1);
    ctx.lineTo(r, -2);
    ctx.closePath();
    ctx.fillStyle = '#0c4a6e';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = INK;
    ctx.stroke();
  } else if (wid === 'jungle') {
    // Dark Mahogany Totem
    drawOutlinedRect(ctx, -r * 0.72, -r * 1.8, r * 1.44, r * 1.8, 8, '#3b1808', 3.5);
    drawOutlinedCircle(ctx, -8, -r * 1.1, 4.5, '#ff2e4c', 1.5);
    drawOutlinedCircle(ctx, 8, -r * 1.1, 4.5, '#ff2e4c', 1.5);
  } else if (wid === 'volcano') {
    // Black Obsidian + Magma Core
    drawOutlinedCircle(ctx, 0, -r, r, '#09090b', 3.5);
    drawOutlinedCircle(ctx, 0, -r, r * 0.45, '#ff5500', 2);
  } else if (wid === 'neon') {
    // Bright White/Magenta Cyber Tower
    drawOutlinedRect(ctx, -r * 0.8, -r * 1.8, r * 1.6, r * 1.8, 8, '#f8fafc', 3.5);
    drawOutlinedRect(ctx, -r * 0.9, -r * 1.2, r * 1.8, 10, 4, '#ff2e4c', 2.5);
  } else {
    // Savanna Granite Stone (exclusive to Savanna!)
    drawOutlinedCircle(ctx, 0, -r * 0.9, r, '#334155', 3.5);
    drawOutlinedCircle(ctx, r * 0.35, -r * 0.65, r * 0.48, '#1e293b', 3);
  }

  ctx.restore();
}

/** Draws an illustrated biome tree along the roadside! */
export function drawCartoonTree(
  ctx: CanvasRenderingContext2D,
  world: WorldThemeDef,
  x: number,
  y: number,
  scale: number,
) {
  const key =
    world.id === 'snow'
      ? 'tree_snow'
      : world.id === 'jungle'
        ? 'tree_jungle'
        : 'tree_savanna';
  const sp = getReadySprite(key);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  // Soft ground shadow under tree
  ctx.fillStyle = 'rgba(24, 16, 12, 0.22)';
  ctx.beginPath();
  ctx.ellipse(0, -2, 34, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  if (sp) {
    const w = world.id === 'savanna' ? 116 : 96;
    const h = (sp.naturalHeight / sp.naturalWidth) * w;
    ctx.drawImage(sp, -w / 2, -h + 6, w, h);
  } else {
    ctx.fillStyle = world.barkColor;
    ctx.fillRect(-7, -42, 14, 42);
    ctx.fillStyle = world.leafColor;
    ctx.beginPath();
    ctx.ellipse(0, -52, 34, 18, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Draws the adorable illustrated flying baby bird mascot beside the player! */
export function drawCartoonPet(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  t: number,
) {
  const sp = getReadySprite('pet_bird');
  ctx.save();
  ctx.translate(x, y + Math.sin(t * 6.5) * 7);
  ctx.scale(scale, scale);
  ctx.rotate(Math.sin(t * 5) * 0.1);
  if (sp) {
    const w = 44;
    const h = (sp.naturalHeight / sp.naturalWidth) * w;
    ctx.drawImage(sp, -w / 2, -h / 2, w, h);
  } else {
    drawOutlinedCircle(ctx, 0, 0, 10, '#38bdf8', 2.5);
  }
  ctx.restore();
}
