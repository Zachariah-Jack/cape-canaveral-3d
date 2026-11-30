import * as THREE from 'three';
import type { TextureBundle } from '../graphics/textures';
import type { WorldLabel } from './types';

export interface PortLandmarksResult {
  group: THREE.Group;
  heroExclusionZones: { x: number; z: number; r: number }[];
  update: (nightFactor: number) => void;
}

// Helper to create crisp canvas text signage for Cruise Terminals & Waterfront landmarks
function makeSignTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 96);
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 504, 88);
  ctx.fillStyle = fg;
  ctx.font = 'bold 42px Segoe UI, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 50);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildCruiseTerminal(
  name: string,
  x: number,
  z: number,
  rotYDeg: number,
  len: number,
  depth: number,
  style: 'modern' | 'disney',
  shipTargetX: number,
  shipTargetZ: number,
  textures: TextureBundle,
  nightMats: THREE.MeshStandardMaterial[]
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 1.85, z);
  g.rotation.y = (rotYDeg * Math.PI) / 180;

  const wallMat = new THREE.MeshStandardMaterial({
    color: style === 'disney' ? 0xf6efe0 : 0xe8edf2,
    map: textures.stuccoMap,
    roughness: 0.58,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: style === 'disney' ? 0x162b4d : 0xdde5ee,
    roughness: 0.42,
    metalness: 0.28,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x265478,
    emissive: 0xffd79b,
    emissiveIntensity: 0.15,
    roughness: 0.12,
    metalness: 0.65,
  });
  nightMats.push(glassMat);

  const accentMat = new THREE.MeshStandardMaterial({
    color: style === 'disney' ? 0xc89b3c : 0x0284c7,
    roughness: 0.35,
    metalness: 0.4,
  });

  // Main 2-story terminal concourse hall (15m tall)
  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(len, 14.5, depth), wallMat);
  mainBody.position.y = 7.25;
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  g.add(mainBody);

  // Sweeping glass curtain-wall facade facing the ship & drop-off side
  const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(len * 0.88, 10.5, depth + 0.5), glassMat);
  frontGlass.position.y = 7.5;
  g.add(frontGlass);

  // Structural vertical white steel mullions across glass facade
  const mullionCount = Math.floor(len / 11);
  for (let i = 0; i <= mullionCount; i++) {
    const mx = -len * 0.44 + (i / mullionCount) * len * 0.88;
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.65, 14.8, depth + 1.2), wallMat);
    col.position.set(mx, 7.4, 0);
    g.add(col);
  }

  // Iconic curved wing / barrel-vault terminal roof overhang
  const roofCurve = new THREE.Mesh(
    new THREE.CylinderGeometry(depth * 0.68, depth * 0.68, len + 10, 16, 1, false, -Math.PI * 0.35, Math.PI * 0.7),
    roofMat
  );
  roofCurve.rotation.z = Math.PI / 2;
  roofCurve.scale.set(0.32, 1, 1);
  roofCurve.position.y = 14.2;
  roofCurve.castShadow = true;
  g.add(roofCurve);

  // Drop-off porte-cochere canopy on landward side
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(len * 0.78, 0.9, 13), accentMat);
  canopy.position.set(0, 5.4, depth * 0.5 + 6.5);
  canopy.castShadow = true;
  g.add(canopy);
  for (let i = -3; i <= 3; i++) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.45, 5.4, 8), wallMat);
    pillar.position.set(i * (len * 0.11), 2.7, depth * 0.5 + 11.5);
    g.add(pillar);
  }

  // Illuminated Terminal Signage Band
  const signTex = makeSignTexture(
    name,
    style === 'disney' ? '#10213d' : '#0b3564',
    style === 'disney' ? '#f5d061' : '#ffffff'
  );
  const signMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(26, 4.6),
    new THREE.MeshStandardMaterial({ map: signTex, emissiveMap: signTex, emissive: 0xffffff, emissiveIntensity: 0.35 })
  );
  signMesh.position.set(0, 13.5, depth * 0.5 + 0.8);
  g.add(signMesh);

  // Rooftop HVAC mechanical units
  const hvacMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.7, metalness: 0.3 });
  for (let i = -2; i <= 2; i++) {
    const unit = new THREE.Mesh(new THREE.BoxGeometry(5.5, 2.4, 4.2), hvacMat);
    unit.position.set(i * 18, 17.5, 0);
    g.add(unit);
  }

  // Articulated Steel & Glass Passenger Boarding Bridges (2 gangways reaching right toward the docked cruise ship!)
  const worldGroup = new THREE.Group();
  worldGroup.add(g);

  const dx = shipTargetX - x;
  const dz = shipTargetZ - z;
  const distToShip = Math.hypot(dx, dz);
  if (distToShip > 20 && distToShip < 160) {
    const dirX = dx / distToShip;
    const dirZ = dz / distToShip;
    const perpX = -dirZ;
    const perpZ = dirX;
    const bridgeLen = Math.max(18, distToShip - 22);
    const yaw = Math.atan2(dirX, dirZ);

    const bridgeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.38, metalness: 0.45 });
    for (const off of [-26, 26]) {
      const startX = x + perpX * off + dirX * (depth * 0.45);
      const startZ = z + perpZ * off + dirZ * (depth * 0.45);
      const midX = startX + dirX * (bridgeLen * 0.5);
      const midZ = startZ + dirZ * (bridgeLen * 0.5);

      // Enclosed glass-sided passenger gangway tunnel
      const tunnel = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.6, bridgeLen), bridgeMat);
      tunnel.position.set(midX, 11.8, midZ);
      tunnel.rotation.y = yaw;
      tunnel.castShadow = true;
      const winBand = new THREE.Mesh(new THREE.BoxGeometry(3.55, 1.5, bridgeLen * 0.9), glassMat);
      winBand.position.set(midX, 12.1, midZ);
      winBand.rotation.y = yaw;
      // Mobile wheeled support gantry tower midway
      const tower = new THREE.Mesh(new THREE.BoxGeometry(4.2, 11.5, 4.2), accentMat);
      tower.position.set(startX + dirX * (bridgeLen * 0.65), 7.2, startZ + dirZ * (bridgeLen * 0.65));
      tower.rotation.y = yaw;

      worldGroup.add(tunnel, winBand, tower);
    }
  }

  return worldGroup;
}

