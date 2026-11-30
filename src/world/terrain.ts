import * as THREE from 'three';
import earcut from 'earcut';
import type { LandData, PolyWithHoles, WorldLabel } from './types';
import type { TextureBundle } from '../graphics/textures';

export interface SatBounds {
  core: { minX: number; maxX: number; minZ: number; maxZ: number };
  wide: { minX: number; maxX: number; minZ: number; maxZ: number };
}

// Triangulate a 2D polygon (with optional holes) into a horizontal Three.js BufferGeometry at height y
// Supports exact satellite orthophoto UV bounds so real Esri World Imagery aligns to sub-meter GPS accuracy!
export function triangulateFlatPoly(
  poly: PolyWithHoles,
  y: number,
  uvScale = 0.02,
  satBounds?: { minX: number; maxX: number; minZ: number; maxZ: number }
): THREE.BufferGeometry | null {
  const flatCoords: number[] = [];
  const holeIndices: number[] = [];

  const ext = poly.ext;
  if (ext.length < 3) return null;
  const extLen =
    ext.length > 3 && ext[0][0] === ext[ext.length - 1][0] && ext[0][1] === ext[ext.length - 1][1]
      ? ext.length - 1
      : ext.length;

  for (let i = 0; i < extLen; i++) {
    flatCoords.push(ext[i][0], ext[i][1]);
  }

  for (const hole of poly.holes) {
    if (hole.length < 3) continue;
    const hLen =
      hole.length > 3 &&
      hole[0][0] === hole[hole.length - 1][0] &&
      hole[0][1] === hole[hole.length - 1][1]
        ? hole.length - 1
        : hole.length;
    holeIndices.push(flatCoords.length / 2);
    for (let i = 0; i < hLen; i++) {
      flatCoords.push(hole[i][0], hole[i][1]);
    }
  }

  const indices = earcut(flatCoords, holeIndices.length > 0 ? holeIndices : undefined, 2);
  if (indices.length === 0) return null;

  const vertCount = flatCoords.length / 2;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  for (let i = 0; i < vertCount; i++) {
    const x = flatCoords[i * 2];
    const z = flatCoords[i * 2 + 1];
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    normals[i * 3] = 0;
    normals[i * 3 + 1] = 1;
    normals[i * 3 + 2] = 0;
    if (satBounds) {
      // Satellite image top (V=1 in Three.js flipY=true) corresponds to North (minZ), bottom (V=0) to South (maxZ)
      const u = (x - satBounds.minX) / (satBounds.maxX - satBounds.minX);
      const v = 1.0 - (z - satBounds.minZ) / (satBounds.maxZ - satBounds.minZ);
      uvs[i * 2] = u;
      uvs[i * 2 + 1] = v;
    } else {
      uvs[i * 2] = x * uvScale;
      uvs[i * 2 + 1] = z * uvScale;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));

  // Ensure +Y upward normals
  const i0 = indices[0], i1 = indices[1], i2 = indices[2];
  const ax = positions[i0 * 3], az = positions[i0 * 3 + 2];
  const bx = positions[i1 * 3], bz = positions[i1 * 3 + 2];
  const cx = positions[i2 * 3], cz = positions[i2 * 3 + 2];
  const crossY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
  if (crossY < 0) {
    for (let i = 0; i < indices.length; i += 3) {
      const tmp = indices[i + 1];
      indices[i + 1] = indices[i + 2];
      indices[i + 2] = tmp;
    }
  }

  geo.setIndex(indices);
  return geo;
}

