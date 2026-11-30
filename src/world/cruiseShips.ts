import * as THREE from 'three';
import type { TextureBundle } from '../graphics/textures';
import type { WorldLabel } from './types';

export type ShipLiveryId = 'royal' | 'disney' | 'carnival' | 'msc' | 'norwegian';

export interface CruiseShipSpec {
  id: string;
  name: string;
  line: string;
  livery: ShipLiveryId;
  length: number;   // meters
  beam: number;     // meters (waterline/main deck beam)
  decks: number;    // passenger superstructure decks above hull
  position: [number, number]; // [x, z]
  headingDeg: number; // Three.js rotation.y in degrees (0 = bow facing +X East)
  moving?: boolean;
}

export interface CruiseFleetSystem {
  group: THREE.Group;
  movingShip: THREE.Group;
  movingShipPos: THREE.Vector3;
  movingShipHeading: number;
  update: (dt: number, elapsed: number, nightFactor: number, animateTraffic: boolean) => void;
}

// Create curved ship hull mesh via multi-station lofted cross-sections (bow at +L/2, stern at -L/2)
function createLoftedHullGeometry(
  length: number,
  beam: number,
  draft: number,
  freeboard: number,
  axeBow = false
): THREE.BufferGeometry {
  const halfL = length * 0.5;
  const halfB = beam * 0.5;
  const stations = 34;
  const profilePts = 11; // bottom keel -> chine -> hull side -> sheer deck edge (starboard), mirrored on port

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Beam envelope along ship length t in [0=stern, 1=bow]
  const beamFactor = (t: number): number => {
    if (t > 0.72) {
      const u = (t - 0.72) / 0.28; // 0..1 toward bow
      return Math.pow(Math.max(0, 1 - Math.pow(u, 1.55)), 0.72);
    }
    if (t < 0.14) {
      const u = (0.14 - t) / 0.14;
      return 1.0 - 0.16 * u * u; // gracefully rounded cruise transom stern
    }
    return 1.0;
  };

  // Generate closed cross-section ring at each longitudinal station
  const rings: THREE.Vector3[][] = [];
  for (let i = 0; i <= stations; i++) {
    const t = i / stations;
    const xBase = -halfL + t * length;
    const bf = beamFactor(t);
    const w = Math.max(0.4, halfB * bf);
    // Slight bow sheer rise toward prow
    const sheerBoost = t > 0.75 ? Math.pow((t - 0.75) / 0.25, 1.8) * 3.2 : 0;
    const topY = freeboard + sheerBoost;
    // Bow rake: standard forward rake vs Norwegian Prima inverted axe-bow
    const bowRake = t > 0.78 ? ((t - 0.78) / 0.22) * (axeBow ? -4.5 : 8.5) : 0;

    // Cross-section from starboard deck edge -> hull side -> chine -> keel -> port chine -> port side -> port deck edge
    const ring: THREE.Vector3[] = [];
    const halfProfile: [number, number, number][] = [
      // [yFrac, wMult, xRakeFrac]
      [1.0, 1.04, 1.0],
      [0.72, 1.01, 0.78],
      [0.42, 0.98, 0.55],
      [0.16, 0.92, 0.3],
      [0.02, 0.76, 0.12],
      [0.0, 0.0, 0.0], // keel
    ];

    // Starboard (+Z) top -> keel
    for (let j = 0; j < halfProfile.length; j++) {
      const [yf, wm, rf] = halfProfile[j];
      const y = -draft + yf * (topY + draft);
      const z = w * wm;
      const x = xBase + bowRake * rf;
      ring.push(new THREE.Vector3(x, y, z));
    }
    // Port (-Z) keel -> top
    for (let j = halfProfile.length - 2; j >= 0; j--) {
      const [yf, wm, rf] = halfProfile[j];
      const y = -draft + yf * (topY + draft);
      const z = -w * wm;
      const x = xBase + bowRake * rf;
      ring.push(new THREE.Vector3(x, y, z));
    }
    rings.push(ring);
  }

  const ringLen = profilePts;
  for (let i = 0; i <= stations; i++) {
    const u = i / stations;
    for (let j = 0; j < ringLen; j++) {
      const p = rings[i][j];
      positions.push(p.x, p.y, p.z);
      uvs.push(u * 8, j / (ringLen - 1));
    }
  }

  for (let i = 0; i < stations; i++) {
    for (let j = 0; j < ringLen - 1; j++) {
      const a = i * ringLen + j;
      const b = (i + 1) * ringLen + j;
      const c = (i + 1) * ringLen + (j + 1);
      const d = i * ringLen + (j + 1);
      indices.push(a, d, b, b, d, c);
    }
  }

  // Cap top main deck (connect starboard top [0] to port top [ringLen-1])
  const deckBase = positions.length / 3;
  for (let i = 0; i <= stations; i++) {
    const stbd = rings[i][0];
    const port = rings[i][ringLen - 1];
    positions.push(stbd.x, stbd.y, stbd.z, port.x, port.y, port.z);
    uvs.push((i / stations) * 6, 0, (i / stations) * 6, 1);
  }
  for (let i = 0; i < stations; i++) {
    const a = deckBase + i * 2;
    const b = deckBase + i * 2 + 1;
    const c = deckBase + (i + 1) * 2;
    const d = deckBase + (i + 1) * 2 + 1;
    indices.push(a, c, b, b, c, d);
  }

  // Cap stern transom (station 0)
  const sternCenterIdx = positions.length / 3;
  positions.push(-halfL, freeboard * 0.45, 0);
  uvs.push(0.5, 0.5);
  for (let j = 0; j < ringLen - 1; j++) {
    indices.push(sternCenterIdx, j, j + 1);
  }
  indices.push(sternCenterIdx, ringLen - 1, 0);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Create a lofted superstructure balcony tier block (slightly curved prow)
function createSuperstructureSlab(
  xMin: number,
  xMax: number,
  halfWidth: number,
  height: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const len = xMax - xMin;
  const bowCurve = Math.min(26, len * 0.14);
  const w = halfWidth;

  // Shape in XY -> extruded along Y (after rotation)
  shape.moveTo(xMin, -w);
  shape.lineTo(xMax - bowCurve, -w);
  shape.quadraticCurveTo(xMax + 2, -w * 0.65, xMax, 0);
  shape.quadraticCurveTo(xMax + 2, w * 0.65, xMax - bowCurve, w);
  shape.lineTo(xMin, w);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    curveSegments: 16,
  });
  // Normalize UVs smoothly so cabin glass textures never tile 300x and alias on curved bow slabs!
  const uvAttr = geo.attributes.uv;
  if (uvAttr) {
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setXY(i, uvAttr.getX(i) * 0.025, uvAttr.getY(i) * 0.08);
    }
    uvAttr.needsUpdate = true;
  }
  // Rotate so shape XY maps to XZ and extrude depth maps to +Y
  geo.rotateX(-Math.PI / 2);
  return geo;
}

