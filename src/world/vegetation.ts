import * as THREE from 'three';
import type { LandData, OsmBuilding, OsmRoad } from './types';

export interface VegetationSystem {
  group: THREE.Group;
  update: (elapsed: number) => void;
}

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 1. High-Res Botanical Alpha-Cutout Pinnate Palm Frond Texture (38 individual feathered leaflets!)
function createPalmFrondTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 256);

  // Central woody stem (rachis) tapering from base (x=8) to tip (x=504)
  const stemGrad = ctx.createLinearGradient(0, 128, 512, 128);
  stemGrad.addColorStop(0, '#6a7838');
  stemGrad.addColorStop(0.5, '#557d34');
  stemGrad.addColorStop(1, '#7ea445');
  ctx.strokeStyle = stemGrad;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(6, 128);
  ctx.lineTo(502, 128);
  ctx.stroke();

  // Draw 34 pairs of slender tapering pinnate palm leaflets
  const pairs = 34;
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1);
    const bx = 22 + t * 474;
    // Envelope narrows near base and gracefully tapers to pointed tip
    const env = Math.sin(Math.pow(t, 0.72) * Math.PI) * 0.92 + 0.14;
    const leafLen = 114 * env;
    const sweepX = 28 + t * 38;

    for (const side of [-1, 1]) {
      const tipX = Math.min(510, bx + sweepX);
      const tipY = 128 + side * leafLen;
      const ctrlX = bx + sweepX * 0.45;
      const ctrlY = 128 + side * leafLen * 0.62;

      const shade = Math.floor(t * 24 + (i % 3) * 8);
      const grad = ctx.createLinearGradient(bx, 128, tipX, tipY);
      grad.addColorStop(0, `rgb(${44 + shade},${92 + shade},${34 + Math.floor(shade * 0.5)})`);
      grad.addColorStop(0.65, `rgb(${66 + shade},${122 + shade},${44 + Math.floor(shade * 0.5)})`);
      grad.addColorStop(1, `rgb(${102 + shade},${145 + shade},${58})`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(bx - 3.5, 128);
      ctx.quadraticCurveTo(ctrlX - 4, ctrlY, tipX, tipY);
      ctx.quadraticCurveTo(ctrlX + 4.5, ctrlY, bx + 4.5, 128);
      ctx.closePath();
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

// 2. High-Res Botanical Live Oak Leaf Cluster Texture (hundreds of individual overlapping leaves with sky gaps!)
function createOakFoliageTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 512);
  const rand = mulberry32(9911);

  // Subtle dark woody twigs in center
  ctx.strokeStyle = '#3f3224';
  ctx.lineWidth = 6;
  for (let t = 0; t < 7; t++) {
    const a = (t / 7) * Math.PI * 2 + rand() * 0.4;
    ctx.beginPath();
    ctx.moveTo(256, 256);
    ctx.lineTo(256 + Math.cos(a) * 145, 256 + Math.sin(a) * 145);
    ctx.stroke();
  }

  // Paint 420 overlapping small elliptical Florida Live Oak leaves
  for (let i = 0; i < 420; i++) {
    const angle = rand() * Math.PI * 2;
    // Denser near center, feathery airy silhouette around edges
    const radius = Math.pow(rand(), 0.62) * 212;
    const lx = 256 + Math.cos(angle) * radius;
    const ly = 256 + Math.sin(angle) * radius;
    const rx = 12 + rand() * 14;
    const ry = 6 + rand() * 7;
    const rot = rand() * Math.PI;

    // Lush sunlit Florida Live Oak olive-emerald leaves (bright & vibrant under ACES filmic lighting!)
    const outer = radius / 212;
    const v = rand();
    const r = Math.floor(54 + outer * 44 + v * 24);
    const g = Math.floor(104 + outer * 56 + v * 28);
    const b = Math.floor(42 + outer * 22 + v * 14);

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rot);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    // Subtle leaf midrib highlight
    ctx.strokeStyle = `rgba(${r + 25},${g + 30},${b + 12},0.45)`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-rx * 0.7, 0);
    ctx.lineTo(rx * 0.7, 0);
    ctx.stroke();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

