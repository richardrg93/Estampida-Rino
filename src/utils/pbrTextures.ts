import * as THREE from 'three';
import {isPupVehicle, type AnimalId} from './shop';

export type PbrKind = 'hide' | 'scales' | 'fur' | 'vehicle' | 'tire' | 'horn';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpScale: number;
  roughness: number;
  metalness: number;
}

const pbrCache = new Map<PbrKind, PbrTextureSet>();

function makeCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function toTexture(canvas: HTMLCanvasElement, srgb: boolean, repeat = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Builds a cached procedural PBR texture trio (Albedo + Bump + Roughness) for 3D characters! */
export function getPbrTextures(kind: PbrKind): PbrTextureSet {
  const cached = pbrCache.get(kind);
  if (cached) return cached;

  const S = 256;
  const [albedoC, aCtx] = makeCanvas(S);
  const [bumpC, bCtx] = makeCanvas(S);
  const [roughC, rCtx] = makeCanvas(S);
  const rand = seededRand(
    kind === 'hide' ? 101 : kind === 'scales' ? 202 : kind === 'fur' ? 303 : kind === 'vehicle' ? 404 : kind === 'tire' ? 505 : 606,
  );

  // Neutral white base for albedo (multiplies cleanly with material.color!)
  aCtx.fillStyle = '#f2f2f2';
  aCtx.fillRect(0, 0, S, S);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, S, S);
  rCtx.fillStyle = '#b8b8b8';
  rCtx.fillRect(0, 0, S, S);

  if (kind === 'hide') {
    // 🦏 Armored Rhino Hide: leathery pores, skin folds & organic grain
    for (let i = 0; i < 650; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const r = 2 + rand() * 7;
      const v = Math.floor(218 + rand() * 34);
      aCtx.fillStyle = `rgb(${v},${v},${v})`;
      aCtx.beginPath();
      aCtx.arc(x, y, r, 0, Math.PI * 2);
      aCtx.fill();

      const bv = Math.floor(105 + rand() * 80);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.beginPath();
      bCtx.arc(x, y, r * 0.9, 0, Math.PI * 2);
      bCtx.fill();

      const rv = Math.floor(155 + rand() * 65);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.beginPath();
      rCtx.arc(x, y, r, 0, Math.PI * 2);
      rCtx.fill();
    }
    // Subtle leathery crease lines
    aCtx.strokeStyle = 'rgba(145,145,145,0.35)';
    bCtx.strokeStyle = 'rgba(45,45,45,0.65)';
    aCtx.lineWidth = 2;
    bCtx.lineWidth = 2.5;
    for (let i = 0; i < 24; i++) {
      const y = rand() * S;
      aCtx.beginPath();
      bCtx.beginPath();
      aCtx.moveTo(0, y);
      bCtx.moveTo(0, y);
      for (let x = 32; x <= S; x += 32) {
        const ny = y + (rand() - 0.5) * 14;
        aCtx.lineTo(x, ny);
        bCtx.lineTo(x, ny);
      }
      aCtx.stroke();
      bCtx.stroke();
    }
  } else if (kind === 'scales') {
    // 🦖 Dinosaur Reptilian Scales: staggered organic scale tiles with glossy tops & dark grooves
    const stepX = 22;
    const stepY = 19;
    rCtx.fillStyle = '#909090';
    rCtx.fillRect(0, 0, S, S);
    for (let row = -1; row < S / stepY + 2; row++) {
      const offset = (row % 2) * (stepX * 0.5);
      for (let col = -1; col < S / stepX + 2; col++) {
        const cx = col * stepX + offset + (rand() - 0.5) * 2.5;
        const cy = row * stepY + (rand() - 0.5) * 2.0;
        const rx = 9.5 + rand() * 1.5;
        const ry = 8.0 + rand() * 1.5;

        // Scale body (albedo highlight + dark outline)
        const v = Math.floor(224 + rand() * 28);
        aCtx.fillStyle = `rgb(${v},${v},${v})`;
        aCtx.strokeStyle = 'rgba(130,130,130,0.55)';
        aCtx.lineWidth = 1.6;
        aCtx.beginPath();
        aCtx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        aCtx.fill();
        aCtx.stroke();

        // Scale bump mound (bright center, dark rim)
        const grad = bCtx.createRadialGradient(cx, cy - 1, 1, cx, cy, rx);
        grad.addColorStop(0, '#f0f0f0');
        grad.addColorStop(0.7, '#b0b0b0');
        grad.addColorStop(1, '#303030');
        bCtx.fillStyle = grad;
        bCtx.beginPath();
        bCtx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        bCtx.fill();

        // Slightly glossier scale ridge, rougher crevice
        rCtx.fillStyle = '#7c7c7c';
        rCtx.beginPath();
        rCtx.ellipse(cx, cy, rx * 0.72, ry * 0.72, 0, 0, Math.PI * 2);
        rCtx.fill();
      }
    }
  } else if (kind === 'fur') {
    // 🐾 Soft Directional Fur Coat: fine layered hair strokes for Puppies, Wolf & Lion
    rCtx.fillStyle = '#d4d4d4';
    rCtx.fillRect(0, 0, S, S);
    for (let i = 0; i < 2400; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const len = 7 + rand() * 12;
      const tilt = (rand() - 0.5) * 3.2;
      const av = Math.floor(212 + rand() * 42);
      aCtx.strokeStyle = `rgba(${av},${av},${av},0.75)`;
      aCtx.lineWidth = 1.2 + rand() * 0.9;
      aCtx.beginPath();
      aCtx.moveTo(x, y);
      aCtx.lineTo(x + tilt, y + len);
      aCtx.stroke();

      const bv = Math.floor(85 + rand() * 125);
      bCtx.strokeStyle = `rgba(${bv},${bv},${bv},0.8)`;
      bCtx.lineWidth = 1.3;
      bCtx.beginPath();
      bCtx.moveTo(x, y);
      bCtx.lineTo(x + tilt, y + len);
      bCtx.stroke();
    }
  } else if (kind === 'vehicle') {
    // 🚒 Glossy Painted Metal / Clearcoat PBR: subtle metallic flake + crisp panel seams & rivets
    aCtx.fillStyle = '#fafafa';
    aCtx.fillRect(0, 0, S, S);
    bCtx.fillStyle = '#909090';
    bCtx.fillRect(0, 0, S, S);
    rCtx.fillStyle = '#484848'; // Glossy clearcoat paint!
    rCtx.fillRect(0, 0, S, S);

    // Subtle automotive metallic sparkle
    for (let i = 0; i < 900; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const rv = Math.floor(55 + rand() * 35);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x, y, 2, 2);
      const av = Math.floor(242 + rand() * 13);
      aCtx.fillStyle = `rgb(${av},${av},${av})`;
      aCtx.fillRect(x, y, 2, 2);
    }

    // Crisp recessed vehicle panel border seams
    aCtx.strokeStyle = 'rgba(175,175,175,0.55)';
    bCtx.strokeStyle = '#383838';
    rCtx.strokeStyle = '#c8c8c8';
    aCtx.lineWidth = 2;
    bCtx.lineWidth = 3;
    rCtx.lineWidth = 3;
    aCtx.strokeRect(6, 6, S - 12, S - 12);
    bCtx.strokeRect(6, 6, S - 12, S - 12);
    rCtx.strokeRect(6, 6, S - 12, S - 12);

    // Subtle horizontal body trim line + corner rivets
    bCtx.beginPath();
    bCtx.moveTo(6, S * 0.5);
    bCtx.lineTo(S - 6, S * 0.5);
    bCtx.stroke();
    const rivets = [
      [16, 16],
      [S - 16, 16],
      [16, S - 16],
      [S - 16, S - 16],
    ];
    for (const [rx, ry] of rivets) {
      bCtx.fillStyle = '#e5e5e5';
      bCtx.beginPath();
      bCtx.arc(rx, ry, 3.2, 0, Math.PI * 2);
      bCtx.fill();
    }
  } else if (kind === 'tire') {
    // 🛞 Matte Rubber Tire Tread: ribbed tread blocks
    aCtx.fillStyle = '#dcdcdc';
    aCtx.fillRect(0, 0, S, S);
    bCtx.fillStyle = '#383838';
    bCtx.fillRect(0, 0, S, S);
    rCtx.fillStyle = '#e6e6e6';
    rCtx.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 22) {
      bCtx.fillStyle = '#d8d8d8';
      bCtx.fillRect(0, y, S, 13);
      aCtx.fillStyle = '#f2f2f2';
      aCtx.fillRect(0, y, S, 13);
    }
  } else {
    // 🦴 Keratin Ivory Horn / Claws: fine longitudinal ridges + semi-gloss finish
    rCtx.fillStyle = '#848484';
    rCtx.fillRect(0, 0, S, S);
    for (let x = 0; x < S; x += 6) {
      const av = Math.floor(225 + rand() * 28);
      aCtx.fillStyle = `rgb(${av},${av},${av})`;
      aCtx.fillRect(x, 0, 4, S);
      const bv = Math.floor(95 + rand() * 110);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x, 0, 3, S);
    }
  }

  const set: PbrTextureSet = {
    map: toTexture(albedoC, true, kind === 'scales' || kind === 'fur' ? 2 : 1),
    bumpMap: toTexture(bumpC, false, kind === 'scales' || kind === 'fur' ? 2 : 1),
    roughnessMap: toTexture(roughC, false, kind === 'scales' || kind === 'fur' ? 2 : 1),
    bumpScale:
      kind === 'scales'
        ? 0.055
        : kind === 'hide'
          ? 0.045
          : kind === 'fur'
            ? 0.038
            : kind === 'tire'
              ? 0.06
              : kind === 'horn'
                ? 0.035
                : 0.02,
    roughness:
      kind === 'vehicle'
        ? 0.24
        : kind === 'horn'
          ? 0.42
          : kind === 'scales'
            ? 0.56
            : kind === 'hide'
              ? 0.72
              : kind === 'fur'
                ? 0.8
                : 0.92,
    metalness:
      kind === 'vehicle'
        ? 0.36
        : kind === 'scales'
          ? 0.12
          : kind === 'hide'
            ? 0.08
            : 0.04,
  };
  pbrCache.set(kind, set);
  return set;
}