function buildParkingGarage(
  x: number,
  z: number,
  rotYDeg: number,
  w: number,
  d: number,
  levels: number,
  textures: TextureBundle
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 1.85, z);
  g.rotation.y = (rotYDeg * Math.PI) / 180;

  const concMat = new THREE.MeshStandardMaterial({
    map: textures.concreteMap,
    color: 0xd0cdc4,
    roughness: 0.85,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 });
  const levelH = 3.4;

  // Inner dark shadow core so garage decks look genuinely open-air!
  const core = new THREE.Mesh(new THREE.BoxGeometry(w - 5, levels * levelH - 0.8, d - 5), darkMat);
  core.position.y = (levels * levelH) * 0.5;
  g.add(core);

  // Stacked concrete floor slabs & perimeter spandrel walls
  for (let lv = 0; lv < levels; lv++) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 1.45, d), concMat);
    slab.position.y = lv * levelH + 1.3;
    slab.castShadow = true;
    slab.receiveShadow = true;
    g.add(slab);
  }
  // Perimeter structural concrete columns
  for (let cx = -w * 0.48; cx <= w * 0.48; cx += 12) {
    for (const cz of [-d * 0.49, d * 0.49]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.95, levels * levelH, 0.95), concMat);
      col.position.set(cx, levels * levelH * 0.5, cz);
      g.add(col);
    }
  }
  // Stairwell / elevator towers on corners
  for (const sx of [-w * 0.44, w * 0.44]) {
    const stair = new THREE.Mesh(new THREE.BoxGeometry(7.5, levels * levelH + 4.5, 7.5), concMat);
    stair.position.set(sx, (levels * levelH + 4.5) * 0.5, d * 0.44);
    stair.castShadow = true;
    g.add(stair);
  }

  return g;
}

