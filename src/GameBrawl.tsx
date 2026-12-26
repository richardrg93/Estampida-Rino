import {Canvas, useFrame, useThree} from '@react-three/fiber';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import * as THREE from 'three';
import {THEME} from './constants';
import {RhinoModel, type RhinoAnimRefs} from './components/SavannaModels';
import {gameAudio} from './utils/helper';
import {haptics} from './utils/haptics';
import {
  ANIMAL_CATALOG,
  getAnimalById,
  getSkinById,
  pickArcadeBots,
  type AnimalId,
  type RhinoSkinDef,
  type WorldThemeDef,
} from './utils/shop';

export type BrawlSubMode = 'duel' | 'royale';

export interface BrawlDamagePopup {
  id: number;
  text: string;
  xPct: number;
  yPct: number;
  tone: 'hit' | 'crit' | 'heal';
}

export interface BrawlHudState {
  playerHp: number;
  playerMaxHp: number;
  playerShield: boolean;
  aliveCount: number;
  totalCount: number;
  kills: number;
  timeSec: number;
  p1Cd: number;
  p2Cd: number;
  nearestArrow: {angleDeg: number; emoji: string; dist: number} | null;
  fighters: Array<{
    id: string;
    name: string;
    emoji: string;
    hp: number;
    maxHp: number;
    isPlayer: boolean;
    alive: boolean;
  }>;
  toast: string;
  ended: boolean;
  won: boolean;
  rank: number;
  rewardFruits: number;
}

interface FighterSim {
  id: string;
  name: string;
  animalId: AnimalId;
  emoji: string;
  skin: RhinoSkinDef;
  isPlayer: boolean;
  x: number;
  z: number;
  y: number;
  vx: number;
  vz: number;
  vy: number;
  facing: number; // radians, 0 = -Z
  hp: number;
  maxHp: number;
  shield: boolean;
  alive: boolean;
  attackCd: number;
  dashTimer: number;
  p1Cd: number;
  p2Cd: number;
  hurtTimer: number;
  slowTimer: number;
  aiThinkTimer: number;
  aiStrafeDir: number;
}

interface ProjectileSim {
  id: number;
  ownerId: string;
  x: number;
  z: number;
  vx: number;
  vz: number;
  color: string;
  radius: number;
  damage: number;
  life: number;
}

interface PickupSim {
  id: number;
  kind: 'heal' | 'power' | 'fruit';
  x: number;
  z: number;
  active: boolean;
}

interface CrateSim {
  id: number;
  x: number;
  z: number;
  hp: number;
  alive: boolean;
}

interface ShockwaveSim {
  id: number;
  x: number;
  z: number;
  color: string;
  age: number;
  maxAge: number;
  maxRadius: number;
}

export interface BrawlControlsRef {
  moveX: number; // -1..1
  moveZ: number; // -1..1
  attackPressed: boolean;
  jumpPressed: boolean;
  power1Pressed: boolean;
  power2Pressed: boolean;
}

const ARENA_RADIUS = 16.5;
const _projVec = new THREE.Vector3();

function makeEmptyAnimRefs(): RhinoAnimRefs {
  return {
    root: null,
    body: null,
    head: null,
    legFL: null,
    legFR: null,
    legBL: null,
    legBR: null,
    tail: null,
    earL: null,
    earR: null,
    hornMain: null,
    hornSmall: null,
    bodyMat: null,
    darkMat: null,
    aura: null,
    nitroFlame: null,
    light: null,
  };
}

function BrawlFighterVisual({
  fighter,
  simMapRef,
}: {
  fighter: {id: string; animalId: AnimalId; skin: RhinoSkinDef; isPlayer: boolean};
  simMapRef: React.MutableRefObject<Map<string, FighterSim>>;
}) {
  const animRefs = useRef<RhinoAnimRefs>(makeEmptyAnimRefs());
  const ringRef = useRef<THREE.Mesh>(null);
  const hpFillRef = useRef<THREE.Mesh>(null);
  const hpGroupRef = useRef<THREE.Group>(null);
  const shieldRef = useRef<THREE.Mesh>(null);

  useFrame(({clock}) => {
    const f = simMapRef.current.get(fighter.id);
    const r = animRefs.current;
    if (!r.root || !f) return;

    r.root.visible = f.alive;
    if (ringRef.current) ringRef.current.visible = f.alive;
    if (hpGroupRef.current) hpGroupRef.current.visible = f.alive;
    if (shieldRef.current) shieldRef.current.visible = f.alive && f.shield;
    if (!f.alive) return;

    const t = clock.getElapsedTime();
    r.root.position.set(f.x, f.y, f.z);
    if (r.body) {
      r.body.rotation.y = f.facing;
      const spd = Math.hypot(f.vx, f.vz);
      const bob = f.y <= 0.05 && spd > 0.6 ? Math.abs(Math.sin(t * 14)) * 0.14 : 0;
      r.body.position.y = bob;
      r.body.rotation.x = f.dashTimer > 0 ? -0.22 : 0;
      const hurtFlash = f.hurtTimer > 0 ? 1 + Math.sin(t * 45) * 0.14 : 1;
      r.body.scale.set(hurtFlash, hurtFlash, hurtFlash);
    }
    if (r.nitroFlame) {
      r.nitroFlame.visible = f.dashTimer > 0;
    }
    if (r.aura) {
      r.aura.visible = f.shield;
    }
    const spd = Math.hypot(f.vx, f.vz);
    const sw = spd > 0.5 ? Math.sin(t * 14) * 0.65 : 0;
    if (r.legFL) r.legFL.rotation.x = sw;
    if (r.legBR) r.legBR.rotation.x = sw;
    if (r.legFR) r.legFR.rotation.x = -sw;
    if (r.legBL) r.legBL.rotation.x = -sw;

    if (ringRef.current) {
      ringRef.current.position.set(f.x, 0.06, f.z);
    }
    if (shieldRef.current) {
      shieldRef.current.position.set(f.x, f.y + 1.35, f.z);
      shieldRef.current.rotation.y = t * 1.8;
    }
    if (hpGroupRef.current && hpFillRef.current) {
      hpGroupRef.current.position.set(f.x, f.y + 3.25, f.z);
      const pct = Math.max(0.01, f.hp / f.maxHp);
      hpFillRef.current.scale.x = pct;
      hpFillRef.current.position.x = -(1 - pct) * 0.95;
    }
  });

  return (
    <group>
      <RhinoModel animRefs={animRefs} skin={fighter.skin} animal={fighter.animalId} />

      {/* Ground team ring (Cyan for Player, Red/Orange for AI opponents) */}
      <mesh ref={ringRef} position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.15, 1.48, 22]} />
        <meshBasicMaterial
          color={fighter.isPlayer ? '#22d3ee' : '#ef4444'}
          transparent
          opacity={0.85}
          toneMapped={false}
        />
      </mesh>

      {/* Protective Shield Bubble */}
      <mesh ref={shieldRef} visible={false}>
        <icosahedronGeometry args={[1.85, 1]} />
        <meshBasicMaterial
          color="#38bdf8"
          transparent
          opacity={0.32}
          wireframe
          toneMapped={false}
        />
      </mesh>

      {/* Overhead 3D Health Bar */}
      <group ref={hpGroupRef} position={[0, 3.25, 0]}>
        <mesh position={[0, 0, -0.02]}>
          <planeGeometry args={[2.0, 0.28]} />
          <meshBasicMaterial color="#1a0d07" transparent opacity={0.85} side={THREE.DoubleSide} />
        </mesh>
        <mesh ref={hpFillRef} position={[0, 0, 0.01]}>
          <planeGeometry args={[1.9, 0.2]} />
          <meshBasicMaterial
            color={fighter.isPlayer ? '#4ade80' : '#f97316'}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      </group>
    </group>
  );
}