// Build a twisting tube waterslide
function createWaterSlide(
  points: THREE.Vector3[],
  radius: number,
  color: number,
  translucent = false
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, 36, radius, 10, false);
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: translucent ? 0.15 : 0.28,
    metalness: 0.15,
    transparent: translucent,
    opacity: translucent ? 0.68 : 1.0,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

function buildDetailedCruiseShip(
  spec: CruiseShipSpec,
  textures: TextureBundle,
  nightWindowMats: THREE.MeshStandardMaterial[],
  glowMats: THREE.MeshStandardMaterial[]
): THREE.Group {
  const ship = new THREE.Group();
  ship.name = spec.name;

  const L = spec.length;
  const B = spec.beam;
  const halfL = L * 0.5;
  const halfB = B * 0.5;
  const hullFreeboard = 12.2;
  const hullDraft = 4.2;

  // Palette per cruise line
  const palettes: Record<
    ShipLiveryId,
    {
      hull: number;
      stripe: number;
      accent: number;
      funnelPrimary: number;
      funnelSecondary: number;
      superWhite: number;
      glassTint: number;
    }
  > = {
    royal: {
      hull: 0xe6ecf3,
      stripe: 0x0b3d7e,
      accent: 0x0ea5e9,
      funnelPrimary: 0x0d3c78,
      funnelSecondary: 0xeff3f8,
      superWhite: 0xeaf0f6,
      glassTint: 0x1b4666,
    },
    disney: {
      hull: 0x101c33,
      stripe: 0xd9a742,
      accent: 0xc81e2b,
      funnelPrimary: 0xc81e2b,
      funnelSecondary: 0x111827,
      superWhite: 0xfbf8f0,
      glassTint: 0x1e3a52,
    },
    carnival: {
      hull: 0x102a5c,
      stripe: 0xd81f2a,
      accent: 0xfacc15,
      funnelPrimary: 0xd81f2a,
      funnelSecondary: 0x12326b,
      superWhite: 0xf6f8fb,
      glassTint: 0x224666,
    },
    msc: {
      hull: 0xf5f8fc,
      stripe: 0x0c244b,
      accent: 0x38bdf8,
      funnelPrimary: 0x0c244b,
      funnelSecondary: 0xffffff,
      superWhite: 0xf8fafc,
      glassTint: 0x1e496b,
    },
    norwegian: {
      hull: 0x0f2744,
      stripe: 0x06b6d4,
      accent: 0xf59e0b,
      funnelPrimary: 0x0c2c52,
      funnelSecondary: 0x38bdf8,
      superWhite: 0xf8fafc,
      glassTint: 0x1e4e6e,
    },
  };
  const pal = palettes[spec.livery];

  // Shared PBR Materials
  const hullMat = new THREE.MeshStandardMaterial({
    color: pal.hull,
    bumpMap: textures.hullSteelBump,
    bumpScale: 0.08,
    roughness: 0.34,
    metalness: 0.22,
  });
  const bootTopMat = new THREE.MeshStandardMaterial({
    color: 0x992323, // authentic marine antifouling red
    roughness: 0.52,
    metalness: 0.12,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const whiteMat = new THREE.MeshStandardMaterial({
    color: pal.superWhite,
    roughness: 0.42,
    metalness: 0.06,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: pal.stripe,
    roughness: 0.35,
    metalness: 0.25,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x263140,
    roughness: 0.45,
    metalness: 0.65,
  });
  const teakMat = new THREE.MeshStandardMaterial({
    map: textures.teakDeckMap,
    roughness: 0.76,
    metalness: 0.02,
  });
  const poolMat = new THREE.MeshStandardMaterial({
    map: textures.poolWaterMap,
    color: 0x32d6ed,
    emissive: 0x0d728a,
    emissiveIntensity: 0.35,
    roughness: 0.12,
    metalness: 0.1,
  });
  glowMats.push(poolMat);

  const cabinGlassMat = new THREE.MeshStandardMaterial({
    color: pal.glassTint,
    emissive: 0xffd28a,
    emissiveMap: textures.facadeCondoEmissive,
    emissiveIntensity: 0.14,
    roughness: 0.12,
    metalness: 0.62,
  });
  nightWindowMats.push(cabinGlassMat);

  const railingGlassMat = new THREE.MeshStandardMaterial({
    color: 0x89c4e1,
    roughness: 0.12,
    metalness: 0.32,
    transparent: true,
    opacity: 0.48,
  });
  const bridgeGlassMat = new THREE.MeshStandardMaterial({
    color: 0x0d2136,
    roughness: 0.08,
    metalness: 0.85,
  });

  // 1. Main Sculpted Hull + Red Boot-Top Waterline Skirt
  const hullGeo = createLoftedHullGeometry(L, B, hullDraft, hullFreeboard, spec.livery === 'norwegian');
  const hullMesh = new THREE.Mesh(hullGeo, hullMat);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  ship.add(hullMesh);

  // Antifouling waterline band (-3.5m to +2.0m)
  const bootGeo = createLoftedHullGeometry(L * 0.996, B * 1.016, 3.6, 2.05, spec.livery === 'norwegian');
  const bootMesh = new THREE.Mesh(bootGeo, bootTopMat);
  ship.add(bootMesh);

  // Decorative hull livery stripe along mid-hull (clean offset prevents close-up z-fighting)
  const stripeGeo = createLoftedHullGeometry(L * 0.985, B * 1.018, -hullFreeboard + 3.2, hullFreeboard - 1.1, spec.livery === 'norwegian');
  const stripeMesh = new THREE.Mesh(stripeGeo, stripeMat);
  ship.add(stripeMesh);

  // Promenade dark glass window band right below lifeboats
  const promBand = new THREE.Mesh(
    new THREE.BoxGeometry(L * 0.76, 2.1, B * 0.985),
    cabinGlassMat
  );
  promBand.position.set(-L * 0.04, hullFreeboard - 2.3, 0);
  ship.add(promBand);

  // Forward Helipad / Bow Crew Deck (classic on Oasis & Carnival ships)
  const helipad = new THREE.Mesh(
    new THREE.CylinderGeometry(7.2, 7.2, 0.35, 24),
    new THREE.MeshStandardMaterial({ color: 0x3b4856, roughness: 0.7 })
  );
  helipad.position.set(halfL - 26, hullFreeboard + 1.8, 0);
  ship.add(helipad);
  const hRing = new THREE.Mesh(
    new THREE.RingGeometry(4.6, 5.3, 24),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, side: THREE.DoubleSide })
  );
  hRing.rotation.x = -Math.PI / 2;
  hRing.position.set(halfL - 26, hullFreeboard + 2.02, 0);
  ship.add(hRing);

  // 2. Lifeboats + Steel Davits along BOTH Port and Starboard Promenade Decks!
  const lifeboatCountPerSide = Math.min(11, Math.floor(L / 31));
  const boatHullGeo = new THREE.CapsuleGeometry(1.45, 7.2, 6, 12);
  boatHullGeo.rotateZ(Math.PI / 2);
  const boatTopGeo = new THREE.CapsuleGeometry(1.38, 6.8, 6, 12);
  boatTopGeo.rotateZ(Math.PI / 2);
  const boatOrangeMat = new THREE.MeshStandardMaterial({
    color: spec.livery === 'disney' ? 0xf5b700 : 0xf97316, // Disney uses iconic yellow lifeboats!
    roughness: 0.35,
  });
  const boatWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.38 });
  const davitGeo = new THREE.BoxGeometry(0.45, 3.6, 1.8);

  const boatMatrices: THREE.Matrix4[] = [];
  const davitMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  const lbStart = -L * 0.34;
  const lbSpan = L * 0.60;
  for (let side of [-1, 1]) {
    for (let i = 0; i < lifeboatCountPerSide; i++) {
      const lx = lbStart + (i / Math.max(1, lifeboatCountPerSide - 1)) * lbSpan;
      const lz = side * (halfB - 0.8);
      const ly = hullFreeboard + 1.9;
      dummy.position.set(lx, ly, lz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 0.88, 0.92);
      dummy.updateMatrix();
      boatMatrices.push(dummy.matrix.clone());

      // Two davit arms per lifeboat
      for (const dx of [-3.8, 3.8]) {
        dummy.position.set(lx + dx, ly + 1.5, lz - side * 0.55);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        davitMatrices.push(dummy.matrix.clone());
      }
    }
  }
  const boatLowerInst = new THREE.InstancedMesh(boatHullGeo, boatWhiteMat, boatMatrices.length);
  const boatUpperInst = new THREE.InstancedMesh(boatTopGeo, boatOrangeMat, boatMatrices.length);
  const davitInst = new THREE.InstancedMesh(davitGeo, whiteMat, davitMatrices.length);
  boatMatrices.forEach((m, idx) => {
    boatLowerInst.setMatrixAt(idx, m);
    const mTop = m.clone();
    mTop.elements[13] += 0.52;
    boatUpperInst.setMatrixAt(idx, mTop);
  });
  davitMatrices.forEach((m, idx) => davitInst.setMatrixAt(idx, m));
  ship.add(boatLowerInst, boatUpperInst, davitInst);

  // 3. Multi-Deck Architectural Superstructure with Recessed Balconies, Individual Dividers & Glass Railings!
  const deckH = 2.92;
  const cabinDecks = Math.max(7, spec.decks - 6); // e.g., 9 to 12 stacked balcony tiers
  const baseY = hullFreeboard + 3.6;

  const dividerGeo = new THREE.BoxGeometry(0.16, deckH - 0.45, 2.35);
  const dividerMat = new THREE.MeshStandardMaterial({ color: 0xe6ecf2, roughness: 0.42 });
  const dividerMatrices: THREE.Matrix4[] = [];

  const isOasisSplit = spec.livery === 'royal';
  const isMscTerrace = spec.livery === 'msc';

  for (let d = 0; d < cabinDecks; d++) {
    const dy = baseY + d * deckH;
    // Slight realistic forward step-back on upper decks
    const stepFront = d > cabinDecks - 3 ? (d - (cabinDecks - 3)) * 10 : d * 1.4;
    // MSC Seashore has famous cascading terraced aft stern
    const stepBack = isMscTerrace ? d * 5.2 : d > cabinDecks - 3 ? (d - (cabinDecks - 3)) * 7 : d * 1.1;

    const xMin = -halfL + 10 + stepBack;
    const xMax = halfL - 36 - stepFront;
    const tierHalfW = halfB * (0.975 - (d > cabinDecks - 2 ? 0.03 : 0));

    // White overhanging floor slab (balcony floor)
    const slabGeo = createSuperstructureSlab(xMin, xMax, tierHalfW, 0.48);
    const slab = new THREE.Mesh(slabGeo, whiteMat);
    slab.position.y = dy;
    slab.castShadow = d % 2 === 0;
    slab.receiveShadow = true;
    ship.add(slab);

    // Recessed cabin glass wall (inset by 2.2m for genuine 3D balcony depth!)
    if (isOasisSplit && d >= 1) {
      // Royal Caribbean Oasis-class iconic twin split-superstructure with open-air Boardwalk/Central Park canyon!
      const wingW = tierHalfW * 0.38;
      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(
          new THREE.BoxGeometry(xMax - xMin - 18, deckH - 0.46, wingW),
          cabinGlassMat
        );
        wing.position.set((xMin + xMax) * 0.5 - 6, dy + 0.48 + (deckH - 0.46) * 0.5, side * (tierHalfW - 2.1 - wingW * 0.5));
        ship.add(wing);
      }
      // Forward joined core
      const fwdCore = new THREE.Mesh(
        createSuperstructureSlab(xMax - 68, xMax - 2.5, tierHalfW - 2.1, deckH - 0.46),
        cabinGlassMat
      );
      fwdCore.position.y = dy + 0.48;
      ship.add(fwdCore);
    } else {
      const coreGeo = createSuperstructureSlab(xMin + 1.6, xMax - 2.2, tierHalfW - 2.1, deckH - 0.46);
      const core = new THREE.Mesh(coreGeo, cabinGlassMat);
      core.position.y = dy + 0.48;
      ship.add(core);
    }

    // Continuous tinted glass balcony railings on both sides
    const railLen = xMax - xMin - 24;
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(railLen, 1.15, 0.14),
        railingGlassMat
      );
      rail.position.set((xMin + xMax) * 0.5 - 4, dy + 1.05, side * (tierHalfW - 0.18));
      ship.add(rail);

      // Populate individual 3D balcony dividers every 3.6m!
      const divStart = xMin + 6;
      const divEnd = xMax - 22;
      for (let bx = divStart; bx <= divEnd; bx += 3.8) {
        dummy.position.set(bx, dy + 0.48 + (deckH - 0.45) * 0.5, side * (tierHalfW - 1.15));
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        dividerMatrices.push(dummy.matrix.clone());
      }
    }
  }

  // Instanced balcony dividers (single draw call for thousands of crisp balcony partitions!)
  if (dividerMatrices.length > 0) {
    const divInst = new THREE.InstancedMesh(dividerGeo, dividerMat, dividerMatrices.length);
    dividerMatrices.forEach((m, idx) => divInst.setMatrixAt(idx, m));
    ship.add(divInst);
  }

  // 4. Navigation Bridge & Cantilevered Bridge Wings!
  const bridgeY = baseY + (cabinDecks - 2.6) * deckH;
  const bridgeX = halfL - 54;
  const bridgeBody = new THREE.Mesh(
    new THREE.BoxGeometry(16, 4.2, B * 1.24), // wings extend prominently beyond hull beam!
    whiteMat
  );
  bridgeBody.position.set(bridgeX, bridgeY, 0);
  bridgeBody.castShadow = true;
  ship.add(bridgeBody);

  const bridgeWindows = new THREE.Mesh(
    new THREE.BoxGeometry(16.4, 2.25, B * 1.25),
    bridgeGlassMat
  );
  bridgeWindows.position.set(bridgeX + 0.3, bridgeY + 0.4, 0);
  ship.add(bridgeWindows);

  // Port (Red) and Starboard (Green) Bridge Wing Navigation Lights
  const addNavLight = (x: number, y: number, z: number, col: number) => {
    const m = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 3.0 });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 8), m);
    bulb.position.set(x, y, z);
    ship.add(bulb);
  };
  addNavLight(bridgeX + 5, bridgeY + 2.4, -B * 0.62, 0xef4444); // Port red
  addNavLight(bridgeX + 5, bridgeY + 2.4, B * 0.62, 0x22c55e);  // Starboard green

  // 5. Lido / Top Resort Sun Deck: Teak Flooring, Swimming Pools, Loungers, Radar Domes & Exterior Stairs!
  const topDeckY = baseY + cabinDecks * deckH;
  const topDeckLen = L * 0.68;
  const topDeck = new THREE.Mesh(
    new THREE.BoxGeometry(topDeckLen, 0.6, B * 0.88),
    teakMat
  );
  topDeck.position.set(-L * 0.05, topDeckY, 0);
  topDeck.receiveShadow = true;
  ship.add(topDeck);

  // Top deck glass wind-screen railings
  for (const side of [-1, 1]) {
    const windScreen = new THREE.Mesh(
      new THREE.BoxGeometry(topDeckLen, 2.1, 0.2),
      railingGlassMat
    );
    windScreen.position.set(-L * 0.05, topDeckY + 1.3, side * (B * 0.44));
    ship.add(windScreen);
  }

  // Forward Solarium / Observation Glass Dome
  const solarium = new THREE.Mesh(
    new THREE.SphereGeometry(B * 0.34, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.48),
    railingGlassMat
  );
  solarium.scale.set(1.4, 0.55, 1.0);
  solarium.position.set(halfL - 78, topDeckY + 0.3, 0);
  ship.add(solarium);

  // Resort Swimming Pools (2 to 3 gleaming turquoise pools with white coping rims!)
  const poolOffsets = [22, -16, -68];
  for (const px of poolOffsets) {
    const rim = new THREE.Mesh(new THREE.BoxGeometry(20, 0.65, 12), whiteMat);
    rim.position.set(px, topDeckY + 0.45, 0);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(18.2, 10.2), poolMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(px, topDeckY + 0.8, 0);
    ship.add(rim, water);
  }

  // Instanced Sun Deck Loungers (crisp rows of white & blue deck chairs around the pools!)
  const loungerGeo = new THREE.BoxGeometry(1.9, 0.45, 0.72);
  const loungerMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.55 });
  const loungerMats: THREE.Matrix4[] = [];
  for (let lx = -90; lx <= 55; lx += 4.2) {
    for (const side of [-1, 1]) {
      for (const row of [0, 1]) {
        dummy.position.set(lx, topDeckY + 0.55, side * (9.5 + row * 2.8));
        dummy.rotation.set(0, side > 0 ? 0.15 : -0.15, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        loungerMats.push(dummy.matrix.clone());
      }
    }
  }
  const loungerInst = new THREE.InstancedMesh(loungerGeo, loungerMat, loungerMats.length);
  loungerMats.forEach((m, i) => loungerInst.setMatrixAt(i, m));
  ship.add(loungerInst);

  // Forward Navigation Mast + Satcom Golf-Ball Radar Domes
  const mastBaseX = halfL - 60;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.35, 19, 10), whiteMat);
  mast.position.set(mastBaseX, topDeckY + 9.5, 0);
  const crossYard = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 13), whiteMat);
  crossYard.position.set(mastBaseX, topDeckY + 13.5, 0);
  const mastLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 3.5 })
  );
  mastLight.position.set(mastBaseX, topDeckY + 19.3, 0);
  ship.add(mast, crossYard, mastLight);

  for (const [rx, rz, r] of [
    [mastBaseX - 8, -7, 2.2],
    [mastBaseX - 8, 7, 2.2],
    [mastBaseX - 18, 0, 2.8],
  ]) {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), whiteMat);
    dome.position.set(rx, topDeckY + r + 0.4, rz);
    ship.add(dome);
  }

  // 6. Signature Line-Specific Funnels, Waterslides & Iconic Top-Deck Attractions!
  const funnelPriMat = new THREE.MeshStandardMaterial({
    color: pal.funnelPrimary,
    roughness: 0.34,
    metalness: 0.18,
  });
  const funnelSecMat = new THREE.MeshStandardMaterial({
    color: pal.funnelSecondary,
    roughness: 0.38,
    metalness: 0.22,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: pal.accent,
    roughness: 0.32,
    metalness: 0.2,
  });

  if (spec.livery === 'disney') {
    // DISNEY WISH: Twin iconic red funnels with black top caps and twin gold bands + AquaMouse clear tube!
    for (const fx of [6, -66]) {
      const fGroup = new THREE.Group();
      fGroup.position.set(fx, topDeckY + 0.5, 0);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 7.6, 17.5, 16), funnelPriMat);
      body.scale.set(1.65, 1, 0.78);
      body.position.y = 8.8;
      body.rotation.z = 0.14;
      body.castShadow = true;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(4.9, 5.3, 4.2, 16), funnelSecMat);
      cap.scale.set(1.65, 1, 0.78);
      cap.position.set(-1.3, 18.6, 0);
      cap.rotation.z = 0.14;
      const goldBand = new THREE.Mesh(new THREE.CylinderGeometry(6.3, 6.7, 1.4, 16), stripeMat);
      goldBand.scale.set(1.68, 1, 0.8);
      goldBand.position.set(-0.4, 12.2, 0);
      goldBand.rotation.z = 0.14;
      fGroup.add(body, cap, goldBand);
      ship.add(fGroup);
    }
    // Translucent AquaMouse water coaster tube looping overhead!
    ship.add(
      createWaterSlide(
        [
          new THREE.Vector3(-42, topDeckY + 3, 12),
          new THREE.Vector3(-12, topDeckY + 11, 17),
          new THREE.Vector3(24, topDeckY + 10, 15),
          new THREE.Vector3(30, topDeckY + 9, -14),
          new THREE.Vector3(-18, topDeckY + 7, -16),
          new THREE.Vector3(-48, topDeckY + 2.5, -10),
        ],
        1.35,
        0x7dd3fc,
        true
      )
    );
  } else if (spec.livery === 'carnival') {
    // CARNIVAL MARDI GRAS: Iconic sculpted Whale-Tail Funnel + BOLT Sea Coaster elevated steel track!
    const fx = -34;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 8.8, 14, 14), funnelPriMat);
    base.scale.set(1.5, 1, 0.75);
    base.position.set(fx, topDeckY + 7, 0);
    base.rotation.z = 0.24;
    base.castShadow = true;
    // Left & Right sweeping red whale-tail wings!
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(10.5, 3.2, 12.5), funnelPriMat);
      wing.position.set(fx - 4.2, topDeckY + 15.2, side * 6.5);
      wing.rotation.set(side * 0.28, side * 0.18, 0.22);
      wing.castShadow = true;
      const tip = new THREE.Mesh(new THREE.BoxGeometry(8.5, 2.2, 4.5), funnelSecMat);
      tip.position.set(fx - 5.0, topDeckY + 16.5, side * 12.5);
      tip.rotation.set(side * 0.3, 0, 0.22);
      ship.add(wing, tip);
    }
    ship.add(base);

    // BOLT Ultimate Sea Coaster elevated undulating steel track looping aft!
    ship.add(
      createWaterSlide(
        [
          new THREE.Vector3(-55, topDeckY + 6, 13),
          new THREE.Vector3(-85, topDeckY + 12, 15),
          new THREE.Vector3(-124, topDeckY + 10, 9),
          new THREE.Vector3(-134, topDeckY + 8, 0),
          new THREE.Vector3(-124, topDeckY + 11, -10),
          new THREE.Vector3(-82, topDeckY + 14, -15),
          new THREE.Vector3(-52, topDeckY + 7, -13),
          new THREE.Vector3(-42, topDeckY + 6, 0),
        ],
        0.75,
        0x38bdf8,
        false
      )
    );
    // Vibrant yellow & orange WaterWorks spiral slides
    ship.add(
      createWaterSlide(
        [
          new THREE.Vector3(-58, topDeckY + 14, 7),
          new THREE.Vector3(-48, topDeckY + 11, 16),
          new THREE.Vector3(-36, topDeckY + 7, 13),
          new THREE.Vector3(-42, topDeckY + 3, 6),
        ],
        1.15,
        0xfacc15
      )
    );
  } else if (spec.livery === 'royal') {
    // ROYAL CARIBBEAN OASIS-CLASS (Utopia / Wonder): Twin slanted funnels + Ultimate Abyss purple stern slides + Perfect Storm!
    for (const side of [-1, 1]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(11, 15, 5.2), funnelPriMat);
      f.position.set(-48, topDeckY + 7.5, side * 9.5);
      f.rotation.z = 0.22;
      f.castShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(12, 3.2, 5.6), darkMetalMat);
      cap.position.set(-50, topDeckY + 15.2, side * 9.5);
      cap.rotation.z = 0.22;
      ship.add(f, cap);
    }
    // Iconic Ultimate Abyss twin purple/magenta dry slides cascading down the aft stern!
    for (const side of [-1, 1]) {
      ship.add(
        createWaterSlide(
          [
            new THREE.Vector3(-halfL + 42, topDeckY + 2, side * 5.5),
            new THREE.Vector3(-halfL + 22, topDeckY - 6, side * 8.5),
            new THREE.Vector3(-halfL + 14, topDeckY - 16, side * 4.5),
            new THREE.Vector3(-halfL + 20, hullFreeboard + 8, side * 7.5),
          ],
          1.25,
          0xa855f7
        )
      );
    }
    // Perfect Storm colorful midship water slides (yellow + cyan)
    ship.add(
      createWaterSlide(
        [
          new THREE.Vector3(-18, topDeckY + 13, 12),
          new THREE.Vector3(-4, topDeckY + 9, 19),
          new THREE.Vector3(6, topDeckY + 5, 14),
          new THREE.Vector3(-8, topDeckY + 2, 10),
        ],
        1.15,
        0xfacc15
      )
    );
    ship.add(
      createWaterSlide(
        [
          new THREE.Vector3(-18, topDeckY + 13, -12),
          new THREE.Vector3(-2, topDeckY + 9, -19),
          new THREE.Vector3(8, topDeckY + 5, -13),
          new THREE.Vector3(-6, topDeckY + 2, -10),
        ],
        1.15,
        0x06b6d4
      )
    );
  } else {
    // MSC SEASHORE & NORWEGIAN PRIMA: Sleek sculpted aerodynamic funnel + vibrant waterslides
    const fx = -28;
    const funnel = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 8.2, 16.5, 16), funnelPriMat);
    funnel.scale.set(1.85, 1, 0.72);
    funnel.position.set(fx, topDeckY + 8.2, 0);
    funnel.rotation.z = 0.25;
    funnel.castShadow = true;
    const band = new THREE.Mesh(new THREE.BoxGeometry(15, 2.2, 11), accentMat);
    band.position.set(fx - 1.5, topDeckY + 11.5, 0);
    band.rotation.z = 0.25;
    ship.add(funnel, band);

    // Twisting colorful slide
    ship.add(
      createWaterSlide(
        [
          new THREE.Vector3(-62, topDeckY + 12, 8),
          new THREE.Vector3(-76, topDeckY + 8, 16),
          new THREE.Vector3(-64, topDeckY + 4, 14),
          new THREE.Vector3(-54, topDeckY + 1.8, 7),
        ],
        1.15,
        spec.livery === 'msc' ? 0x22d3ee : 0xf97316
      )
    );
  }

  // Warm deck string-lighting strip under top deck overhang (shines warmly at twilight & night!)
  const deckGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfff2cc,
    emissive: 0xffc966,
    emissiveIntensity: 0.4,
  });
  glowMats.push(deckGlowMat);
  for (const side of [-1, 1]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(topDeckLen * 0.92, 0.35, 0.35), deckGlowMat);
    strip.position.set(-L * 0.05, topDeckY - 0.35, side * (B * 0.46));
    ship.add(strip);
  }

  // Position & orient in exact verified Port Canaveral berth!
  ship.position.set(spec.position[0], 0, spec.position[1]);
  ship.rotation.y = (spec.headingDeg * Math.PI) / 180;

  return ship;
}