// 3. Authentic Florida Saw Palmetto Fan-Frond Texture (star-shaped spiky palmate blades!)
function createPalmettoFanTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  // Woody petiole stalk rising from bottom center (128, 250) to fan hub (128, 152)
  ctx.strokeStyle = '#536b38';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(128, 252);
  ctx.lineTo(128, 150);
  ctx.stroke();

  // 17 radiating spiky palmate leaflets fanning 220 degrees
  const blades = 17;
  for (let i = 0; i < blades; i++) {
    const t = i / (blades - 1);
    const ang = -Math.PI * 1.12 + t * Math.PI * 1.24;
    const len = 104 + Math.sin(t * Math.PI) * 34;
    const tx = 128 + Math.cos(ang) * len;
    const ty = 152 + Math.sin(ang) * len;
    const perpX = -Math.sin(ang);
    const perpY = Math.cos(ang);

    const grad = ctx.createLinearGradient(128, 152, tx, ty);
    grad.addColorStop(0, '#365c34');
    grad.addColorStop(0.6, '#4d7c41');
    grad.addColorStop(1, '#799c52');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(128 + perpX * 6, 152 + perpY * 6);
    ctx.lineTo(128 + Math.cos(ang) * len * 0.55 + perpX * 9, 152 + Math.sin(ang) * len * 0.55 + perpY * 9);
    ctx.lineTo(tx, ty);
    ctx.lineTo(128 + Math.cos(ang) * len * 0.55 - perpX * 9, 152 + Math.sin(ang) * len * 0.55 - perpY * 9);
    ctx.lineTo(128 - perpX * 6, 152 - perpY * 6);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

// 4. Wispy Florida Coastal Dune Sea Oats & Grass Tuft Texture
function createSeaOatsTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);
  const rand = mulberry32(4455);

  // 28 gracefully arching slender coastal grass blades
  for (let i = 0; i < 28; i++) {
    const startX = 64 + rand() * 128;
    const lean = (rand() - 0.5) * 160;
    const h = 110 + rand() * 125;
    ctx.strokeStyle = rand() < 0.55 ? '#6d8a45' : '#8b9b52';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(startX, 254);
    ctx.quadraticCurveTo(startX + lean * 0.35, 254 - h * 0.65, startX + lean, 254 - h);
    ctx.stroke();
  }
  // 8 iconic golden Sea Oat feathery drooping seed plumes!
  for (let i = 0; i < 8; i++) {
    const startX = 82 + rand() * 92;
    const lean = (rand() - 0.5) * 130;
    const topX = startX + lean;
    const topY = 26 + rand() * 64;
    ctx.strokeStyle = '#9aa05c';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(startX, 254);
    ctx.quadraticCurveTo(startX + lean * 0.4, 130, topX, topY);
    ctx.stroke();

    // Seed spikelets clustered along plume head
    for (let s = 0; s < 9; s++) {
      const sx = topX + (lean > 0 ? 1 : -1) * s * 4.5;
      const sy = topY + s * 5.2 + Math.sin(s) * 2;
      ctx.fillStyle = s % 2 === 0 ? '#d8c588' : '#c4ad6e';
      ctx.beginPath();
      ctx.ellipse(sx, sy, 6.5, 3.2, lean > 0 ? 0.5 : -0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

// Ringed Palm Bark Texture
function createPalmBarkTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#7c6e5e';
  ctx.fillRect(0, 0, 128, 256);
  for (let y = 0; y < 256; y += 10) {
    ctx.fillStyle = 'rgba(42,35,28,0.45)';
    ctx.fillRect(0, y, 128, 3);
    ctx.fillStyle = 'rgba(175,164,148,0.22)';
    ctx.fillRect(0, y + 3, 128, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Build 14 arched botanical palm frond cards radiating naturally from the crownshaft!
function createBotanicalPalmCrownGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];

  const frondCount = 14;
  const segs = 5;

  for (let f = 0; f < frondCount; f++) {
    const tier = f < 5 ? 0 : f < 10 ? 1 : 2; // 3 natural tiers (upright top, mid arch, lower droop)
    const yaw = (f / frondCount) * Math.PI * 2 + tier * 0.35;
    const len = tier === 0 ? 3.1 : tier === 1 ? 3.85 : 3.5;
    const width = tier === 0 ? 1.55 : 1.9;
    const upSlope = tier === 0 ? 0.78 : tier === 1 ? 0.42 : 0.08;
    const droop = tier === 0 ? 0.95 : tier === 1 ? 1.85 : 2.35;

    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const px = -sinY;
    const pz = cosY;

    const shade = tier === 0 ? 1.06 : tier === 1 ? 0.96 : 0.82;

    for (let s = 0; s < segs; s++) {
      const t0 = s / segs;
      const t1 = (s + 1) / segs;
      const r0 = t0 * len;
      const r1 = t1 * len;
      const y0 = upSlope * r0 - t0 * t0 * droop;
      const y1 = upSlope * r1 - t1 * t1 * droop;

      const cx0 = cosY * r0, cz0 = sinY * r0;
      const cx1 = cosY * r1, cz1 = sinY * r1;
      const hw = width * 0.5;
      // Gentle V-fold along center rib so fronds look authentically 3D from every angle
      const foldDrop = hw * 0.24;

      const l0x = cx0 + px * hw, l0y = y0 - foldDrop, l0z = cz0 + pz * hw;
      const l1x = cx1 + px * hw, l1y = y1 - foldDrop, l1z = cz1 + pz * hw;
      const r0x = cx0 - px * hw, r0y = y0 - foldDrop, r0z = cz0 - pz * hw;
      const r1x = cx1 - px * hw, r1y = y1 - foldDrop, r1z = cz1 - pz * hw;

      // Left half of frond card (v: 0.5 -> 1.0)
      positions.push(
        cx0, y0, cz0, cx1, y1, cz1, l0x, l0y, l0z,
        cx1, y1, cz1, l1x, l1y, l1z, l0x, l0y, l0z
      );
      uvs.push(t0, 0.5, t1, 0.5, t0, 1.0, t1, 0.5, t1, 1.0, t0, 1.0);

      // Right half of frond card (v: 0.5 -> 0.0)
      positions.push(
        cx0, y0, cz0, r0x, r0y, r0z, cx1, y1, cz1,
        cx1, y1, cz1, r0x, r0y, r0z, r1x, r1y, r1z
      );
      uvs.push(t0, 0.5, t0, 0.0, t1, 0.5, t1, 0.5, t0, 0.0, t1, 0.0);

      for (let k = 0; k < 12; k++) {
        normals.push(0, 1, 0);
        colors.push(shade, shade, shade);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function createCurvedPalmTrunkGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.32, 3.0, 0.08),
    new THREE.Vector3(0.54, 6.2, -0.05),
    new THREE.Vector3(0.45, 9.1, 0),
  ]);
  return new THREE.TubeGeometry(curve, 9, 0.23, 7, false);
}

// Multi-branching Florida Live Oak trunk + 4 gnarled limbs!
function createBranchingOakTrunkGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const pushTube = (pts: THREE.Vector3[], r: number) => {
    parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 5, r, 6, false));
  };
  // Main gnarly trunk
  pushTube([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.12, 1.6, 0.06), new THREE.Vector3(0, 3.1, 0)], 0.38);
  // 4 spreading oak limbs
  pushTube([new THREE.Vector3(0, 2.7, 0), new THREE.Vector3(1.4, 4.1, 0.7), new THREE.Vector3(2.6, 5.0, 1.2)], 0.2);
  pushTube([new THREE.Vector3(0, 2.8, 0), new THREE.Vector3(-1.3, 4.2, 0.9), new THREE.Vector3(-2.5, 5.1, 1.5)], 0.19);
  pushTube([new THREE.Vector3(0, 2.6, 0), new THREE.Vector3(0.5, 4.0, -1.5), new THREE.Vector3(1.1, 5.2, -2.5)], 0.18);
  pushTube([new THREE.Vector3(0, 2.9, 0), new THREE.Vector3(-0.9, 4.5, -1.2), new THREE.Vector3(-1.8, 5.8, -1.9)], 0.17);

  // Merge tube geometries cleanly
  const pos: number[] = [];
  const norm: number[] = [];
  for (const g of parts) {
    const ng = g.toNonIndexed();
    const p = ng.attributes.position;
    const n = ng.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      norm.push(n.getX(i), n.getY(i), n.getZ(i));
    }
    g.dispose();
    ng.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  return out;
}