function BrawlScene({
  subMode,
  activeAnimal,
  activeSkin,
  activeWorld,
  playerNickname,
  controlsRef,
  onHudUpdate,
  onSpawnDamage,
  onFinish,
}: {
  subMode: BrawlSubMode;
  activeAnimal: AnimalId;
  activeSkin: RhinoSkinDef;
  activeWorld: WorldThemeDef;
  playerNickname: string;
  controlsRef: React.MutableRefObject<BrawlControlsRef>;
  onHudUpdate: (hud: BrawlHudState) => void;
  onSpawnDamage: (popup: BrawlDamagePopup) => void;
  onFinish: (won: boolean, rewardFruits: number) => void;
}) {
  const {camera, size} = useThree();
  const botCount = subMode === 'duel' ? 1 : 4;
  const initialRoster = useMemo(() => {
    const playerDef = getAnimalById(activeAnimal);
    const bots = pickArcadeBots(activeAnimal, botCount);
    const total = 1 + bots.length;
    const list: FighterSim[] = [
      {
        id: 'player',
        name: playerNickname || 'Vos',
        animalId: activeAnimal,
        emoji: playerDef.emoji,
        skin: activeSkin,
        isPlayer: true,
        x: 0,
        z: 7.5,
        y: 0,
        vx: 0,
        vz: 0,
        vy: 0,
        facing: 0,
        hp: 180,
        maxHp: 180,
        shield: activeAnimal === 'stego' || activeAnimal === 'pup_fire',
        alive: true,
        attackCd: 0,
        dashTimer: 0,
        p1Cd: 0,
        p2Cd: 0,
        hurtTimer: 0,
        slowTimer: 0,
        aiThinkTimer: 0,
        aiStrafeDir: 1,
      },
      ...bots.map((b, idx) => {
        const angle = ((idx + 1) / total) * Math.PI * 2 - Math.PI / 2;
        const dist = subMode === 'duel' ? 7.5 : 9.8;
        const bx = subMode === 'duel' ? 0 : Math.cos(angle) * dist;
        const bz = subMode === 'duel' ? -7.5 : Math.sin(angle) * dist;
        return {
          id: b.playerId,
          name: b.nickname,
          animalId: b.animalId,
          emoji: b.emoji,
          skin: getSkinById(b.skinId),
          isPlayer: false,
          x: bx,
          z: bz,
          y: 0,
          vx: 0,
          vz: 0,
          vy: 0,
          facing: Math.PI,
          hp: subMode === 'duel' ? 115 : 95,
          maxHp: subMode === 'duel' ? 115 : 95,
          shield: false,
          alive: true,
          attackCd: 0.8 + idx * 0.3,
          dashTimer: 0,
          p1Cd: 2.5 + idx * 1.1,
          p2Cd: 6.5 + idx * 1.7,
          hurtTimer: 0,
          slowTimer: 0,
          aiThinkTimer: 0.4 + idx * 0.25,
          aiStrafeDir: idx % 2 === 0 ? 1 : -1,
        };
      }),
    ];
    return list;
  }, [activeAnimal, activeSkin, botCount, playerNickname, subMode]);

  const simMapRef = useRef<Map<string, FighterSim>>(new Map());
  if (simMapRef.current.size === 0) {
    for (const f of initialRoster) {
      simMapRef.current.set(f.id, {...f});
    }
  }
  useEffect(() => {
    const map = new Map<string, FighterSim>();
    for (const f of initialRoster) {
      map.set(f.id, {...f});
    }
    simMapRef.current = map;
  }, [initialRoster]);

  // 6 Breakable Wooden Crates around the arena (drop heals & power recharges!)
  const initialCrates = useMemo<CrateSim[]>(() => {
    const coords = [
      [-5.5, -3.5],
      [5.5, -3.5],
      [-5.5, 3.5],
      [5.5, 3.5],
      [0, 0],
      [0, -9.5],
    ];
    return coords.map(([x, z], i) => ({id: i + 1, x, z, hp: 25, alive: true}));
  }, []);
  const cratesRef = useRef<CrateSim[]>(initialCrates.map((c) => ({...c})));
  const [crates, setCrates] = useState<CrateSim[]>(() => initialCrates.map((c) => ({...c})));

  const [projectiles, setProjectiles] = useState<ProjectileSim[]>([]);
  const projRef = useRef<ProjectileSim[]>([]);
  const nextIdRef = useRef(100);

  const [pickups, setPickups] = useState<PickupSim[]>([]);
  const pickupsRef = useRef<PickupSim[]>([]);
  const pickupTimerRef = useRef(3.8);

  const [shockwaves, setShockwaves] = useState<ShockwaveSim[]>([]);
  const wavesRef = useRef<ShockwaveSim[]>([]);

  const stateRef = useRef({
    timeSec: 0,
    kills: 0,
    toast: '',
    toastTimer: 0,
    ended: false,
    hudTimer: 0,
    shakeTime: 0,
  });

  const emitToast = (msg: string) => {
    stateRef.current.toast = msg;
    stateRef.current.toastTimer = 2.0;
  };

  const emitDmgPopup = (
    wx: number,
    wy: number,
    wz: number,
    text: string,
    tone: BrawlDamagePopup['tone'],
  ) => {
    _projVec.set(wx, wy, wz).project(camera);
    const xPct = THREE.MathUtils.clamp((_projVec.x * 0.5 + 0.5) * 100, 12, 88);
    const yPct = THREE.MathUtils.clamp((-_projVec.y * 0.5 + 0.5) * 100, 16, 78);
    onSpawnDamage({
      id: nextIdRef.current++,
      text,
      xPct,
      yPct,
      tone,
    });
  };

  const spawnWave = (x: number, z: number, color: string, maxRadius: number) => {
    wavesRef.current.push({
      id: nextIdRef.current++,
      x,
      z,
      color,
      age: 0,
      maxAge: 0.45,
      maxRadius,
    });
    setShockwaves([...wavesRef.current]);
  };

  const damageCratesNear = (x: number, z: number, radius: number, dmg: number) => {
    let changed = false;
    for (const c of cratesRef.current) {
      if (!c.alive) continue;
      if (Math.hypot(c.x - x, c.z - z) < radius + 1.1) {
        c.hp -= dmg;
        if (c.hp <= 0) {
          c.alive = false;
          changed = true;
          spawnWave(c.x, c.z, '#f59e0b', 3.2);
          // Drop a guaranteed healing fruit or power recharge from smashed crate!
          pickupsRef.current.push({
            id: nextIdRef.current++,
            kind: Math.random() < 0.65 ? 'heal' : 'power',
            x: c.x,
            z: c.z,
            active: true,
          });
          setPickups([...pickupsRef.current]);
        }
      }
    }
    if (changed) setCrates([...cratesRef.current]);
  };

  // Smart Brawl-Stars-style Auto-Aim: turns player toward nearest alive foe!
  const autoAimAtNearest = (f: FighterSim, maxRange = 18) => {
    let best: FighterSim | null = null;
    let bestD = maxRange;
    for (const other of simMapRef.current.values()) {
      if (other.id === f.id || !other.alive) continue;
      const d = Math.hypot(other.x - f.x, other.z - f.z);
      if (d < bestD) {
        bestD = d;
        best = other;
      }
    }
    if (best) {
      f.facing = Math.atan2(-(best.x - f.x), -(best.z - f.z));
    }
  };

  const applyHit = (
    attacker: FighterSim,
    victim: FighterSim,
    dmg: number,
    kbX: number,
    kbZ: number,
    slow = false,
  ) => {
    if (!victim.alive || victim.hurtTimer > 0.12) return;
    if (victim.shield) {
      victim.shield = false;
      victim.hurtTimer = 0.25;
      victim.vx += kbX * 0.5;
      victim.vz += kbZ * 0.5;
      gameAudio.playShieldBlock();
      emitDmgPopup(victim.x, victim.y + 2.6, victim.z, '🛡️ BLOQUEO', 'heal');
      if (victim.isPlayer) emitToast('🛡️ ¡TU ESCUDO BLOQUEÓ EL GOLPE!');
      return;
    }
    victim.hp = Math.max(0, victim.hp - dmg);
    victim.hurtTimer = victim.isPlayer ? 0.78 : 0.28;
    victim.vx += kbX;
    victim.vz += kbZ;
    if (slow) victim.slowTimer = 1.6;
    if (attacker.isPlayer || victim.isPlayer) {
      stateRef.current.shakeTime = 0.18;
      gameAudio.playChiptuneExplosion();
      haptics.smash(dmg >= 25);
      emitDmgPopup(
        victim.x,
        victim.y + 2.6,
        victim.z,
        victim.hp <= 0 ? `💥 ¡K.O.!` : `-${dmg}`,
        dmg >= 28 || victim.hp <= 0 ? 'crit' : 'hit',
      );
    }
    if (victim.hp <= 0) {
      victim.alive = false;
      spawnWave(victim.x, victim.z, '#facc15', 5.0);
      if (attacker.isPlayer) {
        stateRef.current.kills++;
        emitToast(`💥 ¡ELIMINASTE A ${victim.name.toUpperCase()}!`);
        gameAudio.playPowerupChime();
      } else if (victim.isPlayer) {
        emitToast(`💥 ¡${attacker.name.toUpperCase()} TE ELIMINÓ!`);
      } else {
        emitToast(`⚔️ ${attacker.name} eliminó a ${victim.name}`);
      }
    }
  };

  const fireMelee = (f: FighterSim) => {
    if (f.attackCd > 0 || !f.alive) return;
    if (f.isPlayer) autoAimAtNearest(f, 12);
    f.attackCd = f.isPlayer ? 0.45 : 1.15;
    f.dashTimer = 0.22;
    const dirX = -Math.sin(f.facing);
    const dirZ = -Math.cos(f.facing);
    f.vx = dirX * 19;
    f.vz = dirZ * 19;
    spawnWave(f.x + dirX * 1.4, f.z + dirZ * 1.4, f.isPlayer ? '#38bdf8' : '#f97316', 3.2);
    damageCratesNear(f.x + dirX * 1.6, f.z + dirZ * 1.6, 2.5, 25);
    if (f.isPlayer) {
      gameAudio.playFlipWhoosh();
      haptics.tap();
    }
    const meleeDmg = f.isPlayer ? 24 : 10;
    for (const other of simMapRef.current.values()) {
      if (other.id === f.id || !other.alive) continue;
      const dx = other.x - f.x;
      const dz = other.z - f.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 4.3) {
        const nx = dist > 0.01 ? dx / dist : dirX;
        const nz = dist > 0.01 ? dz / dist : dirZ;
        applyHit(f, other, meleeDmg, nx * 14, nz * 14);
      }
    }
  };

  const firePower1 = (f: FighterSim) => {
    if (f.p1Cd > 0 || !f.alive) return;
    if (f.isPlayer) autoAimAtNearest(f, 22);
    const p = getAnimalById(f.animalId).power;
    f.p1Cd = f.isPlayer ? 4.5 : 7.5;
    const dirX = -Math.sin(f.facing);
    const dirZ = -Math.cos(f.facing);
    projRef.current.push({
      id: nextIdRef.current++,
      ownerId: f.id,
      x: f.x + dirX * 1.8,
      z: f.z + dirZ * 1.8,
      vx: dirX * (f.isPlayer ? 27 : 21),
      vz: dirZ * (f.isPlayer ? 27 : 21),
      color: p.vfxColor,
      radius: 1.05,
      damage: f.isPlayer ? 30 : 12,
      life: 1.4,
    });
    setProjectiles([...projRef.current]);
    if (f.isPlayer) {
      gameAudio.playPowerupChime();
      haptics.smash(false);
      emitToast(`${p.emoji} ¡${p.name.toUpperCase()}!`);
    }
  };

  const firePower2 = (f: FighterSim) => {
    if (f.p2Cd > 0 || !f.alive) return;
    const p2 = getAnimalById(f.animalId).power2;
    f.p2Cd = f.isPlayer ? 9.0 : 14.0;
    spawnWave(f.x, f.z, p2.vfxColor, 7.5);
    damageCratesNear(f.x, f.z, 7.2, 50);
    if (p2.arcadeEffect === 'shield_blast') {
      f.shield = true;
    } else if (p2.arcadeEffect === 'fruit_rain') {
      f.hp = Math.min(f.maxHp, f.hp + 35);
      if (f.isPlayer) emitDmgPopup(f.x, f.y + 2.6, f.z, '+35 HP', 'heal');
    } else if (p2.arcadeEffect === 'turbo_blast' || p2.arcadeEffect === 'magnet_hop') {
      f.vy = 10.5;
    }
    if (f.isPlayer) {
      gameAudio.playNitroBoost(true);
      haptics.stampede();
      emitToast(`${p2.emoji} ¡SÚPER ${p2.name.toUpperCase()}!`);
    }
    const superDmg = f.isPlayer ? 36 : 15;
    for (const other of simMapRef.current.values()) {
      if (other.id === f.id || !other.alive) continue;
      const dx = other.x - f.x;
      const dz = other.z - f.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 7.5) {
        const nx = dist > 0.01 ? dx / dist : 1;
        const nz = dist > 0.01 ? dz / dist : 0;
        applyHit(f, other, superDmg, nx * 20, nz * 20, true);
      }
    }
  };

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const st = stateRef.current;
    if (st.ended) return;

    st.timeSec += dt;
    if (st.toastTimer > 0) {
      st.toastTimer = Math.max(0, st.toastTimer - dt);
      if (st.toastTimer <= 0) st.toast = '';
    }
    if (st.shakeTime > 0) st.shakeTime = Math.max(0, st.shakeTime - dt);

    const fighters = Array.from(simMapRef.current.values());
    const player = simMapRef.current.get('player');
    if (fighters.length === 0 || !player) return;

    // 1. Update Player & AI Fighters
    for (const f of fighters) {
      if (!f.alive) continue;
      if (f.attackCd > 0) f.attackCd = Math.max(0, f.attackCd - dt);
      if (f.dashTimer > 0) f.dashTimer = Math.max(0, f.dashTimer - dt);
      if (f.p1Cd > 0) f.p1Cd = Math.max(0, f.p1Cd - dt);
      if (f.p2Cd > 0) f.p2Cd = Math.max(0, f.p2Cd - dt);
      if (f.hurtTimer > 0) f.hurtTimer = Math.max(0, f.hurtTimer - dt);
      if (f.slowTimer > 0) f.slowTimer = Math.max(0, f.slowTimer - dt);

      const moveSpeed = (f.slowTimer > 0 ? 6.5 : 10.8) * (f.isPlayer ? 1.08 : 0.94);

      if (f.isPlayer) {
        const ctrl = controlsRef.current;
        const mag = Math.hypot(ctrl.moveX, ctrl.moveZ);
        if (f.dashTimer <= 0) {
          if (mag > 0.12) {
            const nx = ctrl.moveX / Math.max(1, mag);
            const nz = ctrl.moveZ / Math.max(1, mag);
            f.vx += (nx * moveSpeed - f.vx) * Math.min(1, dt * 11);
            f.vz += (nz * moveSpeed - f.vz) * Math.min(1, dt * 11);
            f.facing = Math.atan2(-nx, -nz);
          } else {
            f.vx *= Math.pow(0.08, dt);
            f.vz *= Math.pow(0.08, dt);
          }
        }
        if (ctrl.jumpPressed) {
          ctrl.jumpPressed = false;
          if (f.y <= 0.05) {
            f.vy = 13.5;
            gameAudio.playRetroJump();
          }
        }
        if (ctrl.attackPressed) {
          ctrl.attackPressed = false;
          fireMelee(f);
        }
        if (ctrl.power1Pressed) {
          ctrl.power1Pressed = false;
          firePower1(f);
        }
        if (ctrl.power2Pressed) {
          ctrl.power2Pressed = false;
          firePower2(f);
        }
      } else {
        // Smart 360° AI Bot
        f.aiThinkTimer -= dt;
        if (f.aiThinkTimer <= 0) {
          f.aiThinkTimer = 0.45 + Math.random() * 0.45;
          if (Math.random() < 0.35) f.aiStrafeDir *= -1;
        }
        let targetX = 0;
        let targetZ = 0;
        let targetDist = 999;
        let targetFighter: FighterSim | null = null;

        if (f.hp < f.maxHp * 0.55) {
          for (const pk of pickupsRef.current) {
            if (pk.active && pk.kind === 'heal') {
              const d = Math.hypot(pk.x - f.x, pk.z - f.z);
              if (d < targetDist) {
                targetDist = d;
                targetX = pk.x;
                targetZ = pk.z;
              }
            }
          }
        }
        if (targetDist === 999) {
          for (const other of fighters) {
            if (other.id === f.id || !other.alive) continue;
            const d = Math.hypot(other.x - f.x, other.z - f.z);
            if (d < targetDist) {
              targetDist = d;
              targetX = other.x;
              targetZ = other.z;
              targetFighter = other;
            }
          }
        }

        if (f.dashTimer <= 0 && targetDist < 999) {
          const dx = targetX - f.x;
          const dz = targetZ - f.z;
          const d = Math.max(0.01, Math.hypot(dx, dz));
          const nx = dx / d;
          const nz = dz / d;
          f.facing = Math.atan2(-nx, -nz);

          const strafe = d < 5.5 ? 0.5 * f.aiStrafeDir : 0.15 * f.aiStrafeDir;
          const tx = (nx - nz * strafe) * moveSpeed;
          const tz = (nz + nx * strafe) * moveSpeed;
          f.vx += (tx - f.vx) * Math.min(1, dt * 6.5);
          f.vz += (tz - f.vz) * Math.min(1, dt * 6.5);

          if (targetFighter) {
            if (d < 3.6 && f.attackCd <= 0 && Math.random() < 0.1) {
              fireMelee(f);
            } else if (d < 12 && d > 3.5 && f.p1Cd <= 0 && Math.random() < 0.035) {
              firePower1(f);
            } else if (d < 6.2 && f.p2Cd <= 0 && Math.random() < 0.025) {
              firePower2(f);
            }
          }
        }
      }

      // Integrate position + crate solid pushout + arena boundary clamp
      f.x += f.vx * dt;
      f.z += f.vz * dt;
      for (const c of cratesRef.current) {
        if (!c.alive) continue;
        const dx = f.x - c.x;
        const dz = f.z - c.z;
        const d = Math.hypot(dx, dz);
        if (d < 1.95 && d > 0.001) {
          const push = (1.95 - d) / d;
          f.x += dx * push;
          f.z += dz * push;
        }
      }
      const rDist = Math.hypot(f.x, f.z);
      if (rDist > ARENA_RADIUS - 1.1) {
        const scale = (ARENA_RADIUS - 1.1) / rDist;
        f.x *= scale;
        f.z *= scale;
        f.vx *= -0.35;
        f.vz *= -0.35;
      }

      if (f.y > 0 || f.vy !== 0) {
        const wasAir = f.y > 0.2;
        f.y += f.vy * dt;
        f.vy -= 34 * dt;
        if (f.y <= 0) {
          f.y = 0;
          f.vy = 0;
          if (wasAir) {
            spawnWave(f.x, f.z, '#fde047', 3.6);
            damageCratesNear(f.x, f.z, 3.4, 25);
            for (const other of fighters) {
              if (other.id === f.id || !other.alive) continue;
              const d = Math.hypot(other.x - f.x, other.z - f.z);
              if (d < 3.6) {
                applyHit(
                  f,
                  other,
                  f.isPlayer ? 18 : 8,
                  ((other.x - f.x) / Math.max(0.1, d)) * 10,
                  ((other.z - f.z) / Math.max(0.1, d)) * 10,
                );
              }
            }
          }
        }
      }
    }

    // 2. Update Projectiles & Hits (against fighters AND breakable crates!)
    let projChanged = false;
    for (let i = projRef.current.length - 1; i >= 0; i--) {
      const pr = projRef.current[i];
      pr.x += pr.vx * dt;
      pr.z += pr.vz * dt;
      pr.life -= dt;
      let remove = pr.life <= 0 || Math.hypot(pr.x, pr.z) > ARENA_RADIUS + 2;
      if (!remove) {
        // Check breakable crates
        for (const c of cratesRef.current) {
          if (c.alive && Math.hypot(c.x - pr.x, c.z - pr.z) < 1.7) {
            damageCratesNear(pr.x, pr.z, 1.8, 30);
            spawnWave(pr.x, pr.z, pr.color, 2.8);
            remove = true;
            break;
          }
        }
      }
      if (!remove) {
        const owner = simMapRef.current.get(pr.ownerId);
        for (const f of fighters) {
          if (!f.alive || f.id === pr.ownerId || f.y > 2.2) continue;
          if (Math.hypot(f.x - pr.x, f.z - pr.z) < 1.95) {
            if (owner) {
              const spd = Math.max(1, Math.hypot(pr.vx, pr.vz));
              applyHit(owner, f, pr.damage, (pr.vx / spd) * 16, (pr.vz / spd) * 16, true);
            }
            spawnWave(pr.x, pr.z, pr.color, 3.2);
            remove = true;
            break;
          }
        }
      }
      if (remove) {
        projRef.current.splice(i, 1);
        projChanged = true;
      }
    }
    if (projChanged || projRef.current.length > 0) {
      setProjectiles([...projRef.current]);
    }

    // 3. Spawn & Collect Arena Pickups
    pickupTimerRef.current -= dt;
    if (pickupTimerRef.current <= 0 && pickupsRef.current.filter((p) => p.active).length < 4) {
      pickupTimerRef.current = 3.5;
      const ang = Math.random() * Math.PI * 2;
      const rad = 3 + Math.random() * (ARENA_RADIUS - 6);
      const roll = Math.random();
      const kind: PickupSim['kind'] = roll < 0.6 ? 'heal' : roll < 0.85 ? 'power' : 'fruit';
      pickupsRef.current.push({
        id: nextIdRef.current++,
        kind,
        x: Math.cos(ang) * rad,
        z: Math.sin(ang) * rad,
        active: true,
      });
      setPickups([...pickupsRef.current]);
    }
    let pkChanged = false;
    for (let i = pickupsRef.current.length - 1; i >= 0; i--) {
      const pk = pickupsRef.current[i];
      if (!pk.active) continue;
      for (const f of fighters) {
        if (!f.alive) continue;
        if (Math.hypot(f.x - pk.x, f.z - pk.z) < 2.1) {
          pk.active = false;
          pickupsRef.current.splice(i, 1);
          pkChanged = true;
          if (pk.kind === 'heal') {
            f.hp = Math.min(f.maxHp, f.hp + 45);
            if (f.isPlayer) {
              gameAudio.playPowerupChime();
              emitDmgPopup(f.x, f.y + 2.6, f.z, '+45 HP', 'heal');
              emitToast('🍎 +45 VIDA');
            }
          } else if (pk.kind === 'power') {
            f.p1Cd = 0;
            f.p2Cd = 0;
            if (f.isPlayer) {
              gameAudio.playPowerupChime();
              emitDmgPopup(f.x, f.y + 2.6, f.z, '⚡ PODERES!', 'heal');
              emitToast('⚡ ¡PODERES RECARGADOS!');
            }
          } else {
            f.hp = Math.min(f.maxHp, f.hp + 15);
            if (f.isPlayer) {
              gameAudio.playPowerupChime();
              emitToast('🍊 ¡FRUTA DORADA +15 VIDA!');
            }
          }
          break;
        }
      }
    }
    if (pkChanged) setPickups([...pickupsRef.current]);

    // 4. Update Expanding Shockwaves
    if (wavesRef.current.length > 0) {
      for (let i = wavesRef.current.length - 1; i >= 0; i--) {
        wavesRef.current[i].age += dt;
        if (wavesRef.current[i].age >= wavesRef.current[i].maxAge) {
          wavesRef.current.splice(i, 1);
        }
      }
      setShockwaves([...wavesRef.current]);
    }

    // 5. 100% Player-Centered Responsive Camera (NEVER walks off-screen on portrait phones!)
    const aspect = size.width / Math.max(1, size.height);
    if (camera instanceof THREE.PerspectiveCamera) {
      const targetFov = aspect < 1 ? Math.min(72, 52 / Math.pow(Math.max(aspect, 0.45), 0.34)) : 52;
      if (Math.abs(camera.fov - targetFov) > 0.2) {
        camera.fov = targetFov;
        camera.updateProjectionMatrix();
      }
    }
    const shakeX = st.shakeTime > 0 ? (Math.random() - 0.5) * 0.55 : 0;
    const shakeY = st.shakeTime > 0 ? (Math.random() - 0.5) * 0.45 : 0;
    const desired = new THREE.Vector3(
      player.x + shakeX,
      19.5 + shakeY,
      player.z + 15.5,
    );
    camera.position.lerp(desired, Math.min(1, dt * 8.5));
    camera.lookAt(player.x, 0.8, player.z);

    // Compute nearest rival arrow direction when rival is > 7.5m away
    let nearestArrow: BrawlHudState['nearestArrow'] = null;
    let closestD = 999;
    let closestEnemy: FighterSim | null = null;
    for (const other of fighters) {
      if (other.id === 'player' || !other.alive) continue;
      const d = Math.hypot(other.x - player.x, other.z - player.z);
      if (d < closestD) {
        closestD = d;
        closestEnemy = other;
      }
    }
    if (closestEnemy && closestD > 7.0) {
      const angRad = Math.atan2(closestEnemy.z - player.z, closestEnemy.x - player.x);
      nearestArrow = {
        angleDeg: (angRad * 180) / Math.PI,
        emoji: closestEnemy.emoji,
        dist: Math.round(closestD),
      };
    }

    // 6. Check Victory / Defeat
    const aliveList = fighters.filter((f) => f.alive);
    const playerAlive = Boolean(player.alive);
    if (!playerAlive || aliveList.length <= 1) {
      st.ended = true;
      const won = playerAlive && aliveList.length === 1;
      const rank = won ? 1 : aliveList.length + 1;
      const reward = won
        ? subMode === 'royale'
          ? 60 + st.kills * 10
          : 40
        : Math.max(10, st.kills * 10);
      if (won) {
        gameAudio.playPowerupChime();
        haptics.stampede();
      } else {
        gameAudio.playGeneralDamage();
      }
      onHudUpdate({
        playerHp: Math.ceil(player.hp),
        playerMaxHp: player.maxHp,
        playerShield: Boolean(player.shield),
        aliveCount: aliveList.length,
        totalCount: fighters.length,
        kills: st.kills,
        timeSec: Math.floor(st.timeSec),
        p1Cd: Math.ceil(player.p1Cd),
        p2Cd: Math.ceil(player.p2Cd),
        nearestArrow: null,
        fighters: fighters.map((f) => ({
          id: f.id,
          name: f.name,
          emoji: f.emoji,
          hp: Math.ceil(f.hp),
          maxHp: f.maxHp,
          isPlayer: f.isPlayer,
          alive: f.alive,
        })),
        toast: st.toast,
        ended: true,
        won,
        rank,
        rewardFruits: reward,
      });
      onFinish(won, reward);
      return;
    }

    // 7. Throttled HUD Sync (~10 Hz)
    st.hudTimer += dt;
    if (st.hudTimer >= 0.1) {
      st.hudTimer = 0;
      onHudUpdate({
        playerHp: Math.ceil(player.hp),
        playerMaxHp: player.maxHp,
        playerShield: Boolean(player.shield),
        aliveCount: aliveList.length,
        totalCount: fighters.length,
        kills: st.kills,
        timeSec: Math.floor(st.timeSec),
        p1Cd: Math.ceil(player.p1Cd),
        p2Cd: Math.ceil(player.p2Cd),
        nearestArrow,
        fighters: fighters.map((f) => ({
          id: f.id,
          name: f.name,
          emoji: f.emoji,
          hp: Math.ceil(f.hp),
          maxHp: f.maxHp,
          isPlayer: f.isPlayer,
          alive: f.alive,
        })),
        toast: st.toast,
        ended: false,
        won: false,
        rank: 1,
        rewardFruits: 0,
      });
    }
  });

  const pillars = useMemo(() => {
    return Array.from({length: 12}).map((_, idx) => {
      const a = (idx / 12) * Math.PI * 2;
      return {
        x: Math.cos(a) * (ARENA_RADIUS + 1.8),
        z: Math.sin(a) * (ARENA_RADIUS + 1.8),
        h: 2.6 + (idx % 3) * 1.1,
      };
    });
  }, []);

  return (
    <group>
      <color attach="background" args={[activeWorld.skyMid]} />
      <fog attach="fog" args={[activeWorld.fog, 36, 95]} />
      <ambientLight color={activeWorld.ambient} intensity={1.45} />
      <directionalLight position={[14, 28, 16]} color={activeWorld.sun} intensity={2.4} />
      <hemisphereLight args={[activeWorld.hemiSky, activeWorld.hemiGround, 0.9]} />

      {/* Outer terrain ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.35, 0]}>
        <circleGeometry args={[75, 24]} />
        <meshStandardMaterial color={activeWorld.vergeBase} roughness={0.95} />
      </mesh>

      {/* Main Circular 360° Arena Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <circleGeometry args={[ARENA_RADIUS, 40]} />
        <meshStandardMaterial color={activeWorld.roadMid} roughness={0.85} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[ARENA_RADIUS * 0.55, 32]} />
        <meshStandardMaterial color={activeWorld.roadCenter} roughness={0.85} />
      </mesh>
      {/* Glowing Arena Border Ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
        <ringGeometry args={[ARENA_RADIUS - 0.55, ARENA_RADIUS + 0.15, 48]} />
        <meshBasicMaterial color="#fbbf24" toneMapped={false} />
      </mesh>

      {/* Perimeter Arena Pillars */}
      {pillars.map((pl, idx) => (
        <mesh key={idx} position={[pl.x, pl.h * 0.5, pl.z]}>
          <cylinderGeometry args={[0.9, 1.25, pl.h, 6]} />
          <meshStandardMaterial color={activeWorld.cliffMain} roughness={0.85} flatShading />
        </mesh>
      ))}

      {/* Breakable 3D Wooden Cover Crates (drop heals & power orbs when smashed!) */}
      {crates
        .filter((c) => c.alive)
        .map((c) => (
          <group key={c.id} position={[c.x, 0.95, c.z]}>
            <mesh>
              <boxGeometry args={[1.9, 1.9, 1.9]} />
              <meshStandardMaterial color="#8c4f26" roughness={0.85} flatShading />
            </mesh>
            <mesh position={[0, 0.98, 0]}>
              <boxGeometry args={[2.0, 0.18, 2.0]} />
              <meshStandardMaterial color="#dc2626" roughness={0.6} />
            </mesh>
          </group>
        ))}

      {/* All Fighters (Pure 3D Models!) */}
      {initialRoster.map((f) => (
        <BrawlFighterVisual key={f.id} fighter={f} simMapRef={simMapRef} />
      ))}

      {/* Flying 3D Power Projectiles */}
      {projectiles.map((pr) => (
        <mesh key={pr.id} position={[pr.x, 1.25, pr.z]}>
          <sphereGeometry args={[pr.radius * 0.72, 10, 10]} />
          <meshBasicMaterial color={pr.color} toneMapped={false} />
        </mesh>
      ))}

      {/* Expanding 3D Shockwave Rings */}
      {shockwaves.map((w) => {
        const prog = w.age / w.maxAge;
        const rad = 0.8 + prog * w.maxRadius;
        return (
          <mesh key={w.id} position={[w.x, 0.14, w.z]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[rad * 0.72, rad, 24]} />
            <meshBasicMaterial
              color={w.color}
              transparent
              opacity={Math.max(0, 1 - prog)}
              toneMapped={false}
            />
          </mesh>
        );
      })}

      {/* Collectible Arena Pickups */}
      {pickups.map((pk) => (
        <mesh key={pk.id} position={[pk.x, 1.0, pk.z]}>
          <octahedronGeometry args={[0.85, 0]} />
          <meshBasicMaterial
            color={pk.kind === 'heal' ? '#4ade80' : pk.kind === 'power' ? '#38bdf8' : '#facc15'}
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  );
}

export function GameBrawl({
  subMode,
  activeAnimal,
  activeSkin,
  activeWorld,
  playerNickname,
  onEarnFruits,
  onExitToMenu,
}: {
  subMode: BrawlSubMode;
  activeAnimal: AnimalId;
  activeSkin: RhinoSkinDef;
  activeWorld: WorldThemeDef;
  playerNickname: string;
  onEarnFruits: (amount: number) => void;
  onExitToMenu: () => void;
}) {
  const [matchKey, setMatchKey] = useState(0);
  const controlsRef = useRef<BrawlControlsRef>({
    moveX: 0,
    moveZ: 0,
    attackPressed: false,
    jumpPressed: false,
    power1Pressed: false,
    power2Pressed: false,
  });
  const [joyKnob, setJoyKnob] = useState({x: 0, y: 0});
  const joyOriginRef = useRef<{x: number; y: number; pointerId: number} | null>(null);
  const [dmgPopups, setDmgPopups] = useState<BrawlDamagePopup[]>([]);
  const [hud, setHud] = useState<BrawlHudState>({
    playerHp: 180,
    playerMaxHp: 180,
    playerShield: false,
    aliveCount: subMode === 'duel' ? 2 : 5,
    totalCount: subMode === 'duel' ? 2 : 5,
    kills: 0,
    timeSec: 0,
    p1Cd: 0,
    p2Cd: 0,
    nearestArrow: null,
    fighters: [],
    toast: '',
    ended: false,
    won: false,
    rank: 1,
    rewardFruits: 0,
  });

  const activeCharDef = getAnimalById(activeAnimal);

  const handleSpawnDamage = useCallback((popup: BrawlDamagePopup) => {
    setDmgPopups((prev) => [...prev.slice(-7), popup]);
    window.setTimeout(() => {
      setDmgPopups((prev) => prev.filter((p) => p.id !== popup.id));
    }, 750);
  }, []);

  useEffect(() => {
    const keys = new Set<string>();
    const sync = () => {
      const mx =
        (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) -
        (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0);
      const mz =
        (keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0) -
        (keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0);
      controlsRef.current.moveX = mx;
      controlsRef.current.moveZ = mz;
    };
    const onDown = (e: KeyboardEvent) => {
      keys.add(e.code);
      sync();
      if (e.code === 'Space') controlsRef.current.jumpPressed = true;
      if (e.code === 'KeyJ' || e.code === 'Enter') controlsRef.current.attackPressed = true;
      if (e.code === 'KeyK') controlsRef.current.power1Pressed = true;
      if (e.code === 'KeyL') controlsRef.current.power2Pressed = true;
    };
    const onUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
      sync();
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, []);

  const handleFinish = useCallback(
    (_won: boolean, rewardFruits: number) => {
      if (rewardFruits > 0) onEarnFruits(rewardFruits);
    },
    [onEarnFruits],
  );

  const handleRestart = () => {
    gameAudio.playConfirmSelect();
    setDmgPopups([]);
    setHud((prev) => ({...prev, ended: false, kills: 0, playerHp: 180, toast: '', nearestArrow: null}));
    setMatchKey((k) => k + 1);
  };

  return (
    <div className="fixed inset-0 bg-[#1a0d07] select-none touch-none overflow-hidden">
      <style>{`
        @keyframes brawlDmgFloat {
          0% { opacity: 1; transform: translate(-50%, -30%) scale(0.75); }
          25% { opacity: 1; transform: translate(-50%, -95%) scale(1.2); }
          100% { opacity: 0; transform: translate(-50%, -185%) scale(0.9); }
        }
      `}</style>
      <Canvas
        key={matchKey}
        dpr={[1, 1.5]}
        camera={{position: [0, 19.5, 23], fov: 56, near: 0.2, far: 160}}>
        <BrawlScene
          subMode={subMode}
          activeAnimal={activeAnimal}
          activeSkin={activeSkin}
          activeWorld={activeWorld}
          playerNickname={playerNickname}
          controlsRef={controlsRef}
          onHudUpdate={setHud}
          onSpawnDamage={handleSpawnDamage}
          onFinish={handleFinish}
        />
      </Canvas>

      {/* Floating Damage Numbers (-24, -36, ¡K.O.!, +45 HP) */}
      {dmgPopups.length > 0 && (
        <div className="absolute inset-0 pointer-events-none z-20 overflow-hidden">
          {dmgPopups.map((p) => (
            <div
              key={p.id}
              className={`absolute font-black whitespace-nowrap ${
                p.tone === 'crit'
                  ? 'text-xl text-yellow-300'
                  : p.tone === 'heal'
                    ? 'text-base text-emerald-300'
                    : 'text-lg text-white'
              }`}
              style={{
                left: `${p.xPct}%`,
                top: `${p.yPct}%`,
                fontFamily: THEME.fontDisplay,
                textShadow: '0 2px 6px rgba(0,0,0,0.95)',
                animation: 'brawlDmgFloat 0.72s ease-out forwards',
              }}>
              {p.text}
            </div>
          ))}
        </div>
      )}

      {/* Nearest Rival Tracker Arrow (when enemy is further away) */}
      {hud.nearestArrow && !hud.ended && (
        <div className="absolute inset-0 pointer-events-none z-20 flex items-center justify-center">
          <div
            className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-600/90 border border-white text-white text-[11px] font-black shadow-lg"
            style={{
              transform: `rotate(${hud.nearestArrow.angleDeg}deg) translateX(110px) rotate(${-hud.nearestArrow.angleDeg}deg)`,
            }}>
            <span>{hud.nearestArrow.emoji}</span>
            <span>{hud.nearestArrow.dist}m</span>
          </div>
        </div>
      )}

      {/* Top Brawl HUD */}
      <div className="absolute top-2 left-2 right-2 z-20 flex flex-col gap-1.5 pointer-events-none">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 bg-[#1a0d07]/85 border border-amber-400/70 rounded-full px-3 py-1">
            <span className="text-sm">{activeCharDef.emoji}</span>
            <div className="w-24 sm:w-32 h-3 rounded-full bg-red-950 border border-white/20 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-400 to-lime-300 transition-all duration-100"
                style={{
                  width: `${Math.max(0, Math.round((hud.playerHp / hud.playerMaxHp) * 100))}%`,
                }}
              />
            </div>
            <span className="text-[11px] font-black text-amber-100 tabular-nums">
              {hud.playerHp} HP {hud.playerShield ? '🛡️' : ''}
            </span>
          </div>
          <div className="flex items-center gap-1.5 pointer-events-auto">
            <span className="px-2.5 py-1 rounded-full bg-[#1a0d07]/85 border border-cyan-400/70 text-cyan-200 text-xs font-black">
              🥊 {hud.aliveCount}/{hud.totalCount} · 💀 {hud.kills}
            </span>
            <button
              type="button"
              onClick={onExitToMenu}
              className="px-3 py-1 rounded-full bg-amber-400 text-[#2e180c] text-xs font-black border border-yellow-100 cursor-pointer">
              Menú
            </button>
          </div>
        </div>
        {/* Live Rival HP Strip */}
        <div className="flex flex-wrap justify-center gap-1">
          {hud.fighters
            .filter((f) => !f.isPlayer)
            .map((f) => (
              <div
                key={f.id}
                className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                  f.alive
                    ? 'bg-[#2e180c]/85 text-amber-100 border-orange-400/60'
                    : 'bg-zinc-900/75 text-zinc-500 border-zinc-700 line-through'
                }`}>
                {f.emoji} {f.name} · {f.alive ? `${f.hp}HP` : 'KO'}
              </div>
            ))}
        </div>
      </div>

      {/* Live Combat Toast */}
      {hud.toast && !hud.ended && (
        <div className="absolute top-24 left-3 right-3 z-30 flex justify-center pointer-events-none">
          <div className="px-4 py-1.5 rounded-full bg-[#1a0d07]/90 border-2 border-amber-300 text-amber-100 text-xs sm:text-sm font-black shadow-xl">
            {hud.toast}
          </div>
        </div>
      )}

      {/* Left 360° Touch Joystick */}
      {!hud.ended && (
        <div
          className="absolute left-4 bottom-6 w-32 h-32 rounded-full bg-black/35 border-2 border-amber-300/60 flex items-center justify-center z-30 touch-none"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            const rect = e.currentTarget.getBoundingClientRect();
            joyOriginRef.current = {
              x: rect.left + rect.width / 2,
              y: rect.top + rect.height / 2,
              pointerId: e.pointerId,
            };
          }}
          onPointerMove={(e) => {
            const orig = joyOriginRef.current;
            if (!orig || orig.pointerId !== e.pointerId) return;
            const dx = e.clientX - orig.x;
            const dy = e.clientY - orig.y;
            const maxR = 46;
            const dist = Math.hypot(dx, dy);
            const clamped = Math.min(maxR, dist);
            const nx = dist > 1 ? (dx / dist) * (clamped / maxR) : 0;
            const nz = dist > 1 ? (dy / dist) * (clamped / maxR) : 0;
            controlsRef.current.moveX = nx;
            controlsRef.current.moveZ = nz;
            setJoyKnob({x: nx * maxR, y: nz * maxR});
          }}
          onPointerUp={() => {
            joyOriginRef.current = null;
            controlsRef.current.moveX = 0;
            controlsRef.current.moveZ = 0;
            setJoyKnob({x: 0, y: 0});
          }}
          onPointerCancel={() => {
            joyOriginRef.current = null;
            controlsRef.current.moveX = 0;
            controlsRef.current.moveZ = 0;
            setJoyKnob({x: 0, y: 0});
          }}>
          <div
            className="w-14 h-14 rounded-full bg-amber-400/90 border-2 border-white shadow-lg pointer-events-none"
            style={{transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)`}}
          />
        </div>
      )}

      {/* Right Ergonomic Combat Thumb Arc (Poder 1, Poder 2, Saltar, Golpe) */}
      {!hud.ended && (
        <div className="absolute right-3 bottom-5 z-30 flex flex-col items-end gap-2.5">
          <div className="flex items-center gap-2 pr-1">
            <button
              type="button"
              disabled={hud.p1Cd > 0}
              onPointerDown={() => {
                controlsRef.current.power1Pressed = true;
              }}
              className={`w-14 h-14 rounded-full border-2 flex flex-col items-center justify-center leading-none shadow-xl active:scale-90 cursor-pointer ${
                hud.p1Cd <= 0
                  ? activeCharDef.power.btnClass
                  : 'bg-[#2e180c]/80 text-amber-200/70 border-amber-500/40'
              }`}>
              <span className="text-lg">{activeCharDef.power.emoji}</span>
              <span className="text-[9px] font-black mt-0.5">
                {hud.p1Cd <= 0 ? activeCharDef.power.shortLabel : `${hud.p1Cd}s`}
              </span>
            </button>
            <button
              type="button"
              disabled={hud.p2Cd > 0}
              onPointerDown={() => {
                controlsRef.current.power2Pressed = true;
              }}
              className={`w-14 h-14 rounded-full border-2 flex flex-col items-center justify-center leading-none shadow-xl active:scale-90 -translate-y-2 cursor-pointer ${
                hud.p2Cd <= 0
                  ? activeCharDef.power2.btnClass
                  : 'bg-[#2e180c]/80 text-amber-200/70 border-amber-500/40'
              }`}>
              <span className="text-lg">{activeCharDef.power2.emoji}</span>
              <span className="text-[9px] font-black mt-0.5">
                {hud.p2Cd <= 0 ? activeCharDef.power2.shortLabel : `${hud.p2Cd}s`}
              </span>
            </button>
          </div>
          <div className="flex items-end gap-2.5">
            <button
              type="button"
              onPointerDown={() => {
                controlsRef.current.jumpPressed = true;
              }}
              className="w-16 h-16 rounded-full bg-amber-500 text-[#2e180c] border-2 border-yellow-100 font-black text-xs shadow-xl active:scale-90 cursor-pointer">
              🦘<br />SALTAR
            </button>
            <button
              type="button"
              onPointerDown={() => {
                controlsRef.current.attackPressed = true;
              }}
              className="w-20 h-20 rounded-full bg-gradient-to-br from-red-500 to-orange-500 text-white border-4 border-yellow-200 font-black text-sm shadow-2xl active:scale-90 cursor-pointer">
              👊<br />GOLPE
            </button>
          </div>
        </div>
      )}

      {/* Arena Victory / Defeat Podium Overlay */}
      {hud.ended && (
        <div className="absolute inset-0 z-40 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-[#2b150a] border-2 border-amber-400 p-5 flex flex-col items-center gap-3 shadow-2xl text-center">
            <h2
              className="text-3xl font-black text-amber-300"
              style={{fontFamily: THEME.fontDisplay}}>
              {hud.won ? '🏆 ¡GANASTE LA ARENA!' : '💥 ¡ELIMINADO!'}
            </h2>
            <div className="w-full grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-[#432211] p-2 border border-amber-500/40">
                <div className="text-[10px] font-bold text-amber-200/80">PUESTO</div>
                <div className="text-lg font-black text-amber-100">{hud.rank}º/{hud.totalCount}</div>
              </div>
              <div className="rounded-xl bg-[#432211] p-2 border border-amber-500/40">
                <div className="text-[10px] font-bold text-amber-200/80">K.O.s</div>
                <div className="text-lg font-black text-cyan-300">💀 {hud.kills}</div>
              </div>
              <div className="rounded-xl bg-[#432211] p-2 border border-amber-500/40">
                <div className="text-[10px] font-bold text-amber-200/80">PREMIO</div>
                <div className="text-lg font-black text-yellow-300">+{hud.rewardFruits} 🍊</div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRestart}
              className="w-full py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 text-[#2e180c] text-base font-black border-2 border-yellow-100 cursor-pointer"
              style={{fontFamily: THEME.fontDisplay}}>
              🔁 PELEAR DE NUEVO
            </button>
            <button
              type="button"
              onClick={onExitToMenu}
              className="w-full py-2.5 rounded-2xl bg-[#472512] hover:bg-[#5c3018] text-amber-100 text-sm font-black border border-amber-500/60 cursor-pointer">
              🏠 VOLVER AL MENÚ
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export const BRAWL_ROSTER_SIZE = ANIMAL_CATALOG.length;