function buildSkirtGeometry(
  rings: [number, number][][],
  topY: number,
  bottomY: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];

  for (const ring of rings) {
    let distAcc = 0;
    for (let i = 0; i < ring.length - 1; i++) {
      const [x0, z0] = ring[i];
      const [x1, z1] = ring[i + 1];
      const segLen = Math.hypot(x1 - x0, z1 - z0);
      if (segLen < 0.2) continue;

      // Top concrete light grey, bottom tidal waterline dark wet weathered concrete!
      positions.push(
        x0, topY, z0,
        x1, topY, z1,
        x0, bottomY, z0,

        x1, topY, z1,
        x1, bottomY, z1,
        x0, bottomY, z0
      );
      const u0 = distAcc * 0.1;
      const u1 = (distAcc + segLen) * 0.1;
      uvs.push(u0, 1, u1, 1, u0, 0, u1, 1, u1, 0, u0, 0);
      colors.push(
        0.92, 0.91, 0.88, 0.92, 0.91, 0.88, 0.34, 0.36, 0.32,
        0.92, 0.91, 0.88, 0.34, 0.36, 0.32, 0.34, 0.36, 0.32
      );
      distAcc += segLen;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export function buildTerrainAndHorizon(
  scene: THREE.Scene,
  landData: LandData,
  textures: TextureBundle,
  labels: WorldLabel[],
  satCoreTex?: THREE.Texture,
  satWideTex?: THREE.Texture,
  satBounds?: SatBounds
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'TerrainAndCoastline';

  const LAND_Y = 1.65;

  // 1. REAL SATELLITE ORTHOPHOTO TERRAIN + High-Frequency Close-Up Detail Texture (razor sharp from 10km down to 2m!)
  const coreTerrainMat = new THREE.MeshStandardMaterial({
    map: satCoreTex ?? textures.grassMap,
    color: satCoreTex ? 0xf2f0ec : 0xdbe6cf,
    roughness: 0.94,
    metalness: 0.0,
  });
  if (satCoreTex) {
    coreTerrainMat.onBeforeCompile = (shader) => {
      shader.uniforms.uGrassDetail = { value: textures.grassMap };
      shader.uniforms.uConcDetail = { value: textures.concreteMap };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTerrainWP;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvTerrainWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform sampler2D uGrassDetail;
           uniform sampler2D uConcDetail;
           varying vec3 vTerrainWP;`
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
           float gDist = length(cameraPosition - vTerrainWP);
           // Smoothly blend crisp high-res real ground texture in below 260m so satellite pixels never look blurry!
           float closeBlend = 1.0 - smoothstep(22.0, 260.0, gDist);
           if (closeBlend > 0.01) {
             vec2 detailUv = vTerrainWP.xz * 0.085;
             vec3 gTex = texture2D(uGrassDetail, detailUv).rgb;
             vec3 cTex = texture2D(uConcDetail, detailUv * 0.7).rgb;
             // Detect green vegetated pixels vs grey/tan paved/sand pixels directly from the satellite color!
             float greenness = clamp((diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) * 4.5 + 0.25, 0.0, 1.0);
             vec3 hiRes = mix(cTex, gTex, greenness);
             // Color-matched detail overlay preserves exact satellite hue while injecting razor-sharp 1cm micro-texture!
             vec3 detailMod = mix(diffuseColor.rgb, hiRes * (0.42 + diffuseColor.rgb * 0.92), closeBlend * 0.72);
             diffuseColor.rgb = detailMod;
           }`
        );
    };
  }
  const farTerrainMat = new THREE.MeshStandardMaterial({
    map: satWideTex ?? textures.grassMap,
    color: satWideTex ? 0xebe9e4 : 0xb5c9a3,
    roughness: 0.95,
    metalness: 0.0,
  });

  for (const poly of landData.coreLand) {
    const geo = triangulateFlatPoly(poly, LAND_Y, 0.012, satCoreTex && satBounds ? satBounds.core : undefined);
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, coreTerrainMat);
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  for (const poly of landData.farLand) {
    const geo = triangulateFlatPoly(poly, LAND_Y - 0.14, 0.004, satWideTex && satBounds ? satBounds.wide : undefined);
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, farTerrainMat);
    group.add(mesh);
  }

  // 2. Port Canaveral Weathered Concrete Seawalls with dark tidal waterline & marine fenders/bollards
  const seawallMat = new THREE.MeshStandardMaterial({
    map: textures.concreteMap,
    bumpMap: textures.concreteBump,
    bumpScale: 0.3,
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  const seawallGeo = buildSkirtGeometry(landData.seawalls, LAND_Y + 0.42, -2.8);
  const seawallMesh = new THREE.Mesh(seawallGeo, seawallMat);
  seawallMesh.receiveShadow = true;
  group.add(seawallMesh);

  const fenderMat = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.78 });
  const bollardMat = new THREE.MeshStandardMaterial({ color: 0xebb722, roughness: 0.42, metalness: 0.45 });
  const fenderGeo = new THREE.BoxGeometry(1.1, 1.5, 0.65);
  const bollardGeo = new THREE.CylinderGeometry(0.28, 0.36, 0.72, 8);

  const fenderMatrices: THREE.Matrix4[] = [];
  const bollardMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (const seg of landData.seawalls) {
    for (let i = 0; i < seg.length - 1; i++) {
      const [x0, z0] = seg[i];
      const [x1, z1] = seg[i + 1];
      const len = Math.hypot(x1 - x0, z1 - z0);
      if (len < 16) continue;
      const mx = (x0 + x1) * 0.5;
      const mz = (z0 + z1) * 0.5;
      if (mx < -2150 || mx > 1450 || mz < -1050 || mz > 180) continue;

      const angle = Math.atan2(x1 - x0, z1 - z0);
      const count = Math.floor(len / 24);
      for (let k = 1; k <= count; k++) {
        const t = k / (count + 1);
        const px = x0 + (x1 - x0) * t;
        const pz = z0 + (z1 - z0) * t;

        dummy.position.set(px, 1.05, pz);
        dummy.rotation.set(0, angle, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        fenderMatrices.push(dummy.matrix.clone());

        dummy.position.set(px, LAND_Y + 0.75, pz);
        dummy.updateMatrix();
        bollardMatrices.push(dummy.matrix.clone());
      }
    }
  }

  if (fenderMatrices.length > 0) {
    const fenders = new THREE.InstancedMesh(fenderGeo, fenderMat, fenderMatrices.length);
    const bollards = new THREE.InstancedMesh(bollardGeo, bollardMat, bollardMatrices.length);
    fenderMatrices.forEach((m, i) => fenders.setMatrixAt(i, m));
    bollardMatrices.forEach((m, i) => bollards.setMatrixAt(i, m));
    group.add(fenders, bollards);
  }

  // 3. Dock Apron fallback only if satellite imagery failed to load (never cover 4K satellite orthophotos with hazy overlays!)
  if (!satCoreTex) {
    const dockDetailMat = new THREE.MeshStandardMaterial({
      map: textures.concreteMap,
      color: 0xd5d2c8,
      roughness: 0.88,
    });
    for (const poly of landData.dockAprons) {
      const geo = triangulateFlatPoly(poly, LAND_Y + 0.08, 0.03);
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, dockDetailMat);
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }

  // 4. Sloped Wet-to-Dry Atlantic Beach Foreshore & Coastal Dunes!
  const drySandMat = new THREE.MeshStandardMaterial({
    map: textures.sandMap,
    bumpMap: textures.sandBump,
    bumpScale: 0.2,
    color: 0xebd9b9,
    roughness: 0.92,
    metalness: 0.0,
  });
  const wetSandMat = new THREE.MeshStandardMaterial({
    map: textures.sandMap,
    color: 0xb29a74,
    roughness: 0.28,
    metalness: 0.08,
  });

  // Sloped foreshore & dune ridge along Atlantic coastline
  const coastPts = landData.coastline;
  const slopePos: number[] = [];
  const slopeUv: number[] = [];
  const dunePos: number[] = [];
  const duneUv: number[] = [];

  for (let i = 0; i < coastPts.length - 1; i++) {
    const [x0, z0] = coastPts[i];
    const [x1, z1] = coastPts[i + 1];
    if ((z0 < 126 && z0 > -250) || (z1 < 126 && z1 > -250)) continue;
    const segLen = Math.hypot(x1 - x0, z1 - z0);
    if (segLen < 1 || segLen > 900) continue;

    const dx = x1 - x0;
    const dz = z1 - z0;
    let nx = -dz / segLen;
    let nz = dx / segLen;
    if (nx < 0) { nx = -nx; nz = -nz; }

    // Wet sand foreshore sloping cleanly into Atlantic surf
    const ax = x0 - nx * 8, az = z0 - nz * 8;
    const bx = x1 - nx * 8, bz = z1 - nz * 8;
    const cx = x0 + nx * 42, cz = z0 + nz * 42;
    const ex = x1 + nx * 42, ez = z1 + nz * 42;

    slopePos.push(
      ax, 1.58, az, bx, 1.58, bz, cx, -0.85, cz,
      bx, 1.58, bz, ex, -0.85, ez, cx, -0.85, cz
    );
    slopeUv.push(0, 0, segLen * 0.04, 0, 0, 1, segLen * 0.04, 0, segLen * 0.04, 1, 0, 1);

    // Subtle natural coastal dune ridge behind beach
    const d0x = x0 - nx * 42, d0z = z0 - nz * 42;
    const d1x = x1 - nx * 42, d1z = z1 - nz * 42;
    const c0x = x0 - nx * 60, c0z = z0 - nz * 60;
    const c1x = x1 - nx * 60, c1z = z1 - nz * 60;
    const b0x = x0 - nx * 84, b0z = z0 - nz * 84;
    const b1x = x1 - nx * 84, b1z = z1 - nz * 84;
    const crestY = 3.2 + Math.sin(z0 * 0.015) * 0.45;

    dunePos.push(
      d0x, LAND_Y + 0.05, d0z, d1x, LAND_Y + 0.05, d1z, c0x, crestY, c0z,
      d1x, LAND_Y + 0.05, d1z, c1x, crestY, c1z, c0x, crestY, c0z,
      c0x, crestY, c0z, c1x, crestY, c1z, b0x, LAND_Y, b0z,
      c1x, crestY, c1z, b1x, LAND_Y, b1z, b0x, LAND_Y, b0z
    );
    for (let k = 0; k < 4; k++) duneUv.push(0, 0, 2, 0, 0, 1);
  }

  if (slopePos.length > 0) {
    const slopeGeo = new THREE.BufferGeometry();
    slopeGeo.setAttribute('position', new THREE.Float32BufferAttribute(slopePos, 3));
    slopeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(slopeUv, 2));
    slopeGeo.computeVertexNormals();
    const slopeMesh = new THREE.Mesh(slopeGeo, wetSandMat);
    slopeMesh.material.side = THREE.DoubleSide;
    slopeMesh.receiveShadow = true;
    group.add(slopeMesh);
  }
  if (dunePos.length > 0) {
    const duneGeo = new THREE.BufferGeometry();
    duneGeo.setAttribute('position', new THREE.Float32BufferAttribute(dunePos, 3));
    duneGeo.setAttribute('uv', new THREE.Float32BufferAttribute(duneUv, 2));
    duneGeo.computeVertexNormals();
    const duneMesh = new THREE.Mesh(duneGeo, drySandMat);
    duneMesh.material.side = THREE.DoubleSide;
    duneMesh.receiveShadow = true;
    group.add(duneMesh);
  }

  // 5. Realistic Granite Breakwater Jetties
  buildRockJetties(group, textures);

  // 6. Distant Recognizable Space Coast Horizon Landmarks
  buildSpaceCoastHorizon(group, labels);

  scene.add(group);
  return group;
}