// Iconic 7-Story Port Canaveral Exploration Tower (670 Dave Nisbet Dr — verified [-774, 273])
function buildExplorationTower(x: number, z: number, nightMats: THREE.MeshStandardMaterial[]): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 1.85, z);

  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.35, metalness: 0.1 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1d6896,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.25,
    roughness: 0.08,
    metalness: 0.72,
  });
  nightMats.push(glassMat);

  // Curved billowing sail-like architectural fins & tapered glass core (7 stories = 34m!)
  const levels = 7;
  for (let i = 0; i < levels; i++) {
    const t = i / (levels - 1);
    const y = i * 4.6 + 2.3;
    // Iconic outward curve & taper
    const radiusX = 11.5 - t * 2.2 + Math.sin(t * Math.PI) * 3.8;
    const radiusZ = 9.0 - t * 1.4 + Math.sin(t * Math.PI) * 2.2;
    const shiftX = Math.sin(t * Math.PI * 0.85) * 3.5;

    const glassCore = new THREE.Mesh(new THREE.CylinderGeometry(radiusX * 0.9, radiusX * 0.95, 4.1, 20), glassMat);
    glassCore.scale.set(1, 1, radiusZ / radiusX);
    glassCore.position.set(shiftX, y, 0);
    glassCore.castShadow = true;
    g.add(glassCore);

    const floorSlab = new THREE.Mesh(new THREE.CylinderGeometry(radiusX * 1.05, radiusX * 1.05, 0.75, 20), whiteMat);
    floorSlab.scale.set(1, 1, radiusZ / radiusX);
    floorSlab.position.set(shiftX, y + 2.2, 0);
    g.add(floorSlab);
  }

  // Sweeping sculptural white sail ribs hugging the east & west sides
  for (const side of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 12, 0, 0),
      new THREE.Vector3(side * 16.5, 12, side * 2),
      new THREE.Vector3(side * 14.5, 24, side * 1),
      new THREE.Vector3(side * 7.5, 36.5, 0),
    ]);
    const rib = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 1.35, 8, false), whiteMat);
    rib.castShadow = true;
    g.add(rib);
  }

  // Top open-air 7th-floor observation deck canopy & beacon mast
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 11.5, 1.4, 20), whiteMat);
  crown.position.set(1.5, 34.8, 0);
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.65, 9.5, 8), whiteMat);
  spire.position.set(1.5, 39.8, 0);
  g.add(crown, spire);

  // Welcome plaza pedestal
  const plaza = new THREE.Mesh(
    new THREE.CylinderGeometry(24, 25, 0.6, 24),
    new THREE.MeshStandardMaterial({ color: 0xd9d2c5, roughness: 0.85 })
  );
  plaza.position.y = 0.3;
  g.add(plaza);

  return g;
}