// Detailed Port Canaveral Harbor Tugboat (escorting departing cruise ship & moored at tug basin)
function buildTugboat(colorHex: number): THREE.Group {
  const tug = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.48, metalness: 0.22 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72 });
  const cabinMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.38 });
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.85 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x16324a, roughness: 0.1, metalness: 0.8 });

  const hull = new THREE.Mesh(new THREE.BoxGeometry(27, 4.2, 10.5), hullMat);
  hull.position.y = 0.8;
  hull.castShadow = true;
  const bowNose = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 4.6, 4.2, 12), hullMat);
  bowNose.position.set(13.5, 0.8, 0);
  const bowFender = new THREE.Mesh(new THREE.TorusGeometry(5.1, 0.65, 8, 16, Math.PI), rubberMat);
  bowFender.rotation.x = Math.PI / 2;
  bowFender.rotation.z = -Math.PI / 2;
  bowFender.position.set(13.5, 2.1, 0);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(26, 0.4, 9.8), deckMat);
  deck.position.y = 3.0;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(10.5, 3.6, 7.2), cabinMat);
  cabin.position.set(2, 5.0, 0);
  cabin.castShadow = true;
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.8, 5.8), cabinMat);
  bridge.position.set(3.2, 8.2, 0);
  const bridgeWin = new THREE.Mesh(new THREE.BoxGeometry(7.0, 1.3, 6.0), glassMat);
  bridgeWin.position.set(3.3, 8.4, 0);
  // Twin exhaust stacks
  for (const sz of [-2.2, 2.2]) {
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.75, 5.2, 10), hullMat);
    stack.position.set(-4.5, 7.8, sz);
    tug.add(stack);
  }
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 7.5, 8), cabinMat);
  mast.position.set(3.2, 13.0, 0);

  tug.add(hull, bowNose, bowFender, deck, cabin, bridge, bridgeWin, mast);
  return tug;
}