function buildRockJetties(parent: THREE.Group, textures: TextureBundle) {
  const boulderGeo = new THREE.DodecahedronGeometry(2.3, 1);
  const boulderMat = new THREE.MeshStandardMaterial({
    map: textures.concreteMap,
    bumpMap: textures.concreteBump,
    bumpScale: 0.35,
    color: 0x7b756b,
    roughness: 0.92,
    metalness: 0.04,
  });

  const jettyPaths: [number, number, number, number, number][] = [
    [2020, 84, 2495, 81, 10.5],  // South Jetty flanking north side of Jetty Park Pier
    [2320, -225, 2940, -212, 16], // North Jetty breakwater
  ];

  const matrices: THREE.Matrix4[] = [];
  const colors: THREE.Color[] = [];
  const dummy = new THREE.Object3D();
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (const [x0, z0, x1, z1, width] of jettyPaths) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.floor(len / 5.2);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const bx = x0 + (x1 - x0) * t;
      const bz = z0 + (z1 - z0) * t;
      for (let b = 0; b < 5; b++) {
        const offZ = (rand() - 0.5) * width;
        const offX = (rand() - 0.5) * 5.5;
        const edgeFade = 1 - Math.abs(offZ) / (width * 0.65);
        const y = 0.15 + edgeFade * 1.9 + rand() * 0.9;
        dummy.position.set(bx + offX, y, bz + offZ);
        dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
        dummy.scale.set(0.85 + rand() * 1.25, 0.6 + rand() * 0.75, 0.85 + rand() * 1.25);
        dummy.updateMatrix();
        matrices.push(dummy.matrix.clone());
        // Darker wet granite boulders near waterline, warmer sun-dried limestone on top
        const wetFactor = y < 1.1 ? 0.55 : 1.0;
        const shade = (0.48 + rand() * 0.24) * wetFactor;
        colors.push(new THREE.Color(shade, shade * 0.96, shade * 0.9));
      }
    }
  }

  const inst = new THREE.InstancedMesh(boulderGeo, boulderMat, matrices.length);
  inst.castShadow = true;
  inst.receiveShadow = true;
  matrices.forEach((m, i) => {
    inst.setMatrixAt(i, m);
    inst.setColorAt(i, colors[i]);
  });
  parent.add(inst);

  // Entrance Channel Navigation Beacons
  const beaconPoleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.6, roughness: 0.4 });
  const addBeacon = (x: number, z: number, colorHex: number) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 11, 8), beaconPoleMat);
    pole.position.set(x, 6.5, z);
    const lantern = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 10, 10),
      new THREE.MeshStandardMaterial({ color: colorHex, emissive: colorHex, emissiveIntensity: 4.0 })
    );
    lantern.position.set(x, 12.2, z);
    parent.add(pole, lantern);
  };
  addBeacon(2492, 81, 0xef4444);
  addBeacon(2938, -212, 0x22c55e);
}