// Jetty Park & 1,200-ft Malcolm E. McLouth Fishing Pier + Beach Lifeguard Towers
function buildJettyParkAndPier(textures: TextureBundle): THREE.Group {
  const g = new THREE.Group();

  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.pierWoodMap,
    roughness: 0.85,
  });
  const concMat = new THREE.MeshStandardMaterial({ color: 0x9fa3a8, roughness: 0.88 });
  const roofGreenMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.65 });

  // Pier runs 365m (1,200 ft!) east from [2040, 108] -> [2405, 98] alongside the South Rock Jetty
  const x0 = 2040, z0 = 108;
  const x1 = 2405, z1 = 98;
  const len = Math.hypot(x1 - x0, z1 - z0);
  const yaw = Math.atan2(x1 - x0, z1 - z0);
  const midX = (x0 + x1) * 0.5;
  const midZ = (z0 + z1) * 0.5;

  const pierGroup = new THREE.Group();
  pierGroup.position.set(midX, 0, midZ);
  pierGroup.rotation.y = yaw;

  // Main timber plank fishing deck (+4.6m above Atlantic surf!)
  const deck = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.45, len), woodMat);
  deck.position.y = 4.6;
  deck.castShadow = true;
  deck.receiveShadow = true;
  pierGroup.add(deck);

  // Wider T-head fishing platform at seaward end
  const tHead = new THREE.Mesh(new THREE.BoxGeometry(15.5, 0.5, 22), woodMat);
  tHead.position.set(0, 4.62, len * 0.5 - 10);
  tHead.castShadow = true;
  pierGroup.add(tHead);

  // Side wooden safety railings
  for (const side of [-3.25, 3.25]) {
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, len), woodMat);
    topRail.position.set(side, 5.75, 0);
    const midRail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, len), woodMat);
    midRail.position.set(side, 5.2, 0);
    pierGroup.add(topRail, midRail);
  }

  // Instanced Concrete Pilings anchored deep into the ocean seabed!
  const pilingGeo = new THREE.CylinderGeometry(0.32, 0.36, 9.5, 8);
  const pilingCount = Math.floor(len / 9) * 2;
  const pilingInst = new THREE.InstancedMesh(pilingGeo, concMat, pilingCount);
  const dummy = new THREE.Object3D();
  let pi = 0;
  for (let pz = -len * 0.48; pz < len * 0.48 && pi < pilingCount - 1; pz += 9) {
    for (const sx of [-2.8, 2.8]) {
      dummy.position.set(sx, 0.5, pz);
      dummy.updateMatrix();
      pilingInst.setMatrixAt(pi++, dummy.matrix);
    }
  }
  pierGroup.add(pilingInst);

  // Shaded Green-Roofed Fishing Gazebos along the pier
  for (const gz of [-90, 35, len * 0.5 - 10]) {
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.4, 2.4, 4), roofGreenMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.set(0, 8.6, gz);
    roof.castShadow = true;
    pierGroup.add(roof);
    for (const [px, pz] of [[-2.4, -2.4], [2.4, -2.4], [-2.4, 2.4], [2.4, 2.4]]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 3.2, 6), woodMat);
      post.position.set(px, 6.2, gz + pz);
      pierGroup.add(post);
    }
  }

  g.add(pierGroup);

  // Jetty Park Beach Concession Pavilion & Restroom Complex near [1955, 195]
  const pav = new THREE.Mesh(new THREE.BoxGeometry(28, 5.2, 16), new THREE.MeshStandardMaterial({ color: 0xf1ebe0 }));
  pav.position.set(1945, 4.3, 185);
  pav.castShadow = true;
  const pavRoof = new THREE.Mesh(new THREE.ConeGeometry(22, 4.5, 4), roofGreenMat);
  pavRoof.rotation.y = Math.PI / 4;
  pavRoof.scale.set(1.15, 1, 0.72);
  pavRoof.position.set(1945, 9.0, 185);
  g.add(pav, pavRoof);

  // Classic Florida Space Coast Elevated Lifeguard Towers along Jetty Park & Cape Canaveral Beach!
  const towerWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
  const towerRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 });
  const lifeguardCoords: [number, number][] = [
    [2010, 260],
    [1920, 440],
    [1760, 740],
    [1570, 1210],
    [1380, 1860],
    [1180, 2650],
  ];
  for (const [lx, lz] of lifeguardCoords) {
    const lt = new THREE.Group();
    lt.position.set(lx, 1.8, lz);
    for (const [sx, sz] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.0, 0.18), woodMat);
      leg.position.set(sx, 1.5, sz);
      lt.add(leg);
    }
    const booth = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.2, 2.6), towerWhite);
    booth.position.y = 4.0;
    booth.castShadow = true;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.4, 1.2, 4), towerRed);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 5.7;
    lt.add(booth, roof);
    g.add(lt);
  }

  return g;
}

