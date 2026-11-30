import * as THREE from 'three';
import type { LandData, OsmBuilding, OsmRoad } from './types';

export interface VegetationSystem {
  group: THREE.Group;
  update: (elapsed: number) => void;
}

// Build a recognizable curved Sabal / Coconut Palm frond crown geometry (10 arched pinnate fronds!)
function createPalmCrownGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const frondCount = 11;

  for (let f = 0; f < frondCount; f++) {
    const yaw = (f / frondCount) * Math.PI * 2 + (f % 2) * 0.14;
    const pitch = f % 2 === 0 ? 0.35 : 0.72; // alternating upper and lower gracefully arching fronds
    const len = 3.2 + (f % 3) * 0.45;
    const segs = 5;

    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    const cBase = new THREE.Color(0x3f7a38);
    const cTip = new THREE.Color(0x699d44);

    for (let s = 0; s < segs; s++) {
      const t0 = s / segs;
      const t1 = (s + 1) / segs;
      const r0 = t0 * len;
      const r1 = t1 * len;
      // Graceful parabolic droop
      const y0 = Math.sin(pitch) * r0 - t0 * t0 * 1.45;
      const y1 = Math.sin(pitch) * r1 - t1 * t1 * 1.45;
      const w0 = Math.sin(t0 * Math.PI) * 0.85 + 0.12;
      const w1 = Math.sin(t1 * Math.PI) * 0.85 + 0.05;

      const cx0 = cosY * r0, cz0 = sinY * r0;
      const cx1 = cosY * r1, cz1 = sinY * r1;
      const px = -sinY, pz = cosY;

      // V-shaped leaf blade (left & right leaflets angled down slightly)
      const col = cBase.clone().lerp(cTip, (t0 + t1) * 0.5);

      // Left leaflet quad
      const l0x = cx0 + px * w0, l0y = y0 - w0 * 0.25, l0z = cz0 + pz * w0;
      const l1x = cx1 + px * w1, l1y = y1 - w1 * 0.25, l1z = cz1 + pz * w1;
      positions.push(
        cx0, y0, cz0, cx1, y1, cz1, l0x, l0y, l0z,
        cx1, y1, cz1, l1x, l1y, l1z, l0x, l0y, l0z
      );
      // Right leaflet quad
      const r0x = cx0 - px * w0, r0y = y0 - w0 * 0.25, r0z = cz0 - pz * w0;
      const r1x = cx1 - px * w1, r1y = y1 - w1 * 0.25, r1z = cz1 - pz * w1;
      positions.push(
        cx0, y0, cz0, r0x, r0y, r0z, cx1, y1, cz1,
        cx1, y1, cz1, r0x, r0y, r0z, r1x, r1y, r1z
      );

      for (let k = 0; k < 12; k++) {
        normals.push(0, 1, 0);
        colors.push(col.r, col.g, col.b);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

// Create a naturally curved Sabal/Coconut palm trunk geometry
function createCurvedPalmTrunkGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.32, 3.0, 0.1),
    new THREE.Vector3(0.55, 6.2, -0.05),
    new THREE.Vector3(0.45, 9.2, 0),
  ]);
  return new THREE.TubeGeometry(curve, 8, 0.24, 6, false);
}