// Layered Botanical Leaf-Card Live Oak Canopy (16 tilted alpha-cutout leaf clusters — ZERO faceted spheres!)
function createBotanicalOakCanopyGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const rand = mulberry32(6022);

  // Cluster centers arranged around the 4 spreading limbs + upper dome
  const centers: [number, number, number, number][] = [
    [0, 5.8, 0, 4.4],
    [2.3, 5.0, 1.1, 3.6],
    [-2.2, 5.1, 1.3, 3.6],
    [1.0, 5.1, -2.2, 3.5],
    [-1.7, 5.6, -1.7, 3.4],
    [1.4, 6.6, -0.3, 3.2],
    [-1.1, 6.7, 0.5, 3.1],
    [0.2, 4.8, 2.1, 3.0],
  ];

  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();

  for (let c = 0; c < centers.length; c++) {
    const [cx, cy, cz, size] = centers[c];
    // 2 crossed tilted leaf cards per branch cluster (16 crisp botanical cards total!)
    for (let p = 0; p < 2; p++) {
      e.set((rand() - 0.5) * 0.95, p * 1.57 + rand() * 0.8, (rand() - 0.5) * 0.75);
      q.setFromEuler(e);

      const hs = size * 0.5;
      const corners: [number, number, number, number, number][] = [
        [-hs, -hs, 0, 0, 0],
        [hs, -hs, 0, 1, 0],
        [hs, hs, 0, 1, 1],
        [-hs, hs, 0, 0, 1],
      ];
      const worldCorners = corners.map(([x, y, z, u, vv]) => {
        v.set(x, y, z).applyQuaternion(q);
        // Sunlit top cards brighter, underside shaded deeper for realistic canopy volume!
        const shade = THREE.MathUtils.clamp(0.68 + ((cy + v.y - 3.6) / 4.2) * 0.42, 0.62, 1.12);
        return { x: cx + v.x, y: cy + v.y, z: cz + v.z, u, v: vv, shade };
      });

      const tris = [0, 1, 2, 0, 2, 3];
      for (const idx of tris) {
        const pt = worldCorners[idx];
        pos.push(pt.x, pt.y, pt.z);
        // Upward-biased smooth spherical canopy normals so every leaf card catches Florida sunshine cleanly!
        const nx = pt.x * 0.45, ny = Math.max(2.4, pt.y - 3.2), nz = pt.z * 0.45;
        const nl = Math.hypot(nx, ny, nz) || 1;
        norm.push(nx / nl, ny / nl, nz / nl);
        uv.push(pt.u, pt.v);
        col.push(pt.shade, pt.shade, pt.shade);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return geo;
}

// Florida Saw Palmetto Bush (8 arched radiating palmate fan-frond cards!)
function createSawPalmettoGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const count = 8;

  for (let i = 0; i < count; i++) {
    const yaw = (i / count) * Math.PI * 2 + (i % 2) * 0.22;
    const tilt = i % 2 === 0 ? 0.58 : 0.92; // inner upright, outer gracefully splayed
    const w = 1.65;
    const h = 1.75;
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const px = -sinY, pz = cosY;

    const tipR = Math.sin(tilt) * h;
    const tipY = Math.cos(tilt) * h;
    const shade = i % 2 === 0 ? 1.02 : 0.84;

    const bL = [px * w * 0.42, 0.02, pz * w * 0.42];
    const bR = [-px * w * 0.42, 0.02, -pz * w * 0.42];
    const tL = [cosY * tipR + px * w * 0.52, tipY, sinY * tipR + pz * w * 0.52];
    const tR = [cosY * tipR - px * w * 0.52, tipY, sinY * tipR - pz * w * 0.52];

    pos.push(
      bL[0], bL[1], bL[2], bR[0], bR[1], bR[2], tR[0], tR[1], tR[2],
      bL[0], bL[1], bL[2], tR[0], tR[1], tR[2], tL[0], tL[1], tL[2]
    );
    uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
    for (let k = 0; k < 6; k++) {
      norm.push(0, 1, 0);
      col.push(shade, shade, shade);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return geo;
}

// Crossed Botanical Dune Grass / Sea Oats Tuft (3 intersecting grass cards!)
function createSeaOatTuftGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const planes = 3;
  const hw = 0.95;
  const h = 1.65;

  for (let i = 0; i < planes; i++) {
    const a = (i / planes) * Math.PI;
    const dx = Math.cos(a) * hw;
    const dz = Math.sin(a) * hw;
    pos.push(
      -dx, 0, -dz, dx, 0, dz, dx, h, dz,
      -dx, 0, -dz, dx, h, dz, -dx, h, -dz
    );
    uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
    for (let k = 0; k < 6; k++) norm.push(0, 1, 0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}

function pointInRing(x: number, z: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], zi = ring[i][1];
    const xj = ring[j][0], zj = ring[j][1];
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function buildFloridaVegetation(
  scene: THREE.Scene,
  landData: LandData,
  roads: OsmRoad[],
  buildings: OsmBuilding[]
): VegetationSystem {
  const group = new THREE.Group();
  group.name = 'CentralFloridaVegetation';

  const windUniform = { value: 0 };

  const applyWindSway = (mat: THREE.MeshStandardMaterial, amplitude: number) => {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = windUniform;
      shader.vertexShader = `uniform float uWindTime;\n` + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 instOrigin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
         float phase = instOrigin.x * 0.03 + instOrigin.z * 0.025 + uWindTime * 1.45;
         float sway = sin(phase) * ${amplitude.toFixed(3)} + cos(phase * 1.7) * ${(amplitude * 0.35).toFixed(3)};
         float flex = max(0.0, length(position.xz) * 0.25 + position.y * 0.16);
         transformed.x += sway * flex;
         transformed.z += sway * 0.55 * flex;`
      );
    };
  };

  // Spatial occupancy grid (10m cells) so trees never spawn inside buildings or asphalt!
  const occupied = new Set<string>();
  const markOcc = (x: number, z: number, r = 1) => {
    const gx = Math.round(x / 10);
    const gz = Math.round(z / 10);
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        occupied.add(`${gx + dx},${gz + dz}`);
      }
    }
  };
  for (const b of buildings) markOcc(b.c[0], b.c[1], 1);
  for (const r of roads) {
    for (let i = 0; i < r.pts.length; i += 2) markOcc(r.pts[i][0], r.pts[i][1], 0);
  }

  const isOnCoreLand = (x: number, z: number): boolean => {
    for (const p of landData.coreLand) {
      if (pointInRing(x, z, p.ext)) {
        let inHole = false;
        for (const h of p.holes) {
          if (pointInRing(x, z, h)) { inHole = true; break; }
        }
        if (!inHole) return true;
      }
    }
    return false;
  };

  const rand = mulberry32(8855);

  const palmSpots: { x: number; z: number; scale: number; yaw: number }[] = [];
  const oakSpots: { x: number; z: number; scale: number; yaw: number }[] = [];
  const palmettoSpots: { x: number; z: number; scale: number; yaw: number }[] = [];

  // 1. Line major Cape Canaveral & Port Canaveral boulevards with iconic Sabal Palms
  for (const r of roads) {
    if (!['primary', 'secondary', 'tertiary'].includes(r.hw)) continue;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [x0, z0] = r.pts[i];
      const [x1, z1] = r.pts[i + 1];
      if (x0 < -2150) continue;
      const len = Math.hypot(x1 - x0, z1 - z0);
      if (len < 18) continue;
      const nx = -(z1 - z0) / len;
      const nz = (x1 - x0) / len;
      const steps = Math.floor(len / 24);
      for (let s = 0; s < steps && palmSpots.length < 1800; s++) {
        const t = (s + 0.5) / steps;
        const side = s % 2 === 0 ? 1 : -1;
        const px = x0 + (x1 - x0) * t + nx * side * 11.5;
        const pz = z0 + (z1 - z0) * t + nz * side * 11.5;
        if (isOnCoreLand(px, pz) && !occupied.has(`${Math.round(px / 10)},${Math.round(pz / 10)}`)) {
          palmSpots.push({ x: px, z: pz, scale: 0.78 + rand() * 0.52, yaw: rand() * Math.PI * 2 });
        }
      }
    }
  }

  // 2. Scatter subtropical palms, branching Live Oaks & Saw Palmetto clumps across residential yards, parks & wetlands
  for (let attempt = 0; attempt < 9800 && palmSpots.length < 3200; attempt++) {
    const x = -2300 + rand() * 4400;
    const z = -1250 + rand() * 4900;
    // Keep paved commercial cruise terminal aprons clean
    if (x > -2100 && x < 1420 && z > -980 && z < 280 && rand() < 0.88) continue;
    if (occupied.has(`${Math.round(x / 10)},${Math.round(z / 10)}`)) continue;
    if (!isOnCoreLand(x, z)) continue;

    const pick = rand();
    if (pick < 0.44) {
      palmSpots.push({ x, z, scale: 0.65 + rand() * 0.68, yaw: rand() * Math.PI * 2 });
    } else if (pick < 0.76 && oakSpots.length < 1500) {
      oakSpots.push({ x, z, scale: 0.75 + rand() * 0.72, yaw: rand() * Math.PI * 2 });
    } else if (palmettoSpots.length < 1500) {
      palmettoSpots.push({ x, z, scale: 0.75 + rand() * 0.85, yaw: rand() * Math.PI * 2 });
    }
  }

  // 3. Populate feathery Sea Oats strictly on verified dry Atlantic sand dunes (south of Jetty Park inlet!)
  const oatSpots: { x: number; y: number; z: number; scale: number; yaw: number }[] = [];
  const coastPts = landData.coastline;
  for (let i = 0; i < coastPts.length - 1; i++) {
    const [x0, z0] = coastPts[i];
    const [x1, z1] = coastPts[i + 1];
    if (z0 < 195 || z1 < 195 || z0 > 4600) continue;
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 2 || len > 900) continue;
    let nx = -(z1 - z0) / len;
    let nz = (x1 - x0) / len;
    if (nx < 0) { nx = -nx; nz = -nz; }
    const count = Math.floor(len / 5.2);
    for (let k = 0; k < count && oatSpots.length < 1200; k++) {
      const t = rand();
      const inland = 52 + rand() * 26;
      const ox = x0 + (x1 - x0) * t - nx * inland;
      const oz = z0 + (z1 - z0) * t - nz * inland;
      if (isOnCoreLand(ox, oz)) {
        oatSpots.push({ x: ox, y: 2.25 + rand() * 0.7, z: oz, scale: 0.8 + rand() * 0.65, yaw: rand() * Math.PI * 2 });
      }
    }
  }

  // Synthesize crisp botanical alpha-cutout textures
  const palmFrondTex = createPalmFrondTexture();
  const palmBarkTex = createPalmBarkTexture();
  const oakFoliageTex = createOakFoliageTexture();
  const palmettoTex = createPalmettoFanTexture();
  const seaOatsTex = createSeaOatsTexture();

  const dummy = new THREE.Object3D();
  const LAND_Y = 1.66;

  // A. Instanced Feathered Sabal & Coconut Palms
  if (palmSpots.length > 0) {
    const trunkGeo = createCurvedPalmTrunkGeometry();
    const crownGeo = createBotanicalPalmCrownGeometry();
    const trunkMat = new THREE.MeshStandardMaterial({ map: palmBarkTex, roughness: 0.94 });
    const crownMat = new THREE.MeshStandardMaterial({
      map: palmFrondTex,
      alphaTest: 0.36,
      vertexColors: true,
      roughness: 0.68,
      side: THREE.DoubleSide,
    });
    applyWindSway(crownMat, 0.22);

    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, palmSpots.length);
    const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, palmSpots.length);
    trunkInst.castShadow = true;
    crownInst.castShadow = true;

    palmSpots.forEach((p, i) => {
      dummy.position.set(p.x, LAND_Y, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(p.scale, p.scale, p.scale);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);

      const tipX = p.x + Math.cos(p.yaw) * 0.45 * p.scale;
      const tipZ = p.z - Math.sin(p.yaw) * 0.45 * p.scale;
      dummy.position.set(tipX, LAND_Y + 9.0 * p.scale, tipZ);
      dummy.updateMatrix();
      crownInst.setMatrixAt(i, dummy.matrix);
      // Natural per-tree foliage hue variation
      const tint = new THREE.Color().setHSL(0.26 + (rand() - 0.5) * 0.04, 0.14, 0.92 + (rand() - 0.5) * 0.14);
      crownInst.setColorAt(i, tint);
    });
    group.add(trunkInst, crownInst);
  }

  // B. Instanced Multi-Branch Botanical Florida Live Oaks
  if (oakSpots.length > 0) {
    const oakTrunkInst = new THREE.InstancedMesh(
      createBranchingOakTrunkGeometry(),
      new THREE.MeshStandardMaterial({ color: 0x4f4338, roughness: 0.95 }),
      oakSpots.length
    );
    const oakCrownMat = new THREE.MeshStandardMaterial({
      map: oakFoliageTex,
      alphaTest: 0.4,
      vertexColors: true,
      roughness: 0.8,
      side: THREE.DoubleSide,
    });
    applyWindSway(oakCrownMat, 0.1);
    const oakCrownInst = new THREE.InstancedMesh(createBotanicalOakCanopyGeometry(), oakCrownMat, oakSpots.length);
    // Avoid solid-quad shadow-map self-blackening on alpha-cutout leaf cards!
    oakCrownInst.castShadow = false;
    oakCrownInst.receiveShadow = false;
    oakTrunkInst.castShadow = true;

    oakSpots.forEach((o, i) => {
      dummy.position.set(o.x, LAND_Y, o.z);
      dummy.rotation.set(0, o.yaw, 0);
      dummy.scale.set(o.scale, o.scale, o.scale);
      dummy.updateMatrix();
      oakTrunkInst.setMatrixAt(i, dummy.matrix);
      oakCrownInst.setMatrixAt(i, dummy.matrix);
      const tint = new THREE.Color().setHSL(0.27 + (rand() - 0.5) * 0.04, 0.12, 0.96 + (rand() - 0.5) * 0.08);
      oakCrownInst.setColorAt(i, tint);
    });
    group.add(oakTrunkInst, oakCrownInst);
  }

  // C. Instanced Botanical Florida Saw Palmetto Fan Shrubs (ZERO faceted dodecahedrons!)
  if (palmettoSpots.length > 0) {
    const palmettoMat = new THREE.MeshStandardMaterial({
      map: palmettoTex,
      alphaTest: 0.38,
      vertexColors: true,
      roughness: 0.78,
      side: THREE.DoubleSide,
    });
    applyWindSway(palmettoMat, 0.16);
    const palmettoInst = new THREE.InstancedMesh(createSawPalmettoGeometry(), palmettoMat, palmettoSpots.length);
    palmettoInst.castShadow = false;
    palmettoInst.receiveShadow = false;
    palmettoSpots.forEach((s, i) => {
      dummy.position.set(s.x, LAND_Y, s.z);
      dummy.rotation.set(0, s.yaw, 0);
      dummy.scale.set(s.scale, s.scale, s.scale);
      dummy.updateMatrix();
      palmettoInst.setMatrixAt(i, dummy.matrix);
      const tint = new THREE.Color().setHSL(0.29 + (rand() - 0.5) * 0.06, 0.12, 0.9 + (rand() - 0.5) * 0.16);
      palmettoInst.setColorAt(i, tint);
    });
    group.add(palmettoInst);
  }

  // D. Instanced Feathery Swaying Beach Sea Oats (ZERO upside-down cones!)
  if (oatSpots.length > 0) {
    const oatMat = new THREE.MeshStandardMaterial({
      map: seaOatsTex,
      alphaTest: 0.32,
      roughness: 0.85,
      side: THREE.DoubleSide,
    });
    applyWindSway(oatMat, 0.28);
    const oatInst = new THREE.InstancedMesh(createSeaOatTuftGeometry(), oatMat, oatSpots.length);
    oatSpots.forEach((o, i) => {
      dummy.position.set(o.x, o.y, o.z);
      dummy.rotation.set(0, o.yaw, 0);
      dummy.scale.set(o.scale, o.scale, o.scale);
      dummy.updateMatrix();
      oatInst.setMatrixAt(i, dummy.matrix);
    });
    group.add(oatInst);
  }

  scene.add(group);

  return {
    group,
    update(elapsed: number) {
      windUniform.value = elapsed;
    },
  };
}