// The Cove Waterfront Dining (Grills, Fishlips, Rusty's) + Marina Finger Piers & Pleasure Boats!
function buildTheCoveAndMarinas(textures: TextureBundle, nightMats: THREE.MeshStandardMaterial[]): THREE.Group {
  const g = new THREE.Group();

  const restaurants: [string, number, number, number, string][] = [
    ["GRILLS SEAFOOD DECK", -432, 49, 0x0f766e, '#0f766e'],
    ["FISHLIPS WATERFRONT", -630, 38, 0x0369a1, '#0369a1'],
    ["RUSTY'S OYSTER BAR", -803, 39, 0xb45309, '#b45309'],
  ];

  const woodMat = new THREE.MeshStandardMaterial({ map: textures.pierWoodMap, roughness: 0.85 });
  const warmWindowMat = new THREE.MeshStandardMaterial({
    color: 0x3b607a,
    emissive: 0xffc670,
    emissiveIntensity: 0.28,
    roughness: 0.15,
  });
  nightMats.push(warmWindowMat);

  for (const [name, rx, rz, roofHex, signBg] of restaurants) {
    const r = new THREE.Group();
    r.position.set(rx, 1.85, rz);

    // Coastal two-story waterfront restaurant with wraparound timber deck
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(36, 8.2, 20),
      new THREE.MeshStandardMaterial({ color: 0xf4ece0, map: textures.stuccoMap, roughness: 0.72 })
    );
    body.position.y = 4.1;
    body.castShadow = true;
    body.receiveShadow = true;
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(26, 4.8, 4),
      new THREE.MeshStandardMaterial({ color: roofHex, roughness: 0.55 })
    );
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.15, 1, 0.72);
    roof.position.y = 10.6;
    roof.castShadow = true;

    const windows = new THREE.Mesh(new THREE.BoxGeometry(32, 4.2, 20.4), warmWindowMat);
    windows.position.y = 4.4;

    // Waterfront boardwalk deck extending toward the harbor channel (North = -Z)
    const deck = new THREE.Mesh(new THREE.BoxGeometry(44, 0.5, 14), woodMat);
    deck.position.set(0, 0.4, -15);
    // Colorful tiki umbrellas on outdoor waterfront dining patio!
    const umbColors = [0xef4444, 0x0ea5e9, 0xf59e0b, 0x10b981];
    for (let u = -16; u <= 16; u += 8) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.8, 6), woodMat);
      pole.position.set(u, 1.8, -16);
      const top = new THREE.Mesh(
        new THREE.ConeGeometry(2.1, 0.9, 8),
        new THREE.MeshStandardMaterial({ color: umbColors[Math.abs(u) % umbColors.length], roughness: 0.7 })
      );
      top.position.set(u, 3.3, -16);
      r.add(pole, top);
    }

    // Crisp restaurant sign facing the water & road
    const sTex = makeSignTexture(name, signBg, '#ffffff');
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 2.8),
      new THREE.MeshStandardMaterial({ map: sTex, emissiveMap: sTex, emissive: 0xffffff, emissiveIntensity: 0.35 })
    );
    sign.position.set(0, 8.6, -10.3);
    sign.rotation.y = Math.PI;

    r.add(body, roof, windows, deck, sign);
    g.add(r);
  }

  // Marina Wooden Docks + 48 Moored Recreational Boats, Yachts & Fishing Charters along The Cove & West Marina!
  const boatHullWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.32 });
  const boatAccentBlue = new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.35 });
  const boatTeak = new THREE.MeshStandardMaterial({ color: 0xb08352, roughness: 0.75 });
  const mastMat = new THREE.MeshStandardMaterial({ color: 0xdbeafe, metalness: 0.7, roughness: 0.3 });

  const marinaStrips: [number, number, number, number][] = [
    [-470, 8, 12, -26],   // Grills Sunrise Marina slips
    [-680, 6, 12, -26],   // Fishlips Cove slips
    [-860, 8, 12, -26],   // Rusty's / Cove west slips
    [-1920, 48, 12, 18],  // West Basin Marina slips
  ];

  let seed = 9001;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (const [startX, startZ, count, zOffset] of marinaStrips) {
    // Main floating marina dock walkway
    const walkway = new THREE.Mesh(new THREE.BoxGeometry(count * 12 + 8, 0.4, 3.2), woodMat);
    walkway.position.set(startX - count * 5, 0.65, startZ);
    g.add(walkway);

    for (let i = 0; i < count; i++) {
      const bx = startX - i * 11.5;
      // Finger pier
      const finger = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.35, 13), woodMat);
      finger.position.set(bx - 5.2, 0.6, startZ + zOffset * 0.35);
      g.add(finger);

      if (rand() < 0.85) {
        const boat = new THREE.Group();
        const bLen = 8.5 + rand() * 8.5;
        const bBeam = 2.8 + rand() * 1.8;
        boat.position.set(bx, 0.35, startZ + zOffset * 0.48);
        boat.rotation.y = (rand() - 0.5) * 0.12 + (zOffset < 0 ? 0 : Math.PI);

        const hull = new THREE.Mesh(new THREE.BoxGeometry(bBeam, 1.4, bLen * 0.8), boatHullWhite);
        hull.position.y = 0.5;
        const bow = new THREE.Mesh(new THREE.ConeGeometry(bBeam * 0.55, bLen * 0.35, 4), boatHullWhite);
        bow.rotation.x = -Math.PI / 2;
        bow.rotation.z = Math.PI / 4;
        bow.position.set(0, 0.65, -bLen * 0.52);
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(bBeam + 0.08, 0.35, bLen * 0.78), boatAccentBlue);
        stripe.position.y = 0.95;
        const deck = new THREE.Mesh(new THREE.BoxGeometry(bBeam * 0.84, 0.25, bLen * 0.68), boatTeak);
        deck.position.y = 1.25;
        const cabin = new THREE.Mesh(new THREE.BoxGeometry(bBeam * 0.68, 1.5, bLen * 0.38), boatHullWhite);
        cabin.position.set(0, 2.0, bLen * 0.06);
        boat.add(hull, bow, stripe, deck, cabin);

        // ~35% sailboats with tall aluminum masts & furled sails
        if (rand() < 0.35) {
          const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 13.5, 6), mastMat);
          mast.position.set(0, 8.2, -0.5);
          boat.add(mast);
        }
        g.add(boat);
      }
    }
  }

  return g;
}

