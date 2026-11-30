import * as THREE from 'three';

export interface TextureBundle {
  asphaltMap: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  concreteMap: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  sandMap: THREE.CanvasTexture;
  sandBump: THREE.CanvasTexture;
  grassMap: THREE.CanvasTexture;
  stuccoMap: THREE.CanvasTexture;
  stuccoBump: THREE.CanvasTexture;
  houseFacadeMap: THREE.CanvasTexture;
  houseFacadeBump: THREE.CanvasTexture;
  houseFacadeEmissive: THREE.CanvasTexture;
  roofTileMap: THREE.CanvasTexture;
  roofTileBump: THREE.CanvasTexture;
  shingleMap: THREE.CanvasTexture;
  shingleBump: THREE.CanvasTexture;
  flatRoofMap: THREE.CanvasTexture;
  facadeCondoMap: THREE.CanvasTexture;
  facadeCondoBump: THREE.CanvasTexture;
  facadeCondoRough: THREE.CanvasTexture;
  facadeCondoEmissive: THREE.CanvasTexture;
  facadeCommercialMap: THREE.CanvasTexture;
  facadeCommercialBump: THREE.CanvasTexture;
  facadeCommercialEmissive: THREE.CanvasTexture;
  teakDeckMap: THREE.CanvasTexture;
  poolWaterMap: THREE.CanvasTexture;
  hullSteelBump: THREE.CanvasTexture;
  pierWoodMap: THREE.CanvasTexture;
  cloudPuffMap: THREE.CanvasTexture;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1, isColor = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 16;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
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

export function createTextureBundle(): TextureBundle {
  const rand = mulberry32(42026);

  // 1. Photorealistic Florida Sun-Bleached Asphalt with aggregate, tire wear & crisp lane paint
  const [asphC, asphCtx] = makeCanvas(512, 512);
  const [asphBC, asphBCtx] = makeCanvas(512, 512);
  asphCtx.fillStyle = '#3c4148';
  asphCtx.fillRect(0, 0, 512, 512);
  asphBCtx.fillStyle = '#808080';
  asphBCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 32000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const v = 46 + Math.floor(rand() * 34);
    asphCtx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    asphCtx.fillRect(x, y, 2, 2);
    const bv = 85 + Math.floor(rand() * 88);
    asphBCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    asphBCtx.fillRect(x, y, 2, 2);
  }
  // Tire polish tracks
  const wearGrad = asphCtx.createLinearGradient(0, 0, 512, 0);
  wearGrad.addColorStop(0, 'rgba(0,0,0,0)');
  wearGrad.addColorStop(0.24, 'rgba(18,20,24,0.28)');
  wearGrad.addColorStop(0.5, 'rgba(0,0,0,0)');
  wearGrad.addColorStop(0.76, 'rgba(18,20,24,0.28)');
  wearGrad.addColorStop(1, 'rgba(0,0,0,0)');
  asphCtx.fillStyle = wearGrad;
  asphCtx.fillRect(0, 0, 512, 512);
  // Subtle cracks & weathered edge stripes
  asphCtx.fillStyle = 'rgba(232,235,240,0.82)';
  asphCtx.fillRect(18, 0, 6, 512);
  asphCtx.fillRect(488, 0, 6, 512);
  asphCtx.fillStyle = 'rgba(235,182,42,0.86)';
  asphCtx.fillRect(249, 0, 5, 512);
  asphCtx.fillRect(258, 0, 5, 512);

