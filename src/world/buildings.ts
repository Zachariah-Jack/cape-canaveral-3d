import * as THREE from 'three';
import earcut from 'earcut';
import type { OsmBuilding } from './types';
import type { TextureBundle } from '../graphics/textures';

export interface CityBuildingsSystem {
  group: THREE.Group;
  update: (nightFactor: number) => void;
}

interface MeshBuilder {
  pos: number[];
  norm: number[];
  uv: number[];
  col: number[];
}

function createBuilder(): MeshBuilder {
  return { pos: [], norm: [], uv: [], col: [] };
}

function pushTri(
  b: MeshBuilder,
  ax: number, ay: number, az: number, au: number, av: number,
  bx: number, by: number, bz: number, bu: number, bv: number,
  cx: number, cy: number, cz: number, cu: number, cv: number,
  r: number, g: number, bl: number
) {
  const ux = bx - ax, uy = by - ay, uz = bz - az;
  const vx = cx - ax, vy = cy - ay, vz = cz - az;
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz) || 1;
  nx /= l; ny /= l; nz /= l;

  b.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  b.norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
  b.uv.push(au, av, bu, bv, cu, cv);
  b.col.push(r, g, bl, r, g, bl, r, g, bl);
}

// Push a true 3D projecting horizontal ledge / cornice / balcony slab around a polygon perimeter!
function pushPerimeterLedge(
  b: MeshBuilder,
  ring: [number, number][],
  yBottom: number,
  yTop: number,
  outset: number,
  r: number,
  g: number,
  bl: number
) {
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i];
    const [x1, z1] = ring[(i + 1) % ring.length];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.35) continue;
    // Outward normal for CCW ring in XZ plane: (+dz, -dx) normalized
    const nx = dz / len;
    const nz = -dx / len;

    const ox0 = x0 + nx * outset, oz0 = z0 + nz * outset;
    const ox1 = x1 + nx * outset, oz1 = z1 + nz * outset;

    // Front fascia face
    pushTri(b, ox0, yBottom, oz0, 0, 0, ox1, yBottom, oz1, len * 0.2, 0, ox1, yTop, oz1, len * 0.2, 1, r, g, bl);
    pushTri(b, ox0, yBottom, oz0, 0, 0, ox1, yTop, oz1, len * 0.2, 1, ox0, yTop, oz0, 0, 1, r, g, bl);

    // Top horizontal balcony floor / cornice cap
    pushTri(b, x0, yTop, z0, 0, 0, x1, yTop, z1, len * 0.2, 0, ox1, yTop, oz1, len * 0.2, 1, r * 0.96, g * 0.96, bl * 0.96);
    pushTri(b, x0, yTop, z0, 0, 0, ox1, yTop, oz1, len * 0.2, 1, ox0, yTop, oz0, 0, 1, r * 0.96, g * 0.96, bl * 0.96);

    // Underside soffit (shaded darker for realistic overhanging shadow depth!)
    pushTri(b, ox0, yBottom, oz0, 0, 0, ox1, yBottom, oz1, len * 0.2, 0, x1, yBottom, z1, len * 0.2, 1, r * 0.62, g * 0.62, bl * 0.64);
    pushTri(b, ox0, yBottom, oz0, 0, 0, x1, yBottom, z1, len * 0.2, 1, x0, yBottom, z0, 0, 1, r * 0.62, g * 0.62, bl * 0.64);
  }
}

function finalizeBuilder(b: MeshBuilder, mat: THREE.Material, castShadow = true): THREE.Mesh | null {
  if (b.pos.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  return mesh;
}

function polygonSignedArea(pts: [number, number][]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, z0] = pts[i];
    const [x1, z1] = pts[(i + 1) % pts.length];
    a += x0 * z1 - x1 * z0;
  }
  return a * 0.5;
}