// Cargo Pier Gantry Cranes, Intermodal Containers, Fuel Tanks, Coast Guard Station & SR 528 Bridge!
function buildCargoCoastGuardAndBridge(textures: TextureBundle): THREE.Group {
  const g = new THREE.Group();

  // 1. North Cargo Pier Maritime Gantry Cranes (along North Cargo Berths x = -650 .. +450, z = -340)
  const craneBlue = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45, metalness: 0.55 });
  const craneYellow = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.48, metalness: 0.4 });
  const buildCrane = (cx: number, cz: number, colorMat: THREE.Material) => {
    const c = new THREE.Group();
    c.position.set(cx, 1.85, cz);
    // 4 portal legs
    for (const [lx, lz] of [[-7, -7], [7, -7], [-7, 7], [7, 7]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.5, 34, 1.5), colorMat);
      leg.position.set(lx, 17, lz);
      leg.castShadow = true;
      c.add(leg);
    }
    // Cross beams & machinery house
    const cross = new THREE.Mesh(new THREE.BoxGeometry(16, 2.4, 16), colorMat);
    cross.position.y = 26;
    const boom = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.8, 56), colorMat);
    boom.position.set(0, 34.5, 14);
    boom.castShadow = true;
    const apex = new THREE.Mesh(new THREE.BoxGeometry(4, 14, 4), colorMat);
    apex.position.set(0, 41, -3);
    c.add(cross, boom, apex);
    g.add(c);
  };
  buildCrane(-520, -370, craneBlue);
  buildCrane(-340, -370, craneBlue);
  buildCrane(280, -375, craneYellow);

  // Stacked colorful intermodal shipping containers behind North Cargo Piers
  const contColors = [0xb91c1c, 0x1d4ed8, 0x15803d, 0xd97706, 0x475569];
  const contGeo = new THREE.BoxGeometry(12.2, 2.6, 2.5);
  const contMats = contColors.map((col) => new THREE.MeshStandardMaterial({ color: col, roughness: 0.65, metalness: 0.3 }));
  let seed = 4421;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 10; col++) {
      const stackH = 1 + Math.floor(rand() * 3);
      for (let h = 0; h < stackH; h++) {
        const box = new THREE.Mesh(contGeo, contMats[Math.floor(rand() * contMats.length)]);
        box.position.set(-560 + col * 14.5, 1.85 + 1.3 + h * 2.65, -430 - row * 4.2);
        box.castShadow = h === stackH - 1;
        g.add(box);
      }
    }
  }

  // White Cylindrical Marine Fuel Storage Tanks (Port Canaveral South Cargo Tank Farm)
  const tankMat = new THREE.MeshStandardMaterial({ color: 0xedf2f7, roughness: 0.42, metalness: 0.25 });
  const tankCoords: [number, number, number][] = [
    [390, 145, 22],
    [455, 145, 22],
    [520, 145, 22],
    [420, 215, 18],
    [485, 215, 18],
    [550, 215, 18],
  ];
  for (const [tx, tz, rad] of tankCoords) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 15, 24), tankMat);
    tank.position.set(tx, 9.3, tz);
    tank.castShadow = true;
    tank.receiveShadow = true;
    g.add(tank);
  }

  // 2. U.S. Coast Guard Station Port Canaveral (verified [-1131, -782]) + White Coast Guard Cutter!
  const cgCutter = new THREE.Group();
  cgCutter.position.set(-1215, 0, -765);
  cgCutter.rotation.y = Math.PI * 0.48;
  const cgWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.32 });
  const cgOrange = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35 });
  const cHull = new THREE.Mesh(new THREE.BoxGeometry(46, 4.4, 8.2), cgWhite);
  cHull.position.y = 1.4;
  cHull.castShadow = true;
  const cStripe = new THREE.Mesh(new THREE.BoxGeometry(5.5, 4.1, 8.4), cgOrange);
  cStripe.position.set(11, 1.5, 0);
  cStripe.rotation.z = -0.32;
  const cSuper = new THREE.Mesh(new THREE.BoxGeometry(19, 4.8, 6.4), cgWhite);
  cSuper.position.set(2, 5.8, 0);
  const cMast = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.45, 10, 8), cgWhite);
  cMast.position.set(4, 12.2, 0);
  cgCutter.add(cHull, cStripe, cSuper, cMast);
  g.add(cgCutter);

  // 3. State Road 528 (Beachline Expressway) Elevated Causeway & Banana River Bridge (west from x=-2150 to -4950, z=320)
  const bridgeMat = new THREE.MeshStandardMaterial({ map: textures.concreteMap, color: 0xc8c6be, roughness: 0.85 });
  const roadMat = new THREE.MeshStandardMaterial({ map: textures.asphaltMap, roughness: 0.85 });
  const spanLen = 2800;
  const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(spanLen, 1.6, 26), bridgeMat);
  bridgeDeck.position.set(-3550, 12.5, 325);
  bridgeDeck.castShadow = true;
  bridgeDeck.receiveShadow = true;
  const bridgeAsph = new THREE.Mesh(new THREE.BoxGeometry(spanLen, 0.18, 22), roadMat);
  bridgeAsph.position.set(-3550, 13.4, 325);
  // Side guardrails
  for (const bz of [312.5, 337.5]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(spanLen, 1.25, 0.7), bridgeMat);
    rail.position.set(-3550, 13.8, bz);
    g.add(rail);
  }
  // Concrete support piers every 55m across Banana River!
  for (let bx = -4900; bx <= -2200; bx += 55) {
    for (const pz of [316, 334]) {
      const pier = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.6, 15, 10), bridgeMat);
      pier.position.set(bx, 5.2, pz);
      g.add(pier);
    }
  }
  g.add(bridgeDeck, bridgeAsph);

  return g;
}