/**
 * Traverses any 3D character hierarchy (all 12 Animals, Dinos & Rescue Pup Vehicles)
 * and upgrades every MeshStandardMaterial with real procedural PBR Albedo, Bump, and Roughness maps!
 */
export function applyCharacterPbr(root: THREE.Object3D | null, animal: AnimalId): void {
  if (!root) return;
  const isPup = isPupVehicle(animal);
  const isDino = animal === 'trex' || animal === 'triceratops' || animal === 'stego';
  const isFurryWild = animal === 'wolf' || animal === 'lion';

  const primaryKind: PbrKind = isPup
    ? 'vehicle'
    : isDino
      ? 'scales'
      : isFurryWild
        ? 'fur'
        : 'hide';

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mat = obj.material;
    if (!(mat instanceof THREE.MeshStandardMaterial)) return;
    // Skip bright emissive beacons, glowing eyes, or neon strips
    if (mat.emissiveIntensity >= 0.75) return;

    const hex = mat.color.getHex();
    const r = ((hex >> 16) & 255) / 255;
    const g = ((hex >> 8) & 255) / 255;
    const b = (hex & 255) / 255;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;

    const geomType = obj.geometry?.type ?? '';
    let chosen: PbrKind = primaryKind;

    if (isPup) {
      // Dark cylindrical tires -> Rubber Tire Tread PBR
      if (geomType === 'CylinderGeometry' && lum < 0.28) {
        chosen = 'tire';
      } else if (b > 0.75 && g > 0.65 && r < 0.78 && mat.roughness < 0.4) {
        // Glossy windshield glass (no bump, silky specular!)
        mat.roughness = 0.1;
        mat.metalness = 0.35;
        mat.flatShading = false;
        mat.needsUpdate = true;
        return;
      } else if (
        // Warm puppy fur colors (tan, cream, brown, white dalmatian coat) on sphere/box head parts
        (r > 0.75 && g > 0.75 && b > 0.75 && obj.position.y > 0.2) ||
        (r > 0.45 && g > 0.26 && b < 0.38 && r > b * 1.4)
      ) {
        chosen = 'fur';
      } else {
        chosen = 'vehicle';
      }
    } else {
      // Wild animals & dinos: cones are ivory horns/claws/spikes
      if (geomType === 'ConeGeometry' && lum > 0.45) {
        chosen = 'horn';
      } else if (lum < 0.16) {
        // Pupils / dark hooves
        mat.roughness = 0.25;
        mat.metalness = 0.15;
        mat.needsUpdate = true;
        return;
      }
    }

    const pbr = getPbrTextures(chosen);
    mat.map = pbr.map;
    mat.bumpMap = pbr.bumpMap;
    mat.bumpScale = pbr.bumpScale;
    mat.roughnessMap = pbr.roughnessMap;
    // Preserve high metalness for metallic skins (Gold/Cyber/Arctic) while enhancing default skins
    mat.metalness = Math.max(mat.metalness ?? 0, pbr.metalness);
    mat.roughness = Math.min(mat.roughness ?? 0.85, pbr.roughness);
    if (chosen === 'vehicle' || chosen === 'horn') {
      mat.flatShading = false;
    }
    mat.needsUpdate = true;
  });
}