// Offset polygon ring outward by `dist` meters around its centroid for true overhanging roof eaves & parapet rims!
function expandRingFromCentroid(ring: [number, number][], cx: number, cz: number, outset: number): [number, number][] {
  return ring.map(([x, z]) => {
    const dx = x - cx;
    const dz = z - cz;
    const d = Math.hypot(dx, dz) || 1;
    return [x + (dx / d) * outset, z + (dz / d) * outset];
  });
}

export function buildCityBuildings(
  scene: THREE.Scene,
  buildings: OsmBuilding[],
  heroExclusionZones: { x: number; z: number; r: number }[],
  textures: TextureBundle
): CityBuildingsSystem {
  const group = new THREE.Group();
  group.name = 'CapeCanaveralCityscape';

  const GROUND_Y = 1.72;

  const residentialWall = createBuilder();
  const condoWall = createBuilder();
  const commercialWall = createBuilder();
  const archTrim = createBuilder();     // 3D projecting condo balconies, eaves, parapets, cornices!
  const tileRoof = createBuilder();
  const shingleRoof = createBuilder();
  const flatRoof = createBuilder();
  const poolGeoBuilder = createBuilder();

  // Authentic Space Coast Florida coastal stucco & masonry palette
  const flPastels = [
    new THREE.Color(0xf4ece0), // warm sand cream
    new THREE.Color(0xeadcc7), // coastal tan
    new THREE.Color(0xf2d9c6), // soft peach stucco
    new THREE.Color(0xdce8ee), // coastal mist blue
    new THREE.Color(0xe7e1d1), // limestone stucco
    new THREE.Color(0xf2efe7), // bright coastal white
    new THREE.Color(0xded7c9), // warm khaki
    new THREE.Color(0xdfe7dc), // Key West sage
  ];
  const condoColors = [
    new THREE.Color(0xf2ede4),
    new THREE.Color(0xe9e1d2),
    new THREE.Color(0xe2e9ef),
    new THREE.Color(0xefe0cf),
  ];

  const hvacSpots: { x: number; y: number; z: number; big: boolean }[] = [];

  let seed = 2026;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (const b of buildings) {
    const [cx, cz] = b.c;

    let skip = false;
    for (const ex of heroExclusionZones) {
      if (Math.hypot(cx - ex.x, cz - ex.z) < ex.r) {
        skip = true;
        break;
      }
    }
    if (skip) continue;

    let ring = b.pts;
    if (ring.length < 3) continue;
    if (ring.length > 3 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]) {
      ring = ring.slice(0, -1);
    }
    if (ring.length < 3) continue;

    const area = Math.abs(polygonSignedArea(ring));
    if (area < 18) continue;

    // Ensure CCW winding in XZ
    if (polygonSignedArea(ring) < 0) {
      ring = [...ring].reverse();
    }

    const bTag = b.b.toLowerCase();
    const nm = b.name.toLowerCase();
    const beachFrontX = 1150 - (cz - 600) * 0.22;
    const isOceanfrontStrip = cz > 500 && cx > beachFrontX - 310;
    const isHotel = nm.includes('inn') || nm.includes('suites') || nm.includes('radisson') || nm.includes('hotel') || bTag === 'hotel';
    const isCondo =
      isHotel ||
      bTag === 'apartments' ||
      b.levels >= 3 ||
      (isOceanfrontStrip && area > 380) ||
      (area > 820 && cz > 550);
    const isCommercial =
      !isCondo &&
      (bTag === 'commercial' ||
        bTag === 'retail' ||
        bTag === 'industrial' ||
        bTag === 'warehouse' ||
        bTag === 'office' ||
        cz < 520 ||
        area > 560);
    const isHouse = !isCondo && !isCommercial;

    let floors = b.levels;
    let height = b.height;
    if (height <= 0) {
      if (floors > 0) {
        height = floors * 3.3;
      } else if (isHotel) {
        floors = 4 + Math.floor(rand() * 3);
        height = floors * 3.4;
      } else if (isCondo) {
        floors = isOceanfrontStrip ? 4 + Math.floor(rand() * 7) : 3 + Math.floor(rand() * 4);
        height = floors * 3.35;
      } else if (isCommercial) {
        floors = 1;
        height = 5.0 + rand() * 3.2;
      } else {
        floors = rand() < 0.24 ? 2 : 1;
        height = floors === 2 ? 6.4 : 3.7;
      }
    } else if (floors <= 0) {
      floors = Math.max(1, Math.round(height / 3.35));
    }
    height = Math.min(height, 42);

    const wallTarget = isCondo ? condoWall : isCommercial ? commercialWall : residentialWall;
    const colorTint = isCondo
      ? condoColors[Math.floor(rand() * condoColors.length)]
      : isHouse
      ? flPastels[Math.floor(rand() * flPastels.length)]
      : new THREE.Color(0xe6e2da).offsetHSL(0, 0, (rand() - 0.5) * 0.08);

    const topY = GROUND_Y + height;

    // 1. Extrude Detailed Architectural Perimeter Walls (UV aligned cleanly per floor!)
    for (let i = 0; i < ring.length; i++) {
      const [x0, z0] = ring[i];
      const [x1, z1] = ring[(i + 1) % ring.length];
      const segLen = Math.hypot(x1 - x0, z1 - z0);
      if (segLen < 0.3) continue;

      let uSpan: number;
      let vBot = 0;
      let vTop: number;

      if (isCondo) {
        uSpan = Math.max(0.4, Math.round(segLen / 5.2) * 0.2); // crisp integral balcony bays!
        vTop = floors / 8.0; // atlas has exactly 8 floors vertically
      } else if (isHouse) {
        uSpan = Math.max(0.25, segLen / 13.5);
        // 1-story homes map the bottom story (windows + door + garage: v in [0..0.52]); 2-story homes map full [0..1]
        vBot = 0.0;
        vTop = floors >= 2 ? 1.0 : 0.52;
      } else {
        uSpan = Math.max(0.5, segLen / 14.0);
        vTop = 1.0;
      }

      pushTri(
        wallTarget,
        x0, GROUND_Y, z0, 0, vBot,
        x1, GROUND_Y, z1, uSpan, vBot,
        x1, topY, z1, uSpan, vTop,
        colorTint.r, colorTint.g, colorTint.b
      );
      pushTri(
        wallTarget,
        x0, GROUND_Y, z0, 0, vBot,
        x1, topY, z1, uSpan, vTop,
        x0, topY, z0, 0, vTop,
        colorTint.r, colorTint.g, colorTint.b
      );
    }

    // 2. TRUE 3D ARCHITECTURAL DEPTH: Projecting Condo Balconies, Cornices, Parapets & Storefront Canopies!
    if (isCondo) {
      const floorH = height / Math.max(1, floors);
      const slabC = colorTint.clone().multiplyScalar(1.02);
      // Real physical 3D projecting concrete balcony slabs on every floor!
      for (let f = 1; f < floors; f++) {
        const fy = GROUND_Y + f * floorH;
        pushPerimeterLedge(archTrim, ring, fy - 0.36, fy + 0.08, 1.15, slabC.r, slabC.g, slabC.b);
      }
      // Prominent rooftop overhanging cornice + 1.15m parapet coping wall!
      pushPerimeterLedge(archTrim, ring, topY - 0.25, topY + 0.95, 0.85, slabC.r * 0.96, slabC.g * 0.96, slabC.b * 0.96);
    } else if (isCommercial) {
      // Ground-floor projecting storefront awning/canopy ledge + raised parapet cornice!
      pushPerimeterLedge(archTrim, ring, GROUND_Y + Math.min(3.5, height * 0.62), GROUND_Y + Math.min(3.95, height * 0.68), 1.35, 0.22, 0.34, 0.44);
      pushPerimeterLedge(archTrim, ring, topY - 0.15, topY + 0.85, 0.45, 0.88, 0.86, 0.82);
    }

    // 3. REALISTIC ROOFING GEOMETRY
    if (isHouse && ring.length <= 16 && area < 440) {
      // TRUE OVERHANGING FLORIDA HIP ROOF (eaves extend 0.85m outside walls with white fascia!)
      const eaveRing = expandRingFromCentroid(ring, cx, cz, 0.85);
      // White fascia/soffit trim band under eaves
      pushPerimeterLedge(archTrim, ring, topY - 0.28, topY + 0.06, 0.85, 0.94, 0.93, 0.9);

      const isTile = rand() < 0.48;
      const roofTarget = isTile ? tileRoof : shingleRoof;
      const peakY = topY + Math.min(3.8, Math.sqrt(area) * 0.175);
      const roofCol = isTile
        ? new THREE.Color(0xc97b59).offsetHSL((rand() - 0.5) * 0.03, 0, (rand() - 0.5) * 0.08)
        : new THREE.Color(0x6c727a).offsetHSL(0, 0, (rand() - 0.5) * 0.16);

      for (let i = 0; i < eaveRing.length; i++) {
        const [x0, z0] = eaveRing[i];
        const [x1, z1] = eaveRing[(i + 1) % eaveRing.length];
        const segLen = Math.hypot(x1 - x0, z1 - z0);
        pushTri(
          roofTarget,
          x0, topY + 0.04, z0, 0, 0,
          x1, topY + 0.04, z1, segLen * 0.28, 0,
          cx, peakY, cz, segLen * 0.14, 1.3,
          roofCol.r, roofCol.g, roofCol.b
        );
      }

      // Sparkling blue Florida backyard swimming pool on ~24% of residential lots
      if (rand() < 0.24 && area > 95) {
        const px = cx + (rand() > 0.5 ? 11 : -11);
        const pz = cz + (rand() > 0.5 ? 9 : -9);
        const pw = 3.0, pd = 5.8;
        pushTri(poolGeoBuilder, px - pw, GROUND_Y + 0.14, pz - pd, 0, 0, px + pw, GROUND_Y + 0.14, pz - pd, 1, 0, px + pw, GROUND_Y + 0.14, pz + pd, 1, 1, 1, 1, 1);
        pushTri(poolGeoBuilder, px - pw, GROUND_Y + 0.14, pz - pd, 0, 0, px + pw, GROUND_Y + 0.14, pz + pd, 1, 1, px - pw, GROUND_Y + 0.14, pz + pd, 0, 1, 1, 1, 1);
      }
    } else {
      // Recessed membrane/gravel roof sitting inside the raised parapet rim!
      const flatCoords: number[] = [];
      for (const [x, z] of ring) flatCoords.push(x, z);
      const idx = earcut(flatCoords, undefined, 2);
      const rc = new THREE.Color(isCondo ? 0xc2beb6 : 0xb2afa8);
      for (let i = 0; i < idx.length; i += 3) {
        const a = idx[i], bb = idx[i + 1], c = idx[i + 2];
        const ax = flatCoords[a * 2], az = flatCoords[a * 2 + 1];
        const bx = flatCoords[bb * 2], bz = flatCoords[bb * 2 + 1];
        const ccx = flatCoords[c * 2], ccz = flatCoords[c * 2 + 1];
        pushTri(
          flatRoof,
          ax, topY + 0.05, az, ax * 0.04, az * 0.04,
          ccx, topY + 0.05, ccz, ccx * 0.04, ccz * 0.04,
          bx, topY + 0.05, bz, bx * 0.04, bz * 0.04,
          rc.r, rc.g, rc.b
        );
      }

      if ((isCondo || isCommercial) && area > 200 && hvacSpots.length < 620) {
        hvacSpots.push({ x: cx, y: topY, z: cz, big: isCondo && area > 500 });
      }
    }
  }

  // Studio-Grade Architectural PBR Materials
  const condoMat = new THREE.MeshStandardMaterial({
    map: textures.facadeCondoMap,
    bumpMap: textures.facadeCondoBump,
    bumpScale: 0.24,
    roughnessMap: textures.facadeCondoRough,
    roughness: 0.95, // multiplied by roughnessMap -> shiny glass (0.1), matte concrete (0.85)!
    metalness: 0.18,
    emissive: 0xffd28c,
    emissiveMap: textures.facadeCondoEmissive,
    emissiveIntensity: 0.08,
    vertexColors: true,
    side: THREE.DoubleSide,
  });

  const houseMat = new THREE.MeshStandardMaterial({
    map: textures.houseFacadeMap,
    bumpMap: textures.houseFacadeBump,
    bumpScale: 0.22,
    emissive: 0xffd592,
    emissiveMap: textures.houseFacadeEmissive,
    emissiveIntensity: 0.06,
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });

  const commMat = new THREE.MeshStandardMaterial({
    map: textures.facadeCommercialMap,
    bumpMap: textures.facadeCommercialBump,
    bumpScale: 0.22,
    emissive: 0xffe0a0,
    emissiveMap: textures.facadeCommercialEmissive,
    emissiveIntensity: 0.1,
    vertexColors: true,
    roughness: 0.56,
    metalness: 0.16,
    side: THREE.DoubleSide,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    map: textures.concreteMap,
    bumpMap: textures.concreteBump,
    bumpScale: 0.12,
    vertexColors: true,
    roughness: 0.82,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  const tileMat = new THREE.MeshStandardMaterial({
    map: textures.roofTileMap,
    bumpMap: textures.roofTileBump,
    bumpScale: 0.34,
    vertexColors: true,
    roughness: 0.72,
    side: THREE.DoubleSide,
  });

  const shingMat = new THREE.MeshStandardMaterial({
    map: textures.shingleMap,
    bumpMap: textures.shingleBump,
    bumpScale: 0.28,
    vertexColors: true,
    roughness: 0.84,
    side: THREE.DoubleSide,
  });

  const flatMat = new THREE.MeshStandardMaterial({
    map: textures.flatRoofMap,
    bumpMap: textures.concreteBump,
    bumpScale: 0.15,
    vertexColors: true,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });

  const poolMat = new THREE.MeshStandardMaterial({
    map: textures.poolWaterMap,
    color: 0x32d6f0,
    roughness: 0.1,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });

  for (const m of [
    finalizeBuilder(condoWall, condoMat, true),
    finalizeBuilder(residentialWall, houseMat, true),
    finalizeBuilder(commercialWall, commMat, true),
    finalizeBuilder(archTrim, trimMat, true),
    finalizeBuilder(tileRoof, tileMat, true),
    finalizeBuilder(shingleRoof, shingMat, true),
    finalizeBuilder(flatRoof, flatMat, false),
    finalizeBuilder(poolGeoBuilder, poolMat, false),
  ]) {
    if (m) group.add(m);
  }

  // Instanced Rooftop Elevator Penthouses & Mechanical HVAC Units
  if (hvacSpots.length > 0) {
    const hvacInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(4.8, 2.6, 4.0),
      new THREE.MeshStandardMaterial({ map: textures.concreteMap, color: 0xb4b8be, roughness: 0.72, metalness: 0.2 }),
      hvacSpots.length
    );
    hvacInst.castShadow = true;
    const dummy = new THREE.Object3D();
    hvacSpots.forEach((h, i) => {
      const sc = h.big ? 1.65 : 0.95;
      dummy.position.set(h.x, h.y + 1.3 * sc, h.z);
      dummy.rotation.set(0, (i % 4) * 0.7, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      hvacInst.setMatrixAt(i, dummy.matrix);
    });
    group.add(hvacInst);
  }

  scene.add(group);

  return {
    group,
    update(nightFactor: number) {
      condoMat.emissiveIntensity = THREE.MathUtils.lerp(0.06, 2.2, nightFactor);
      houseMat.emissiveIntensity = THREE.MathUtils.lerp(0.04, 1.85, nightFactor);
      commMat.emissiveIntensity = THREE.MathUtils.lerp(0.08, 2.1, nightFactor);
    },
  };
}
