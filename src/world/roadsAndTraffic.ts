import * as THREE from 'three';
import earcut from 'earcut';
import type { GeographyData, OsmRoad } from './types';
import type { TextureBundle } from '../graphics/textures';

export interface RoadsAndTrafficSystem {
  group: THREE.Group;
  update: (dt: number, elapsed: number, nightFactor: number, animate: boolean) => void;
}

interface TrafficAgent {
  pts: [number, number][];
  segLens: number[];
  totalLen: number;
  dist: number;
  speed: number;
  laneOffset: number;
  dir: 1 | -1;
  color: THREE.Color;
}

function getRoadWidth(hw: string, lanes: number): number {
  switch (hw) {
    case 'motorway':
    case 'trunk':
      return Math.max(14, lanes * 3.8);
    case 'primary':
      return Math.max(12.5, lanes * 3.6);
    case 'secondary':
      return Math.max(10.5, lanes * 3.4);
    case 'tertiary':
      return Math.max(8.8, lanes * 3.2);
    case 'motorway_link':
    case 'trunk_link':
    case 'primary_link':
      return 7.5;
    case 'residential':
    case 'unclassified':
      return 7.2;
    default:
      return 5.4;
  }
}

export function buildRoadsAndTraffic(
  scene: THREE.Scene,
  roads: OsmRoad[],
  geoData: GeographyData,
  textures: TextureBundle
): RoadsAndTrafficSystem {
  const group = new THREE.Group();
  group.name = 'RoadsStreetFurnitureAndTraffic';

  const ROAD_Y = 1.92;
  const SIDEWALK_Y = 2.04;

  const roadPos: number[] = [];
  const roadUv: number[] = [];
  const swPos: number[] = [];
  const swUv: number[] = [];

  const majorPaths: [number, number][][] = [];
  const lampTransforms: { x: number; z: number; yaw: number }[] = [];
  const signTransforms: { x: number; z: number; yaw: number }[] = [];
  const hydrantPositions: [number, number][] = [];
  const signalPositions: [number, number][] = [];
  const intersectionMap = new Map<string, number>();

  let seed = 7711;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (const r of roads) {
    const pts = r.pts;
    if (pts.length < 2) continue;

    const w = getRoadWidth(r.hw, r.lanes);
    const halfW = w * 0.5;
    const isMajor = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'].includes(r.hw);
    const hasSidewalk = ['primary', 'secondary', 'tertiary', 'residential'].includes(r.hw);
    const yBase = r.bridge ? ROAD_Y + 0.14 : ROAD_Y + (isMajor ? 0.05 : 0.0);

    // Track major drivable paths for live moving vehicles
    if (isMajor && pts.length >= 3) {
      let lenSum = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        lenSum += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      }
      if (lenSum > 140) {
        majorPaths.push(pts);
      }
    }

    let distAcc = 0;
    let lampAcc = 0;

    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i];
      const [x1, z1] = pts[i + 1];
      // Skip distant Banana River water bridge segments (handled by elevated SR 528 bridge)
      if (x0 < -2220 && z0 > 200 && z0 < 460) continue;

      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz);
      if (len < 0.8) continue;

      const nx = -dz / len;
      const nz = dx / len;

      // Asphalt road ribbon quad
      const lx0 = x0 - nx * halfW, lz0 = z0 - nz * halfW;
      const rx0 = x0 + nx * halfW, rz0 = z0 + nz * halfW;
      const lx1 = x1 - nx * halfW, lz1 = z1 - nz * halfW;
      const rx1 = x1 + nx * halfW, rz1 = z1 + nz * halfW;

      const v0 = distAcc * 0.06;
      const v1 = (distAcc + len) * 0.06;

      roadPos.push(
        lx0, yBase, lz0, rx0, yBase, rz0, lx1, yBase, lz1,
        rx0, yBase, rz0, rx1, yBase, rz1, lx1, yBase, lz1
      );
      roadUv.push(0, v0, 1, v0, 0, v1, 1, v0, 1, v1, 0, v1);

      // Raised concrete sidewalks & curbs on both sides of city streets
      if (hasSidewalk && !r.bridge) {
        const swW = 2.0;
        for (const side of [-1, 1]) {
          const inOff = side * (halfW + 0.1);
          const outOff = side * (halfW + 0.1 + swW);
          const ax = x0 + nx * inOff, az = z0 + nz * inOff;
          const bx = x0 + nx * outOff, bz = z0 + nz * outOff;
          const cx = x1 + nx * inOff, cz = z1 + nz * inOff;
          const ex = x1 + nx * outOff, ez = z1 + nz * outOff;
          if (side > 0) {
            swPos.push(
              ax, SIDEWALK_Y, az, bx, SIDEWALK_Y, bz, cx, SIDEWALK_Y, cz,
              bx, SIDEWALK_Y, bz, ex, SIDEWALK_Y, ez, cx, SIDEWALK_Y, cz
            );
          } else {
            swPos.push(
              bx, SIDEWALK_Y, bz, ax, SIDEWALK_Y, az, ex, SIDEWALK_Y, ez,
              ax, SIDEWALK_Y, az, cx, SIDEWALK_Y, cz, ex, SIDEWALK_Y, ez
            );
          }
          swUv.push(0, v0, 1, v0, 0, v1, 1, v0, 1, v1, 0, v1);
        }
      }

      // Streetlights, traffic signs, and fire hydrants along major roads & Port Canaveral streets
      if (isMajor && lampTransforms.length < 480) {
        lampAcc += len;
        if (lampAcc >= 58) {
          lampAcc = 0;
          const yaw = Math.atan2(dx, dz);
          const side = (lampTransforms.length % 2 === 0 ? 1 : -1);
          const lx = x0 + dx * 0.5 + nx * side * (halfW + 1.6);
          const lz = z0 + dz * 0.5 + nz * side * (halfW + 1.6);
          lampTransforms.push({ x: lx, z: lz, yaw: yaw + (side > 0 ? Math.PI : 0) });

          if (rand() < 0.28 && hydrantPositions.length < 110) {
            hydrantPositions.push([lx + nx * side * 0.8, lz + nz * side * 0.8]);
          }
          if (rand() < 0.25 && signTransforms.length < 130) {
            signTransforms.push({ x: lx - nx * side * 0.2, z: lz - nz * side * 0.2, yaw });
          }
        }
      }

      // Detect major road intersections for traffic signal mast arms
      if (isMajor && i === 0) {
        const key = `${Math.round(x0 / 18)},${Math.round(z0 / 18)}`;
        const count = (intersectionMap.get(key) || 0) + 1;
        intersectionMap.set(key, count);
        if (count === 3 && signalPositions.length < 28) {
          signalPositions.push([x0, z0]);
        }
      }

      distAcc += len;
    }
  }

  // Build merged Asphalt Mesh
  if (roadPos.length > 0) {
    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPos, 3));
    rGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUv, 2));
    rGeo.computeVertexNormals();
    const rMat = new THREE.MeshStandardMaterial({
      map: textures.asphaltMap,
      bumpMap: textures.asphaltBump,
      bumpScale: 0.08,
      roughness: 0.88,
      metalness: 0.03,
      side: THREE.DoubleSide,
    });
    const rMesh = new THREE.Mesh(rGeo, rMat);
    rMesh.receiveShadow = true;
    group.add(rMesh);
  }

  // Build merged Concrete Sidewalks Mesh
  if (swPos.length > 0) {
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.Float32BufferAttribute(swPos, 3));
    sGeo.setAttribute('uv', new THREE.Float32BufferAttribute(swUv, 2));
    sGeo.computeVertexNormals();
    const sMat = new THREE.MeshStandardMaterial({
      map: textures.concreteMap,
      color: 0xdad7cf,
      roughness: 0.88,
      side: THREE.DoubleSide,
    });
    const sMesh = new THREE.Mesh(sGeo, sMat);
    sMesh.receiveShadow = true;
    group.add(sMesh);
  }

  // Build Surface Parking Lots (from real OSM parkings!) + Populate Parked Cars!
  const parkPos: number[] = [];
  const parkedCarSpots: { x: number; z: number; yaw: number }[] = [];
  for (const pk of geoData.parkings) {
    const pts = pk.pts;
    if (pts.length < 4) continue;
    const flat: number[] = [];
    const n = pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1] ? pts.length - 1 : pts.length;
    let cx = 0, cz = 0;
    for (let i = 0; i < n; i++) {
      flat.push(pts[i][0], pts[i][1]);
      cx += pts[i][0];
      cz += pts[i][1];
    }
    cx /= n;
    cz /= n;
    const idx = earcut(flat, undefined, 2);
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i], b = idx[i + 1], c = idx[i + 2];
      parkPos.push(
        flat[a * 2], ROAD_Y - 0.03, flat[a * 2 + 1],
        flat[c * 2], ROAD_Y - 0.03, flat[c * 2 + 1],
        flat[b * 2], ROAD_Y - 0.03, flat[b * 2 + 1]
      );
    }
    // Place 2–5 parked vehicles per parking lot
    if (parkedCarSpots.length < 280) {
      const yaw = Math.atan2(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
      const count = 2 + Math.floor(rand() * 3);
      for (let k = 0; k < count; k++) {
        parkedCarSpots.push({
          x: cx + (rand() - 0.5) * 18,
          z: cz + (rand() - 0.5) * 18,
          yaw: yaw + (rand() > 0.5 ? 0 : Math.PI),
        });
      }
    }
  }
  if (parkPos.length > 0) {
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.Float32BufferAttribute(parkPos, 3));
    pGeo.computeVertexNormals();
    const pMat = new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.92, side: THREE.DoubleSide });
    const pMesh = new THREE.Mesh(pGeo, pMat);
    pMesh.receiveShadow = true;
    group.add(pMesh);
  }

  // Instanced Streetlights (Pole + Arm + Warm Glowing Lamp Fixture!)
  const dummy = new THREE.Object3D();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.65, roughness: 0.4 });
  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff4d6,
    emissive: 0xffd27d,
    emissiveIntensity: 0.25,
  });

  if (lampTransforms.length > 0) {
    const poleInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.16, 8.2, 6), poleMat, lampTransforms.length);
    const armInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.14, 2.4), poleMat, lampTransforms.length);
    const bulbInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.45, 0.22, 0.9), lampBulbMat, lampTransforms.length);

    lampTransforms.forEach((lt, i) => {
      dummy.position.set(lt.x, SIDEWALK_Y + 4.1, lt.z);
      dummy.rotation.set(0, lt.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poleInst.setMatrixAt(i, dummy.matrix);

      const ax = lt.x + Math.cos(lt.yaw) * 1.1;
      const az = lt.z - Math.sin(lt.yaw) * 1.1;
      dummy.position.set(ax, SIDEWALK_Y + 8.15, az);
      dummy.rotation.set(0, lt.yaw + Math.PI / 2, 0);
      dummy.updateMatrix();
      armInst.setMatrixAt(i, dummy.matrix);

      const bx = lt.x + Math.cos(lt.yaw) * 2.1;
      const bz = lt.z - Math.sin(lt.yaw) * 2.1;
      dummy.position.set(bx, SIDEWALK_Y + 8.0, bz);
      dummy.updateMatrix();
      bulbInst.setMatrixAt(i, dummy.matrix);
    });
    group.add(poleInst, armInst, bulbInst);
  }

  // Instanced Fire Hydrants (red) & Speed/Stop Road Signs
  if (hydrantPositions.length > 0) {
    const hydInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.16, 0.2, 0.85, 8),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 }),
      hydrantPositions.length
    );
    hydrantPositions.forEach(([hx, hz], i) => {
      dummy.position.set(hx, SIDEWALK_Y + 0.42, hz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      hydInst.setMatrixAt(i, dummy.matrix);
    });
    group.add(hydInst);
  }

  if (signTransforms.length > 0) {
    const signPoleInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 2.7, 6), poleMat, signTransforms.length);
    const signFaceInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.75, 0.75, 0.06),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 }),
      signTransforms.length
    );
    signTransforms.forEach((st, i) => {
      dummy.position.set(st.x, SIDEWALK_Y + 1.35, st.z);
      dummy.rotation.set(0, st.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      signPoleInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(st.x, SIDEWALK_Y + 2.45, st.z);
      dummy.updateMatrix();
      signFaceInst.setMatrixAt(i, dummy.matrix);
    });
    group.add(signPoleInst, signFaceInst);
  }

  // Traffic Signal Mast Arms at Major Intersections
  const sigGreenMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 2.2 });
  const sigRedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2.2 });
  for (const [sx, sz] of signalPositions) {
    const sg = new THREE.Group();
    sg.position.set(sx + 7, SIDEWALK_Y, sz + 7);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 6.8, 8), poleMat);
    mast.position.y = 3.4;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 11, 8), poleMat);
    arm.rotation.z = Math.PI / 2;
    arm.position.set(-5.5, 6.4, 0);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.3, 0.45), new THREE.MeshStandardMaterial({ color: 0x1e293b }));
    head.position.set(-6.5, 5.7, 0);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 6), rand() > 0.5 ? sigGreenMat : sigRedMat);
    bulb.position.set(-6.5, 5.4, 0.25);
    sg.add(mast, arm, head, bulb);
    group.add(sg);
  }

  // Parked Vehicles (2-part body + cabin InstancedMesh!)
  const carBodyGeo = new THREE.BoxGeometry(1.95, 0.85, 4.4);
  const carCabinGeo = new THREE.BoxGeometry(1.72, 0.65, 2.2);
  const carMat = new THREE.MeshStandardMaterial({ roughness: 0.28, metalness: 0.55 });
  const carGlassMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.12, metalness: 0.8 });
  const carPalette = [0xf8fafc, 0x94a3b8, 0x1e293b, 0x1d4ed8, 0xb91c1c, 0x0f766e, 0xd97706, 0x475569];

  if (parkedCarSpots.length > 0) {
    const pBody = new THREE.InstancedMesh(carBodyGeo, carMat, parkedCarSpots.length);
    const pCab = new THREE.InstancedMesh(carCabinGeo, carGlassMat, parkedCarSpots.length);
    parkedCarSpots.forEach((c, i) => {
      dummy.position.set(c.x, ROAD_Y + 0.55, c.z);
      dummy.rotation.set(0, c.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pBody.setMatrixAt(i, dummy.matrix);
      pBody.setColorAt(i, new THREE.Color(carPalette[i % carPalette.length]));

      dummy.position.set(c.x, ROAD_Y + 1.25, c.z);
      dummy.updateMatrix();
      pCab.setMatrixAt(i, dummy.matrix);
    });
    group.add(pBody, pCab);
  }

  // Live Animated Road Traffic along Major Cape Canaveral & Port Arteries!
  const trafficAgents: TrafficAgent[] = [];
  const TRAFFIC_COUNT = 110;
  for (let i = 0; i < TRAFFIC_COUNT && majorPaths.length > 0; i++) {
    const pts = majorPaths[Math.floor(rand() * majorPaths.length)];
    const segLens: number[] = [];
    let totalLen = 0;
    for (let k = 0; k < pts.length - 1; k++) {
      const l = Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]);
      segLens.push(l);
      totalLen += l;
    }
    if (totalLen < 40) continue;
    const dir: 1 | -1 = rand() > 0.5 ? 1 : -1;
    trafficAgents.push({
      pts,
      segLens,
      totalLen,
      dist: rand() * totalLen,
      speed: 11 + rand() * 11, // 25–50 mph
      laneOffset: dir * 2.2,
      dir,
      color: new THREE.Color(carPalette[Math.floor(rand() * carPalette.length)]),
    });
  }

  const movBodyInst = new THREE.InstancedMesh(carBodyGeo, carMat, Math.max(1, trafficAgents.length));
  const movCabInst = new THREE.InstancedMesh(carCabinGeo, carGlassMat, Math.max(1, trafficAgents.length));
  trafficAgents.forEach((a, i) => movBodyInst.setColorAt(i, a.color));
  if (trafficAgents.length > 0) {
    group.add(movBodyInst, movCabInst);
  }

  // Live Pedestrians strolling along Jetty Park Pier, The Cove Boardwalk, and Beach Access!
  const pedPaths: [number, number, number, number][] = [
    [2050, 108, 2390, 99],   // Jetty Park Fishing Pier walkers
    [-820, 24, -415, 34],    // The Cove waterfront boardwalk
    [-250, 68, -110, 68],    // Cruise Terminal 1 promenade
    [1940, 220, 1790, 640],  // Jetty Park Beach walkers
  ];
  const PED_COUNT = 64;
  const pedState: { pathIdx: number; t: number; speed: number; dir: number; off: number }[] = [];
  for (let i = 0; i < PED_COUNT; i++) {
    pedState.push({
      pathIdx: i % pedPaths.length,
      t: rand(),
      speed: 0.005 + rand() * 0.006,
      dir: rand() > 0.5 ? 1 : -1,
      off: (rand() - 0.5) * 3.2,
    });
  }
  const pedBodyInst = new THREE.InstancedMesh(
    new THREE.CapsuleGeometry(0.24, 0.95, 4, 6),
    new THREE.MeshStandardMaterial({ roughness: 0.7 }),
    PED_COUNT
  );
  const pedHeadInst = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.18, 6, 6),
    new THREE.MeshStandardMaterial({ color: 0xe6be9a, roughness: 0.75 }),
    PED_COUNT
  );
  const shirtColors = [0x38bdf8, 0xf43f5e, 0xfbbf24, 0x10b981, 0xf8fafc, 0xa855f7, 0xf97316];
  for (let i = 0; i < PED_COUNT; i++) {
    pedBodyInst.setColorAt(i, new THREE.Color(shirtColors[i % shirtColors.length]));
  }
  group.add(pedBodyInst, pedHeadInst);

  scene.add(group);

  return {
    group,
    update(dt, elapsed, nightFactor, animate) {
      // Streetlights illuminate warmly as dusk/night arrives
      lampBulbMat.emissiveIntensity = THREE.MathUtils.lerp(0.12, 4.5, nightFactor);

      // Update moving vehicles along real OSM roads
      for (let i = 0; i < trafficAgents.length; i++) {
        const a = trafficAgents[i];
        if (animate) {
          a.dist += a.dir * a.speed * dt;
          if (a.dist > a.totalLen) a.dist -= a.totalLen;
          if (a.dist < 0) a.dist += a.totalLen;
        }
        // Locate segment
        let rem = a.dist;
        let segIdx = 0;
        while (segIdx < a.segLens.length - 1 && rem > a.segLens[segIdx]) {
          rem -= a.segLens[segIdx];
          segIdx++;
        }
        const segL = Math.max(0.1, a.segLens[segIdx]);
        const frac = rem / segL;
        const [x0, z0] = a.pts[segIdx];
        const [x1, z1] = a.pts[segIdx + 1];
        const dx = x1 - x0;
        const dz = z1 - z0;
        const nx = -dz / segL;
        const nz = dx / segL;

        const px = x0 + dx * frac + nx * a.laneOffset;
        const pz = z0 + dz * frac + nz * a.laneOffset;
        const yaw = Math.atan2(dx * a.dir, dz * a.dir);

        dummy.position.set(px, ROAD_Y + 0.56, pz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        movBodyInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(px, ROAD_Y + 1.24, pz);
        dummy.updateMatrix();
        movCabInst.setMatrixAt(i, dummy.matrix);
      }
      if (trafficAgents.length > 0) {
        movBodyInst.instanceMatrix.needsUpdate = true;
        movCabInst.instanceMatrix.needsUpdate = true;
      }

      // Update strolling pedestrians
      for (let i = 0; i < PED_COUNT; i++) {
        const p = pedState[i];
        if (animate) {
          p.t += p.dir * p.speed * dt;
          if (p.t > 1) { p.t = 1; p.dir = -1; }
          if (p.t < 0) { p.t = 0; p.dir = 1; }
        }
        const [x0, z0, x1, z1] = pedPaths[p.pathIdx];
        const px = x0 + (x1 - x0) * p.t;
        const pz = z0 + (z1 - z0) * p.t + p.off;
        const groundY = p.pathIdx === 0 ? 4.85 : SIDEWALK_Y;
        const bob = Math.abs(Math.sin(elapsed * 6.5 + i)) * 0.08;

        dummy.position.set(px, groundY + 0.85 + bob, pz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pedBodyInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(px, groundY + 1.62 + bob, pz);
        dummy.updateMatrix();
        pedHeadInst.setMatrixAt(i, dummy.matrix);
      }
      pedBodyInst.instanceMatrix.needsUpdate = true;
      pedHeadInst.instanceMatrix.needsUpdate = true;
    },
  };
}