  // 2. Weathered Marine Concrete & Expansion Joints
  const [concC, concCtx] = makeCanvas(512, 512);
  const [concBC, concBCtx] = makeCanvas(512, 512);
  concCtx.fillStyle = '#c5c1b8';
  concCtx.fillRect(0, 0, 512, 512);
  concBCtx.fillStyle = '#808080';
  concBCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 24000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const v = 165 + Math.floor(rand() * 44);
    concCtx.fillStyle = `rgb(${v},${v - 3},${v - 8})`;
    concCtx.fillRect(x, y, 2, 2);
    const bv = 95 + Math.floor(rand() * 65);
    concBCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    concBCtx.fillRect(x, y, 2, 2);
  }
  // Subtle weathering blotches
  for (let i = 0; i < 40; i++) {
    const gx = rand() * 512;
    const gy = rand() * 512;
    const gr = 20 + rand() * 55;
    const g = concCtx.createRadialGradient(gx, gy, 2, gx, gy, gr);
    g.addColorStop(0, 'rgba(90,86,78,0.12)');
    g.addColorStop(1, 'rgba(90,86,78,0)');
    concCtx.fillStyle = g;
    concCtx.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
  }
  concCtx.strokeStyle = 'rgba(72,70,64,0.42)';
  concCtx.lineWidth = 2;
  concBCtx.strokeStyle = '#383838';
  concBCtx.lineWidth = 3;
  for (let g = 0; g <= 512; g += 128) {
    concCtx.beginPath(); concCtx.moveTo(g, 0); concCtx.lineTo(g, 512); concCtx.stroke();
    concCtx.beginPath(); concCtx.moveTo(0, g); concCtx.lineTo(512, g); concCtx.stroke();
    concBCtx.beginPath(); concBCtx.moveTo(g, 0); concBCtx.lineTo(g, 512); concBCtx.stroke();
    concBCtx.beginPath(); concBCtx.moveTo(0, g); concBCtx.lineTo(512, g); concBCtx.stroke();
  }

  // 3. Florida Quartz & Coquina Beach Sand
  const [sandC, sandCtx] = makeCanvas(512, 512);
  const [sandBC, sandBCtx] = makeCanvas(512, 512);
  sandCtx.fillStyle = '#decba9';
  sandCtx.fillRect(0, 0, 512, 512);
  sandBCtx.fillStyle = '#808080';
  sandBCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y++) {
    const wave = Math.sin((y / 512) * Math.PI * 18) * 10;
    const shade = Math.round(128 + wave * 2.4);
    sandBCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    sandBCtx.fillRect(0, y, 512, 1);
  }
  for (let i = 0; i < 32000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 205 + Math.floor(rand() * 34);
    const g = 186 + Math.floor(rand() * 32);
    const b = 152 + Math.floor(rand() * 32);
    sandCtx.fillStyle = `rgb(${r},${g},${b})`;
    sandCtx.fillRect(x, y, 2, 2);
  }

  // 4. Coastal Grass fallback
  const [grassC, grassCtx] = makeCanvas(512, 512);
  grassCtx.fillStyle = '#536e42';
  grassCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 24000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const p = rand();
    grassCtx.fillStyle = p < 0.4 ? '#425b34' : p < 0.8 ? '#5e7a49' : '#7d8a59';
    grassCtx.fillRect(x, y, 3, 2);
  }

  // 5. Fine Textured Florida Stucco Plaster
  const [stuccoC, stuccoCtx] = makeCanvas(512, 512);
  const [stuccoBC, stuccoBCtx] = makeCanvas(512, 512);
  stuccoCtx.fillStyle = '#ede7dc';
  stuccoCtx.fillRect(0, 0, 512, 512);
  stuccoBCtx.fillStyle = '#808080';
  stuccoBCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 28000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const d = 224 + Math.floor(rand() * 22);
    stuccoCtx.fillStyle = `rgb(${d},${d - 3},${d - 8})`;
    stuccoCtx.fillRect(x, y, 2, 2);
    const b = 100 + Math.floor(rand() * 56);
    stuccoBCtx.fillStyle = `rgb(${b},${b},${b})`;
    stuccoBCtx.fillRect(x, y, 2, 2);
  }

  // 6. HIGH-DETAIL FLORIDA SINGLE-FAMILY STUCCO HOME FACADE ATLAS (1024x512!)
  // Includes stucco plaster, base ground AO shadow, dark recessed windows with white trim & coastal shutters, front door & garage bay!
  const [hfC, hfCtx] = makeCanvas(1024, 512);
  const [hfBC, hfBCtx] = makeCanvas(1024, 512);
  const [hfEC, hfECtx] = makeCanvas(1024, 512);

  hfCtx.fillStyle = '#efe9de';
  hfCtx.fillRect(0, 0, 1024, 512);
  hfBCtx.fillStyle = '#909090';
  hfBCtx.fillRect(0, 0, 1024, 512);
  hfECtx.fillStyle = '#000000';
  hfECtx.fillRect(0, 0, 1024, 512);

  // Stucco micro-grain
  for (let i = 0; i < 36000; i++) {
    const x = rand() * 1024;
    const y = rand() * 512;
    const d = 226 + Math.floor(rand() * 20);
    hfCtx.fillStyle = `rgb(${d},${d - 4},${d - 10})`;
    hfCtx.fillRect(x, y, 2, 2);
  }

  // Top under-eave shadow band + bottom foundation ground-contact AO gradient!
  const topShadow = hfCtx.createLinearGradient(0, 0, 0, 48);
  topShadow.addColorStop(0, 'rgba(32,28,22,0.42)');
  topShadow.addColorStop(1, 'rgba(32,28,22,0)');
  hfCtx.fillStyle = topShadow;
  hfCtx.fillRect(0, 0, 1024, 48);

  const botAO = hfCtx.createLinearGradient(0, 430, 0, 512);
  botAO.addColorStop(0, 'rgba(40,36,28,0)');
  botAO.addColorStop(0.75, 'rgba(40,36,28,0.22)');
  botAO.addColorStop(1, 'rgba(28,25,20,0.52)');
  hfCtx.fillStyle = botAO;
  hfCtx.fillRect(0, 430, 1024, 82);

  // Concrete foundation stem wall band at very bottom
  hfCtx.fillStyle = 'rgba(130,126,118,0.45)';
  hfCtx.fillRect(0, 484, 1024, 28);

  // Draw 4 architectural bays across width (2 floors in texture height for 1- or 2-story homes)
  const drawHouseWindow = (wx: number, wy: number, ww: number, wh: number, hasShutters: boolean) => {
    // Deep recessed outer shadow
    hfCtx.fillStyle = '#2b323b';
    hfCtx.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
    // White stucco/vinyl window casing + sill
    hfCtx.fillStyle = '#f8f7f3';
    hfCtx.fillRect(wx - 7, wy - 7, ww + 14, wh + 14);
    hfCtx.fillStyle = '#dcd7cc';
    hfCtx.fillRect(wx - 11, wy + wh + 4, ww + 22, 8);
    hfBCtx.fillStyle = '#d4d4d4';
    hfBCtx.fillRect(wx - 7, wy - 7, ww + 14, wh + 14);

    // Coastal louvered Bahama shutters
    if (hasShutters) {
      const shW = 24;
      hfCtx.fillStyle = '#4c6573';
      hfCtx.fillRect(wx - 7 - shW - 2, wy - 4, shW, wh + 8);
      hfCtx.fillRect(wx + ww + 9, wy - 4, shW, wh + 8);
      hfCtx.fillStyle = 'rgba(15,23,32,0.38)';
      for (let ly = wy; ly < wy + wh + 2; ly += 8) {
        hfCtx.fillRect(wx - 7 - shW, ly, shW - 4, 3);
        hfCtx.fillRect(wx + ww + 11, ly, shW - 4, 3);
      }
    }

    // Dark reflective window glass gradient (reflects sky at top, darker interior inside)
    const g = hfCtx.createLinearGradient(wx, wy, wx, wy + wh);
    g.addColorStop(0, '#1e3a52');
    g.addColorStop(0.45, '#335975');
    g.addColorStop(0.55, '#192f42');
    g.addColorStop(1, '#10202e');
    hfCtx.fillStyle = g;
    hfCtx.fillRect(wx, wy, ww, wh);
    hfBCtx.fillStyle = '#2a2a2a';
    hfBCtx.fillRect(wx, wy, ww, wh);

    // Subtle interior blinds on upper half
    hfCtx.fillStyle = 'rgba(230,225,212,0.18)';
    hfCtx.fillRect(wx + 2, wy + 2, ww - 4, wh * 0.32);

    // Crisp white window muntins (cross-bars)
    hfCtx.fillStyle = '#eef0f2';
    hfCtx.fillRect(wx + ww * 0.5 - 2, wy, 4, wh);
    hfCtx.fillRect(wx, wy + wh * 0.5 - 2, ww, 4);

    // Night interior warm light (~45% lit)
    if (rand() < 0.48) {
      hfECtx.fillStyle = rand() < 0.78 ? '#ffd38e' : '#e0f2fe';
      hfECtx.fillRect(wx + 3, wy + 3, ww - 6, wh - 6);
    }
  };

  // Upper story windows (y = 78..208)
  for (let col = 0; col < 4; col++) {
    drawHouseWindow(col * 256 + 76, 72, 104, 128, col !== 2);
  }
  // Horizontal mid-story stucco belt course
  hfCtx.fillStyle = '#fbf9f4';
  hfCtx.fillRect(0, 240, 1024, 14);
  hfCtx.fillStyle = 'rgba(30,28,24,0.22)';
  hfCtx.fillRect(0, 254, 1024, 10);

  // Lower story: bay 0 = window, bay 1 = front entry door with sidelights, bay 2 = window, bay 3 = Florida two-car garage door!
  drawHouseWindow(76, 304, 104, 134, true);
  // Front Door (bay 1)
  hfCtx.fillStyle = '#f8f7f3';
  hfCtx.fillRect(324, 300, 120, 198);
  hfCtx.fillStyle = '#5c3c28';
  hfCtx.fillRect(344, 312, 80, 184);
  hfCtx.fillStyle = '#2d4e68';
  hfCtx.fillRect(356, 326, 56, 62); // transom glass
  drawHouseWindow(588, 304, 104, 134, true);

  // Two-Car Panelled Garage Door (bay 3)
  hfCtx.fillStyle = '#e8e4dc';
  hfCtx.fillRect(788, 316, 206, 182);
  hfCtx.strokeStyle = 'rgba(70,68,64,0.45)';
  hfCtx.lineWidth = 3;
  hfCtx.strokeRect(788, 316, 206, 182);
  for (let gy = 352; gy < 496; gy += 36) {
    hfCtx.beginPath(); hfCtx.moveTo(788, gy); hfCtx.lineTo(994, gy); hfCtx.stroke();
  }
  // Garage top row glass panes
  for (let gx = 804; gx < 980; gx += 46) {
    hfCtx.fillStyle = '#243c50';
    hfCtx.fillRect(gx, 324, 34, 20);
  }

  // 7. HIGH-DETAIL TERRACOTTA BARREL TILE ROOF + BUMP MAP
  const [tileC, tileCtx] = makeCanvas(512, 512);
  const [tileBC, tileBCtx] = makeCanvas(512, 512);
  tileCtx.fillStyle = '#9e4c30';
  tileCtx.fillRect(0, 0, 512, 512);
  tileBCtx.fillStyle = '#404040';
  tileBCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 36) {
    for (let x = 0; x < 512; x += 28) {
      const shadeShift = Math.floor((rand() - 0.5) * 26);
      const grad = tileCtx.createLinearGradient(x, y, x + 28, y);
      grad.addColorStop(0, `rgb(${112 + shadeShift},${52 + shadeShift * 0.5},${34})`);
      grad.addColorStop(0.45, `rgb(${198 + shadeShift},${106 + shadeShift * 0.5},${68})`);
      grad.addColorStop(0.7, `rgb(${175 + shadeShift},${88 + shadeShift * 0.5},${56})`);
      grad.addColorStop(1, `rgb(${95 + shadeShift},${42 + shadeShift * 0.4},${28})`);
      tileCtx.fillStyle = grad;
      tileCtx.fillRect(x, y, 27, 34);

      const bGrad = tileBCtx.createLinearGradient(x, y, x + 28, y);
      bGrad.addColorStop(0, '#303030');
      bGrad.addColorStop(0.5, '#e8e8e8');
      bGrad.addColorStop(1, '#282828');
      tileBCtx.fillStyle = bGrad;
      tileBCtx.fillRect(x, y, 27, 33);
    }
    tileCtx.fillStyle = 'rgba(32,12,6,0.58)';
    tileCtx.fillRect(0, y + 32, 512, 4);
  }

  // 8. ARCHITECTURAL ASPHALT SHINGLE ROOF + BUMP MAP
  const [shingC, shingCtx] = makeCanvas(512, 512);
  const [shingBC, shingBCtx] = makeCanvas(512, 512);
  shingCtx.fillStyle = '#4d5259';
  shingCtx.fillRect(0, 0, 512, 512);
  shingBCtx.fillStyle = '#707070';
  shingBCtx.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 24; row++) {
    const y = row * 22;
    const offset = (row % 2) * 24;
    for (let x = -24; x < 512; x += 48) {
      const v = 64 + Math.floor(rand() * 34);
      shingCtx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
      shingCtx.fillRect(x + offset, y, 46, 19);
      const bv = 110 + Math.floor(rand() * 55);
      shingBCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      shingBCtx.fillRect(x + offset, y, 46, 18);
    }
    shingCtx.fillStyle = 'rgba(14,16,20,0.62)';
    shingCtx.fillRect(0, y + 19, 512, 3);
    shingBCtx.fillStyle = '#242424';
    shingBCtx.fillRect(0, y + 19, 512, 3);
  }

  // 9. REALISTIC COMMERCIAL / CONDO MEMBRANE & GRAVEL ROOFTOP
  const [flatC, flatCtx] = makeCanvas(512, 512);
  flatCtx.fillStyle = '#a8a59e';
  flatCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 20000; i++) {
    const v = 148 + Math.floor(rand() * 36);
    flatCtx.fillStyle = `rgb(${v},${v - 2},${v - 6})`;
    flatCtx.fillRect(rand() * 512, rand() * 512, 2, 2);
  }
  // Roof membrane seams & drainage darkening
  flatCtx.strokeStyle = 'rgba(65,64,60,0.35)';
  flatCtx.lineWidth = 2;
  for (let y = 64; y < 512; y += 64) {
    flatCtx.beginPath(); flatCtx.moveTo(0, y); flatCtx.lineTo(512, y); flatCtx.stroke();
  }
  const drainG = flatCtx.createRadialGradient(256, 256, 6, 256, 256, 120);
  drainG.addColorStop(0, 'rgba(45,44,40,0.32)');
  drainG.addColorStop(1, 'rgba(45,44,40,0)');
  flatCtx.fillStyle = drainG;
  flatCtx.fillRect(0, 0, 512, 512);

  // 10. PHOTOREALISTIC OCEANFRONT CONDO / RESORT TOWER FACADE ATLAS (1024x1024!)
  const [condoC, condoCtx] = makeCanvas(1024, 1024);
  const [condoBC, condoBCtx] = makeCanvas(1024, 1024);
  const [condoRC, condoRCtx] = makeCanvas(1024, 1024);
  const [condoEC, condoECtx] = makeCanvas(1024, 1024);

  condoCtx.fillStyle = '#eae4d8';
  condoCtx.fillRect(0, 0, 1024, 1024);
  condoBCtx.fillStyle = '#b0b0b0';
  condoBCtx.fillRect(0, 0, 1024, 1024);
  condoRCtx.fillStyle = '#d8d8d8'; // rough concrete default
  condoRCtx.fillRect(0, 0, 1024, 1024);
  condoECtx.fillStyle = '#000000';
  condoECtx.fillRect(0, 0, 1024, 1024);

  const cFloors = 8;
  const cCols = 5;
  const cFH = 1024 / cFloors; // 128px per floor
  const cCW = 1024 / cCols;   // 204.8px per unit bay

  for (let f = 0; f < cFloors; f++) {
    const fy = f * cFH;
    // Deep cast shadow right beneath overhanging balcony ceiling!
    const sh = condoCtx.createLinearGradient(0, fy, 0, fy + 26);
    sh.addColorStop(0, 'rgba(20,28,38,0.58)');
    sh.addColorStop(1, 'rgba(20,28,38,0.0)');
    condoCtx.fillStyle = sh;
    condoCtx.fillRect(0, fy, 1024, 26);

    // Concrete balcony deck edge slab at floor base
    condoCtx.fillStyle = '#e2dcd0';
    condoCtx.fillRect(0, fy + cFH - 18, 1024, 18);
    condoCtx.fillStyle = '#f7f4ec';
    condoCtx.fillRect(0, fy + cFH - 20, 1024, 4);
    condoBCtx.fillStyle = '#f0f0f0';
    condoBCtx.fillRect(0, fy + cFH - 20, 1024, 20);

    for (let c = 0; c < cCols; c++) {
      const bx = c * cCW;
      // Structural stucco pilaster divider between units
      condoCtx.fillStyle = '#e7e0d2';
      condoCtx.fillRect(bx, fy, 20, cFH);
      condoBCtx.fillStyle = '#e0e0e0';
      condoBCtx.fillRect(bx, fy, 20, cFH);

      const gx = bx + 20;
      const gw = cCW - 26;
      const gy = fy + 10;
      const gh = cFH - 30;

      // Recessed dark ocean-reflecting hurricane glass sliding doors!
      const gl = condoCtx.createLinearGradient(gx, gy, gx, gy + gh);
      gl.addColorStop(0, '#162d42');
      gl.addColorStop(0.38, '#2f5778');
      gl.addColorStop(0.65, '#1d3b54');
      gl.addColorStop(1, '#122436');
      condoCtx.fillStyle = gl;
      condoCtx.fillRect(gx, gy, gw, gh);
      // Shiny low-roughness glass on roughness map!
      condoRCtx.fillStyle = '#181818';
      condoRCtx.fillRect(gx, gy, gw, gh);
      condoBCtx.fillStyle = '#252525';
      condoBCtx.fillRect(gx, gy, gw, gh);

      // Subtle coastal curtains/drapes behind half the windows for photographic realism!
      if (rand() < 0.55) {
        condoCtx.fillStyle = 'rgba(240,235,222,0.22)';
        condoCtx.fillRect(gx + 4, gy + 4, gw * 0.28, gh - 8);
      }

      // Crisp metallic sliding-door mullions (3 panels)
      condoCtx.strokeStyle = '#9aa8b8';
      condoCtx.lineWidth = 3;
      condoCtx.strokeRect(gx, gy, gw, gh);
      condoCtx.beginPath();
      condoCtx.moveTo(gx + gw / 3, gy); condoCtx.lineTo(gx + gw / 3, gy + gh);
      condoCtx.moveTo(gx + (gw * 2) / 3, gy); condoCtx.lineTo(gx + (gw * 2) / 3, gy + gh);
      condoCtx.stroke();

      // Tinted glass & aluminum balcony balustrade along lower 42% of opening
      condoCtx.fillStyle = 'rgba(180,215,235,0.28)';
      condoCtx.fillRect(gx - 3, fy + cFH - 52, gw + 6, 32);
      condoCtx.fillStyle = '#eef2f6';
      condoCtx.fillRect(gx - 4, fy + cFH - 54, gw + 8, 4); // top handrail
      // Vertical pickets
      condoCtx.fillStyle = 'rgba(220,230,240,0.45)';
      for (let px = gx + 8; px < gx + gw; px += 18) {
        condoCtx.fillRect(px, fy + cFH - 50, 2, 30);
      }

      // Warm night interior condo lighting (~46% occupied)
      if (rand() < 0.46) {
        condoECtx.fillStyle = rand() < 0.72 ? '#ffd28a' : '#dbeafe';
        condoECtx.fillRect(gx + 4, gy + 6, gw - 8, gh - 12);
      }
    }
  }

  // 11. COMMERCIAL PLAZA / HOTEL / WATERFRONT STOREFRONT ATLAS (1024x512)
  const [commC, commCtx] = makeCanvas(1024, 512);
  const [commBC, commBCtx] = makeCanvas(1024, 512);
  const [commEC, commECtx] = makeCanvas(1024, 512);
  commCtx.fillStyle = '#dedbd4';
  commCtx.fillRect(0, 0, 1024, 512);
  commBCtx.fillStyle = '#a0a0a0';
  commBCtx.fillRect(0, 0, 1024, 512);
  commECtx.fillStyle = '#000000';
  commECtx.fillRect(0, 0, 1024, 512);

  // Masonry & stucco texture grain
  for (let i = 0; i < 24000; i++) {
    const v = 205 + Math.floor(rand() * 24);
    commCtx.fillStyle = `rgb(${v},${v - 2},${v - 6})`;
    commCtx.fillRect(rand() * 1024, rand() * 512, 2, 2);
  }
  // Upper parapet & cornice band
  commCtx.fillStyle = '#f2eee6';
  commCtx.fillRect(0, 0, 1024, 44);
  commCtx.fillStyle = '#b9b4aa';
  commCtx.fillRect(0, 44, 1024, 16);
  // Signage frieze zone
  commCtx.fillStyle = '#2d4760';
  commCtx.fillRect(0, 86, 1024, 68);
  // Ground-floor continuous retail glass storefronts separated by concrete pilasters
  for (let bx = 0; bx < 1024; bx += 128) {
    commCtx.fillStyle = '#ebe7df';
    commCtx.fillRect(bx, 154, 22, 358);
    commBCtx.fillStyle = '#e5e5e5';
    commBCtx.fillRect(bx, 154, 22, 358);

    // Striped coastal awning over storefront
    const awColor = (bx / 128) % 2 === 0 ? '#0f5c78' : '#1b4965';
    commCtx.fillStyle = awColor;
    commCtx.fillRect(bx + 22, 162, 106, 44);
    commCtx.fillStyle = 'rgba(0,0,0,0.32)';
    commCtx.fillRect(bx + 22, 206, 106, 22);

    // Dark glass storefront window
    const sg = commCtx.createLinearGradient(bx + 22, 212, bx + 22, 476);
    sg.addColorStop(0, '#183247');
    sg.addColorStop(0.5, '#315d7c');
    sg.addColorStop(1, '#142636');
    commCtx.fillStyle = sg;
    commCtx.fillRect(bx + 24, 216, 102, 260);
    commBCtx.fillStyle = '#262626';
    commBCtx.fillRect(bx + 24, 216, 102, 260);

    // Storefront vertical frame mullions
    commCtx.strokeStyle = '#9ca8b4';
    commCtx.lineWidth = 3;
    commCtx.strokeRect(bx + 24, 216, 102, 260);
    commCtx.beginPath();
    commCtx.moveTo(bx + 75, 216); commCtx.lineTo(bx + 75, 476);
    commCtx.stroke();

    // Warm lit shop interior at night
    if (rand() < 0.7) {
      commECtx.fillStyle = '#ffe0a6';
      commECtx.fillRect(bx + 28, 224, 94, 244);
    }
  }
  // Bottom sidewalk kickplate + contact AO
  commCtx.fillStyle = '#6c7075';
  commCtx.fillRect(0, 476, 1024, 36);

  // 12. Ship Teak Sun Deck
  const [teakC, teakCtx] = makeCanvas(256, 256);
  teakCtx.fillStyle = '#b98c5c';
  teakCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 10) {
    const shade = Math.floor(rand() * 20 - 10);
    teakCtx.fillStyle = `rgb(${182 + shade},${138 + shade},${90 + shade})`;
    teakCtx.fillRect(0, y, 256, 8);
    teakCtx.fillStyle = '#473322';
    teakCtx.fillRect(0, y + 8, 256, 2);
  }

  // 13. Swimming Pool Caustics
  const [poolC, poolCtx] = makeCanvas(256, 256);
  poolCtx.fillStyle = '#18b8d4';
  poolCtx.fillRect(0, 0, 256, 256);
  poolCtx.strokeStyle = 'rgba(195,250,255,0.42)';
  poolCtx.lineWidth = 2;
  for (let i = 0; i < 45; i++) {
    poolCtx.beginPath();
    poolCtx.arc(rand() * 256, rand() * 256, 8 + rand() * 20, 0, Math.PI * 2);
    poolCtx.stroke();
  }

  // 14. Painted Marine Hull Steel Micro-bump
  const [hullC, hullCtx] = makeCanvas(256, 256);
  hullCtx.fillStyle = '#808080';
  hullCtx.fillRect(0, 0, 256, 256);
  hullCtx.strokeStyle = '#989898';
  hullCtx.lineWidth = 1;
  for (let y = 0; y < 256; y += 28) {
    hullCtx.beginPath(); hullCtx.moveTo(0, y); hullCtx.lineTo(256, y); hullCtx.stroke();
  }
  for (let x = 0; x < 256; x += 64) {
    hullCtx.beginPath(); hullCtx.moveTo(x, 0); hullCtx.lineTo(x, 256); hullCtx.stroke();
  }

  // 15. Pier Weathered Wood Planks
  const [pierC, pierCtx] = makeCanvas(256, 256);
  pierCtx.fillStyle = '#9c8a72';
  pierCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 14) {
    const v = Math.floor(rand() * 22 - 11);
    pierCtx.fillStyle = `rgb(${156 + v},${138 + v},${114 + v})`;
    pierCtx.fillRect(0, y, 256, 12);
    pierCtx.fillStyle = '#4e4438';
    pierCtx.fillRect(0, y + 12, 256, 2);
  }

  // 16. Soft Volumetric Cumulus Cloud Puff Texture (for drifting Space Coast clouds!)
  const [cloudC, cloudCtx] = makeCanvas(256, 256);
  cloudCtx.clearRect(0, 0, 256, 256);
  const puffs = [
    [128, 134, 84, 0.42],
    [82, 144, 62, 0.36],
    [176, 144, 64, 0.36],
    [110, 102, 58, 0.38],
    [152, 106, 56, 0.38],
    [128, 126, 98, 0.25],
  ];
  for (const [px, py, pr, alpha] of puffs) {
    const cg = cloudCtx.createRadialGradient(px, py - pr * 0.15, pr * 0.1, px, py, pr);
    cg.addColorStop(0, `rgba(255,255,255,${alpha})`);
    cg.addColorStop(0.55, `rgba(240,246,252,${alpha * 0.55})`);
    cg.addColorStop(1, 'rgba(220,234,248,0)');
    cloudCtx.fillStyle = cg;
    cloudCtx.beginPath();
    cloudCtx.arc(px, py, pr, 0, Math.PI * 2);
    cloudCtx.fill();
  }
  const cloudPuffMap = new THREE.CanvasTexture(cloudC);
  cloudPuffMap.colorSpace = THREE.SRGBColorSpace;
  cloudPuffMap.needsUpdate = true;

  return {
    asphaltMap: finalizeTex(asphC, 1, 1, true),
    asphaltBump: finalizeTex(asphBC, 1, 1, false),
    concreteMap: finalizeTex(concC, 4, 4, true),
    concreteBump: finalizeTex(concBC, 4, 4, false),
    sandMap: finalizeTex(sandC, 20, 20, true),
    sandBump: finalizeTex(sandBC, 20, 20, false),
    grassMap: finalizeTex(grassC, 24, 24, true),
    stuccoMap: finalizeTex(stuccoC, 2, 2, true),
    stuccoBump: finalizeTex(stuccoBC, 2, 2, false),
    houseFacadeMap: finalizeTex(hfC, 1, 1, true),
    houseFacadeBump: finalizeTex(hfBC, 1, 1, false),
    houseFacadeEmissive: finalizeTex(hfEC, 1, 1, true),
    roofTileMap: finalizeTex(tileC, 3, 3, true),
    roofTileBump: finalizeTex(tileBC, 3, 3, false),
    shingleMap: finalizeTex(shingC, 3, 3, true),
    shingleBump: finalizeTex(shingBC, 3, 3, false),
    flatRoofMap: finalizeTex(flatC, 1, 1, true),
    facadeCondoMap: finalizeTex(condoC, 1, 1, true),
    facadeCondoBump: finalizeTex(condoBC, 1, 1, false),
    facadeCondoRough: finalizeTex(condoRC, 1, 1, false),
    facadeCondoEmissive: finalizeTex(condoEC, 1, 1, true),
    facadeCommercialMap: finalizeTex(commC, 1, 1, true),
    facadeCommercialBump: finalizeTex(commBC, 1, 1, false),
    facadeCommercialEmissive: finalizeTex(commEC, 1, 1, true),
    teakDeckMap: finalizeTex(teakC, 4, 4, true),
    poolWaterMap: finalizeTex(poolC, 2, 2, true),
    hullSteelBump: finalizeTex(hullC, 12, 3, false),
    pierWoodMap: finalizeTex(pierC, 2, 16, true),
    cloudPuffMap,
  };
}