// Create a multi-cluster Live Oak / Sea Grape coastal canopy geometry (NOT a single sphere!)
function createLiveOakCanopyGeometry(): THREE.BufferGeometry {
  const clusters: [number, number, number, number][] = [
    [0, 5.2, 0, 3.4],
    [2.3, 4.4, 1.2, 2.5],
    [-2.2, 4.5, 1.0, 2.6],
    [0.8, 4.6, -2.2, 2.4],
    [-1.4, 5.8, -1.3, 2.2],
    [1.6, 5.9, -0.4, 2.1],
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];

  for (let i = 0; i < clusters.length; i++) {
    const [cx, cy, cz, rad] = clusters[i];
    const g = new THREE.IcosahedronGeometry(rad, 1);
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const shade = 0.85 + (i % 3) * 0.1;
    const c = new THREE.Color(0x3a6432).multiplyScalar(shade);
    for (let k = 0; k < pos.count; k++) {
      positions.push(pos.getX(k) + cx, pos.getY(k) * 0.72 + cy, pos.getZ(k) + cz);
      normals.push(norm.getX(k), norm.getY(k), norm.getZ(k));
      colors.push(c.r, c.g, c.b);
    }
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return out;
}

// Point-in-polygon check for placing vegetation strictly on real land!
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

  // Inject gentle coastal breeze vertex sway into palm crowns & sea oats materials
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
         transformed.x += sway * max(0.0, length(position.xz) * 0.35 + position.y * 0.12);
         transformed.z += sway * 0.55 * max(0.0, length(position.xz) * 0.35);`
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
  for (const b of buildings) {
    markOcc(b.c[0], b.c[1], 1);
  }
  for (const r of roads) {
    for (let i = 0; i < r.pts.length; i += 2) {
      markOcc(r.pts[i][0], r.pts[i][1], 0);
    }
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

  let seed = 8855;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const palmSpots: { x: number; z: number; scale: number; yaw: number }[] = [];
  const oakSpots: { x: number; z: number; scale: number; yaw: number }[] = [];
  const shrubSpots: { x: number; z: number; scale: number; yaw: number }[] = [];

  // 1. Line major Port Canaveral & Cape Canaveral boulevards (A1A, Astronaut Blvd, George King Blvd, Jetty Park Rd) with iconic Florida Sabal Palms!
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
        const side = (s % 2 === 0 ? 1 : -1);
        const px = x0 + (x1 - x0) * t + nx * side * 11.5;
        const pz = z0 + (z1 - z0) * t + nz * side * 11.5;
        if (isOnCoreLand(px, pz) && !occupied.has(`${Math.round(px / 10)},${Math.round(pz / 10)}`)) {
          palmSpots.push({ x: px, z: pz, scale: 0.78 + rand() * 0.52, yaw: rand() * Math.PI * 2 });
        }
      }
    }
  }

  // 2. Scatter subtropical palms, live oaks, saw palmettos & mangroves across neighborhoods, parks, wetlands & Jetty Park!
  for (let attempt = 0; attempt < 9500 && palmSpots.length < 3200; attempt++) {
    const x = -2300 + rand() * 4400;
    const z = -1250 + rand() * 4900;
    // Keep commercial concrete port aprons uncluttered
    if (x > -2100 && x < 1400 && z > -980 && z < 260 && rand() < 0.85) continue;
    if (occupied.has(`${Math.round(x / 10)},${Math.round(z / 10)}`)) continue;
    if (!isOnCoreLand(x, z)) continue;

    const pick = rand();
    if (pick < 0.45) {
      palmSpots.push({ x, z, scale: 0.65 + rand() * 0.68, yaw: rand() * Math.PI * 2 });
    } else if (pick < 0.76 && oakSpots.length < 1500) {
      oakSpots.push({ x, z, scale: 0.72 + rand() * 0.75, yaw: rand() * Math.PI * 2 });
    } else if (shrubSpots.length < 1600) {
      shrubSpots.push({ x, z, scale: 0.7 + rand() * 0.9, yaw: rand() * Math.PI * 2 });
    }
  }

  // 3. Populate Sea Oats & Coastal Dune Grasses strictly on verified dry land along the Atlantic sand dune ridge!
  const oatSpots: { x: number; y: number; z: number; scale: number; yaw: number }[] = [];
  const coastPts = landData.coastline;
  for (let i = 0; i < coastPts.length - 1; i++) {
    const [x0, z0] = coastPts[i];
    const [x1, z1] = coastPts[i + 1];
    // Stay strictly south of Jetty Park inlet (z > 190) so sea oats never appear near the harbor entrance water!
    if (z0 < 190 || z1 < 190 || z0 > 4600) continue;
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 2 || len > 900) continue;
    let nx = -(z1 - z0) / len;
    let nz = (x1 - x0) / len;
    if (nx < 0) { nx = -nx; nz = -nz; }
    const count = Math.floor(len / 5.5);
    for (let k = 0; k < count && oatSpots.length < 1200; k++) {
      const t = rand();
      const inland = 52 + rand() * 26;
      const ox = x0 + (x1 - x0) * t - nx * inland;
      const oz = z0 + (z1 - z0) * t - nz * inland;
      if (isOnCoreLand(ox, oz)) {
        oatSpots.push({ x: ox, y: 2.8 + rand() * 0.65, z: oz, scale: 0.8 + rand() * 0.7, yaw: rand() * Math.PI * 2 });
      }
    }
  }

  const dummy = new THREE.Object3D();
  const LAND_Y = 1.72;

  // Build Instanced Sabal & Coconut Palms (Curved Trunk + Wind-Animated Frond Crown!)
  if (palmSpots.length > 0) {
    const trunkGeo = createCurvedPalmTrunkGeometry();
    const crownGeo = createPalmCrownGeometry();
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7b6a58, roughness: 0.92 });
    const crownMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.68,
      side: THREE.DoubleSide,
    });
    applyWindSway(crownMat, 0.24);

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

      // Crown sits at top of curved trunk (local offset [0.45, 9.2, 0] rotated by yaw)
      const tipX = p.x + Math.cos(p.yaw) * 0.45 * p.scale;
      const tipZ = p.z - Math.sin(p.yaw) * 0.45 * p.scale;
      dummy.position.set(tipX, LAND_Y + 9.1 * p.scale, tipZ);
      dummy.updateMatrix();
      crownInst.setMatrixAt(i, dummy.matrix);
    });
    group.add(trunkInst, crownInst);
  }

  // Build Instanced Florida Live Oaks & Coastal Mangroves
  if (oakSpots.length > 0) {
    const oakTrunkInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.28, 0.52, 4.2, 6),
      new THREE.MeshStandardMaterial({ color: 0x524539, roughness: 0.94 }),
      oakSpots.length
    );
    const oakCrownMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    const oakCrownInst = new THREE.InstancedMesh(createLiveOakCanopyGeometry(), oakCrownMat, oakSpots.length);
    oakCrownInst.castShadow = true;
    oakCrownInst.receiveShadow = true;

    oakSpots.forEach((o, i) => {
      dummy.position.set(o.x, LAND_Y + 2.0 * o.scale, o.z);
      dummy.rotation.set(0, o.yaw, 0);
      dummy.scale.set(o.scale, o.scale, o.scale);
      dummy.updateMatrix();
      oakTrunkInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(o.x, LAND_Y, o.z);
      dummy.updateMatrix();
      oakCrownInst.setMatrixAt(i, dummy.matrix);
    });
    group.add(oakTrunkInst, oakCrownInst);
  }

  // Build Instanced Saw Palmettos & Sea Grape Shrubs
  if (shrubSpots.length > 0) {
    const shrubMat = new THREE.MeshStandardMaterial({ color: 0x4b7439, roughness: 0.85 });
    const shrubInst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1.6, 0), shrubMat, shrubSpots.length);
    shrubSpots.forEach((s, i) => {
      dummy.position.set(s.x, LAND_Y + 0.85 * s.scale, s.z);
      dummy.rotation.set(0, s.yaw, 0);
      dummy.scale.set(s.scale * 1.25, s.scale * 0.72, s.scale * 1.25);
      dummy.updateMatrix();
      shrubInst.setMatrixAt(i, dummy.matrix);
    });
    group.add(shrubInst);
  }

  // Build Instanced Swaying Coastal Dune Sea Oats
  if (oatSpots.length > 0) {
    const oatMat = new THREE.MeshStandardMaterial({ color: 0x9aa45c, roughness: 0.88, side: THREE.DoubleSide });
    applyWindSway(oatMat, 0.32);
    const oatInst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.95, 1.85, 5, 1, true), oatMat, oatSpots.length);
    oatSpots.forEach((o, i) => {
      dummy.position.set(o.x, o.y, o.z);
      dummy.rotation.set(0, o.yaw, Math.PI); // inverted tuft fanning upward like sea oats!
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