export function buildCruiseFleet(
  scene: THREE.Scene,
  textures: TextureBundle,
  labels: WorldLabel[]
): CruiseFleetSystem {
  const group = new THREE.Group();
  group.name = 'PortCanaveralCruiseFleet';

  const nightWindowMats: THREE.MeshStandardMaterial[] = [];
  const glowMats: THREE.MeshStandardMaterial[] = [];

  // Exact verified zero-collision water berth coordinates computed from OSM seawalls!
  // Recall: Three.js rotation.y = -shapelyDeg
  const fleetSpecs: CruiseShipSpec[] = [
    {
      id: 'utopia',
      name: 'Utopia of the Seas',
      line: 'Royal Caribbean International · CT-1',
      livery: 'royal',
      length: 362,
      beam: 48,
      decks: 18,
      position: [-188, 19],
      headingDeg: -2,
    },
    {
      id: 'mardi-gras',
      name: 'Carnival Mardi Gras',
      line: 'Carnival Cruise Line · CT-3',
      livery: 'carnival',
      length: 344,
      beam: 42,
      decks: 18,
      position: [1033, 17],
      headingDeg: -2,
    },
    {
      id: 'disney-wish',
      name: 'Disney Wish',
      line: 'Disney Cruise Line · CT-8',
      livery: 'disney',
      length: 341,
      beam: 39,
      decks: 15,
      position: [-1851, -496],
      headingDeg: -45, // Iconic 45-degree NW-SE angle at Disney Terminal 8!
    },
    {
      id: 'msc-seashore',
      name: 'MSC Seashore',
      line: 'MSC Cruises · CT-10',
      livery: 'msc',
      length: 339,
      beam: 41,
      decks: 18,
      position: [-1729, -320],
      headingDeg: 2,
    },
    {
      id: 'wonder',
      name: 'Wonder of the Seas',
      line: 'Royal Caribbean International · CT-5',
      livery: 'royal',
      length: 360,
      beam: 46,
      decks: 18,
      position: [-1530, -876],
      headingDeg: -92,
    },
    {
      id: 'norwegian-prima',
      name: 'Norwegian Prima (Departing)',
      line: 'Norwegian Cruise Line · Main Channel',
      livery: 'norwegian',
      length: 299,
      beam: 40,
      decks: 16,
      position: [1950, -58],
      headingDeg: 1.5,
      moving: true,
    },
  ];

  let movingShip!: THREE.Group;

  for (const spec of fleetSpecs) {
    const shipObj = buildDetailedCruiseShip(spec, textures, nightWindowMats, glowMats);
    group.add(shipObj);
    if (spec.moving) {
      movingShip = shipObj;
    }
    labels.push({
      text: `🚢 ${spec.name}`,
      position: [spec.position[0], 68, spec.position[1]],
      kind: 'ship',
    });
  }

  // Harbor Escort Tugboat accompanying Norwegian Prima + 2 moored Port Canaveral tugboats
  const escortTug = buildTugboat(0xb91c1c);
  escortTug.position.set(1740, 0, -20);
  group.add(escortTug);

  const mooredTug1 = buildTugboat(0x1d4ed8);
  mooredTug1.position.set(-540, 0, -18);
  mooredTug1.rotation.y = 0.08;
  group.add(mooredTug1);

  const mooredTug2 = buildTugboat(0xb91c1c);
  mooredTug2.position.set(-600, 0, -22);
  mooredTug2.rotation.y = -0.05;
  group.add(mooredTug2);

  scene.add(group);

  // State for departing cruise ship cruising smoothly through the inlet out to the Atlantic and looping gracefully
  let channelProgress = 0.34; // starts right by Jetty Park Pier for instant dramatic sightseeing!
  const movingShipPos = new THREE.Vector3(1950, 0, -58);
  let movingShipHeading = 0;

  return {
    group,
    movingShip,
    movingShipPos,
    movingShipHeading,
    update(dt, elapsed, nightFactor, animateTraffic) {
      // Dynamic night illumination on cruise ships (zero artificial amber glow in midday!)
      const n = THREE.MathUtils.smoothstep(nightFactor, 0.15, 0.82);
      const winEmissive = n * 2.4;
      for (const m of nightWindowMats) {
        m.emissiveIntensity = winEmissive;
      }
      const glowEmissive = THREE.MathUtils.lerp(0.08, 2.8, n);
      for (const m of glowMats) {
        m.emissiveIntensity = glowEmissive;
      }

      if (animateTraffic) {
        // Sail smoothly at realistic harbor departure speed (~6.5 knots ≈ 3.4 m/s -> accelerated slightly to 9.5 m/s so motion is visibly alive!)
        channelProgress = (channelProgress + dt * 0.0042) % 1.0;
      }
      const x = THREE.MathUtils.lerp(1360, 3450, channelProgress);
      const z = -56 - Math.max(0, x - 2400) * 0.04;
      const heading = x > 2400 ? 0.04 : 0.0;

      // Subtle realistic ocean swell heave & roll when outside the jetties
      const oceanFactor = THREE.MathUtils.smoothstep(x, 2100, 2700);
      const heave = Math.sin(elapsed * 0.75) * (0.06 + oceanFactor * 0.28);
      const roll = Math.sin(elapsed * 0.55) * (0.002 + oceanFactor * 0.011);

      movingShip.position.set(x, heave, z);
      movingShip.rotation.set(roll, heading, Math.cos(elapsed * 0.65) * oceanFactor * 0.004);
      movingShipPos.set(x, 0, z);
      movingShipHeading = heading;

      // Escort tugboat keeps station off starboard quarter until outside the jetties
      const tugX = Math.min(x - 195, 2320);
      escortTug.position.set(tugX, Math.sin(elapsed * 1.4) * 0.14, z + 38);
      escortTug.rotation.set(Math.sin(elapsed * 1.2) * 0.02, 0.04, 0);
    },
  };
}