export function buildPortLandmarks(
  scene: THREE.Scene,
  textures: TextureBundle,
  labels: WorldLabel[]
): PortLandmarksResult {
  const group = new THREE.Group();
  group.name = 'PortCanaveralHeroLandmarks';

  const nightMats: THREE.MeshStandardMaterial[] = [];
  const heroExclusionZones: { x: number; z: number; r: number }[] = [];

  const registerHero = (x: number, z: number, r: number) => {
    heroExclusionZones.push({ x, z, r });
  };

  // 1. All 6 Major Port Canaveral Cruise Terminals at EXACT verified OSM locations!
  const terminalSpecs: [string, number, number, number, number, number, 'modern' | 'disney', number, number][] = [
    ['CRUISE TERMINAL 1 · ROYAL CARIBBEAN', -193, 98, 0, 138, 42, 'modern', -188, 19],
    ['CRUISE TERMINAL 3 · CARNIVAL', 1028, 105, 0, 145, 44, 'modern', 1033, 17],
    ['CRUISE TERMINAL 5', -1615, -871, 90, 118, 36, 'modern', -1530, -876],
    ['CRUISE TERMINAL 6', -1879, -843, 0, 110, 34, 'modern', -1879, -760],
    ['CRUISE TERMINAL 8 · DISNEY', -1936, -446, -45, 128, 38, 'disney', -1851, -496],
    ['CRUISE TERMINAL 10 · MSC', -1799, -240, 0, 124, 36, 'modern', -1729, -320],
  ];

  for (const [name, tx, tz, rot, len, dep, style, sx, sz] of terminalSpecs) {
    group.add(buildCruiseTerminal(name, tx, tz, rot, len, dep, style, sx, sz, textures, nightMats));
    registerHero(tx, tz, Math.max(len, dep) * 0.62);
    labels.push({ text: name.split(' · ')[0], position: [tx, 26, tz], kind: 'landmark' });
  }

  // 2. Cruise Terminal Multi-Level Parking Garages (verified OSM centroids!)
  const garages: [number, number, number, number, number, number][] = [
    [-244, 273, 0, 115, 68, 5],   // CT-1 Parking Garage
    [1005, 231, 0, 125, 72, 6],   // CT-3 Parking Garage
    [-2040, -490, -45, 92, 54, 5], // CT-8 Disney Garage
    [-1940, -195, 0, 96, 56, 5],   // CT-10 Garage
  ];
  for (const [gx, gz, rot, w, d, lv] of garages) {
    group.add(buildParkingGarage(gx, gz, rot, w, d, lv, textures));
    registerHero(gx, gz, Math.max(w, d) * 0.6);
  }

  // 3. Exploration Tower (verified [-774, 273])
  group.add(buildExplorationTower(-774, 273, nightMats));
  registerHero(-774, 273, 36);
  labels.push({ text: 'Exploration Tower', position: [-774, 48, 273], kind: 'landmark' });

  // 4. The Cove Waterfront Dining & Marinas
  group.add(buildTheCoveAndMarinas(textures, nightMats));
  registerHero(-432, 49, 28);
  registerHero(-630, 38, 28);
  registerHero(-803, 39, 28);
  labels.push({ text: 'The Cove Waterfront', position: [-630, 18, 38], kind: 'landmark' });

  // 5. Jetty Park & 1,200-ft Fishing Pier
  group.add(buildJettyParkAndPier(textures));
  labels.push({ text: 'Jetty Park & Fishing Pier', position: [2160, 18, 106], kind: 'landmark' });

  // 6. Cargo Cranes, Containers, Fuel Tanks, Coast Guard & SR 528 Banana River Causeway Bridge
  group.add(buildCargoCoastGuardAndBridge(textures));
  labels.push({ text: 'U.S. Coast Guard Station', position: [-1131, 20, -782], kind: 'landmark' });
  labels.push({ text: 'SR 528 Banana River Bridge', position: [-3200, 26, 325], kind: 'landmark' });

  // Add warm architectural night point lights illuminating Port Canaveral landmarks & glowing onto the water!
  const nightLights: THREE.PointLight[] = [];
  const addNightLight = (lx: number, ly: number, lz: number, color: number, dist: number) => {
    const pl = new THREE.PointLight(color, 0, dist, 1.4);
    pl.position.set(lx, ly, lz);
    group.add(pl);
    nightLights.push(pl);
  };
  addNightLight(-188, 48, 35, 0xffd699, 340);   // Utopia of the Seas & CT-1 warm glow
  addNightLight(1033, 46, 35, 0xffcf88, 340);   // Carnival Mardi Gras & CT-3 glow
  addNightLight(-1851, 46, -496, 0xffd494, 340);// Disney Wish & CT-8 golden glow
  addNightLight(-774, 36, 273, 0x7dd3fc, 220);  // Exploration Tower coastal blue architectural glow
  addNightLight(-630, 18, 22, 0xffb86c, 220);   // The Cove Waterfront boardwalk glow

  scene.add(group);

  return {
    group,
    heroExclusionZones,
    update(nightFactor: number) {
      const em = THREE.MathUtils.lerp(0.18, 2.35, nightFactor);
      for (const m of nightMats) {
        m.emissiveIntensity = em;
      }
      const lightPower = THREE.MathUtils.smoothstep(nightFactor, 0.25, 0.9) * 180;
      for (const pl of nightLights) {
        pl.intensity = lightPower;
      }
    },
  };
}