function buildSpaceCoastHorizon(parent: THREE.Group, labels: WorldLabel[]) {
  const lhGroup = new THREE.Group();
  lhGroup.position.set(6100, 1.6, -5400);
  const bandHeight = 7.5;
  for (let i = 0; i < 6; i++) {
    const rBot = 4.6 - i * 0.45;
    const rTop = 4.6 - (i + 1) * 0.45;
    const mat = new THREE.MeshStandardMaterial({
      color: i % 2 === 0 ? 0x16191f : 0xf4f6f8,
      roughness: 0.65,
    });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, bandHeight, 16), mat);
    band.position.y = i * bandHeight + bandHeight * 0.5;
    lhGroup.add(band);
  }
  const lanternRoom = new THREE.Mesh(
    new THREE.CylinderGeometry(2.1, 2.2, 5.2, 12),
    new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffd27d, emissiveIntensity: 3.5 })
  );
  lanternRoom.position.y = 47.6;
  const cap = new THREE.Mesh(
    new THREE.ConeGeometry(2.6, 3.2, 12),
    new THREE.MeshStandardMaterial({ color: 0x1e242c, roughness: 0.5 })
  );
  cap.position.y = 51.6;
  lhGroup.add(lanternRoom, cap);
  parent.add(lhGroup);

  labels.push({ text: 'Cape Canaveral Lighthouse', position: [6100, 62, -5400], kind: 'landmark' });

  const vabGroup = new THREE.Group();
  vabGroup.position.set(-4200, 1.6, -11800);
  const vabMat = new THREE.MeshStandardMaterial({ color: 0xdce1e6, roughness: 0.72 });
  const vabDarkMat = new THREE.MeshStandardMaterial({ color: 0x2c3440, roughness: 0.68 });
  const vabBody = new THREE.Mesh(new THREE.BoxGeometry(158, 160, 218), vabMat);
  vabBody.position.y = 80;
  vabGroup.add(vabBody);
  const vabDoor = new THREE.Mesh(new THREE.BoxGeometry(28, 138, 220), vabDarkMat);
  vabDoor.position.set(0, 69, 0);
  vabGroup.add(vabDoor);
  const flagBlue = new THREE.Mesh(new THREE.BoxGeometry(24, 18, 2), new THREE.MeshStandardMaterial({ color: 0x1d3f8a }));
  flagBlue.position.set(-48, 118, 110);
  const flagRed = new THREE.Mesh(new THREE.BoxGeometry(36, 48, 2), new THREE.MeshStandardMaterial({ color: 0xb91c1c }));
  flagRed.position.set(-42, 92, 109.5);
  vabGroup.add(flagBlue, flagRed);
  parent.add(vabGroup);

  labels.push({ text: 'Kennedy Space Center · VAB', position: [-4200, 185, -11800], kind: 'landmark' });

  const towerMat = new THREE.MeshStandardMaterial({ color: 0x8f9ba8, roughness: 0.6, metalness: 0.5 });
  const rocketMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
  const padCoords: [number, number, string][] = [
    [3200, -9600, 'SLC-40 SpaceX Pad'],
    [-800, -11900, 'LC-39A Historic Pad'],
  ];
  for (const [px, pz, label] of padCoords) {
    const pad = new THREE.Group();
    pad.position.set(px, 1.6, pz);
    const base = new THREE.Mesh(new THREE.BoxGeometry(70, 10, 70), new THREE.MeshStandardMaterial({ color: 0x9ca3af }));
    base.position.y = 5;
    const tower = new THREE.Mesh(new THREE.BoxGeometry(16, 112, 16), towerMat);
    tower.position.set(-16, 62, 0);
    const rocket = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.4, 70, 12), rocketMat);
    rocket.position.set(4, 45, 0);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(2.2, 11, 12), rocketMat);
    nose.position.set(4, 85, 0);
    for (const [mx, mz] of [[-48, -48], [48, -48], [-48, 48], [48, 48]]) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.5, 135, 6), towerMat);
      mast.position.set(mx, 67.5, mz);
      pad.add(mast);
    }
    pad.add(base, tower, rocket, nose);
    parent.add(pad);
    labels.push({ text: label, position: [px, 145, pz], kind: 'landmark' });
  }
}
