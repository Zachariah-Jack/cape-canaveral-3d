import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createTextureBundle } from './graphics/textures';
import { createAtmosphere } from './graphics/skyAndLighting';
import { createWaterSystem } from './graphics/water';
import { buildTerrainAndHorizon, type SatBounds } from './world/terrain';
import { buildCruiseFleet } from './world/cruiseShips';
import { buildPortLandmarks } from './world/portLandmarks';
import { buildRoadsAndTraffic } from './world/roadsAndTraffic';
import { buildCityBuildings } from './world/buildings';
import { buildFloridaVegetation } from './world/vegetation';
import { CameraRig, type CameraMode } from './controls/cameraRig';
import { Minimap } from './ui/minimap';
import { compassCardinal, formatCoords, headingDegFromForward } from './geo/coords';
import type { CameraPreset, GeographyData, LandData, OsmBuilding, OsmRoad, WorldLabel } from './world/types';

const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'port-overview',
    group: 'Port Canaveral Highlights',
    name: 'Port Canaveral Panorama',
    subtitle: 'Aerial overview · CT-1, Cove, CT-3 & Jetty Park',
    position: [-560, 185, 580],
    lookAt: [120, 20, -40],
    mode: 'fly',
  },
  {
    id: 'utopia',
    group: 'Hero Cruise Ships',
    name: 'Utopia of the Seas (CT-1)',
    subtitle: 'Royal Caribbean Oasis-Class · 362m · 18 Decks',
    position: [130, 52, -135],
    lookAt: [-190, 26, 22],
    mode: 'fly',
  },
  {
    id: 'disney-wish',
    group: 'Hero Cruise Ships',
    name: 'Disney Wish (CT-8)',
    subtitle: 'Disney Cruise Line · 341m · 45° Art Deco Berth',
    position: [-1560, 58, -680],
    lookAt: [-1850, 26, -495],
    mode: 'fly',
  },
  {
    id: 'mardi-gras',
    group: 'Hero Cruise Ships',
    name: 'Carnival Mardi Gras (CT-3)',
    subtitle: 'Whale-Tail Funnel & BOLT Sea Coaster · 344m',
    position: [1310, 56, -130],
    lookAt: [1030, 28, 18],
    mode: 'fly',
  },
  {
    id: 'msc-seashore',
    group: 'Hero Cruise Ships',
    name: 'MSC Seashore & West Basin',
    subtitle: 'CT-10, CT-8 & CT-5 Mega-Ship Basin View',
    position: [-1340, 95, -240],
    lookAt: [-1760, 25, -450],
    mode: 'fly',
  },
  {
    id: 'departing-prima',
    group: 'Hero Cruise Ships',
    name: 'Norwegian Prima Sailaway',
    subtitle: 'Live departure past Jetty Park with wake & tug',
    position: [2240, 46, 175],
    lookAt: [1950, 22, -55],
    mode: 'fly',
  },
  {
    id: 'cove-tower',
    group: 'Waterfront & Landmarks',
    name: 'Exploration Tower & The Cove',
    subtitle: 'Grills, Fishlips, Rusty’s & Sunrise Marina',
    position: [-940, 62, 165],
    lookAt: [-640, 18, 95],
    mode: 'fly',
  },
  {
    id: 'jetty-park-walk',
    group: 'Street & Beach Level',
    name: 'Jetty Park Beach & Pier',
    subtitle: 'Pedestrian street-level Atlantic beachfront',
    position: [2045, 3.65, 168],
    lookAt: [2260, 12, 96],
    mode: 'walk',
  },
  {
    id: 'dockside-walk',
    group: 'Street & Beach Level',
    name: 'CT-1 Dockside (Human Scale)',
    subtitle: 'Stand beneath 65m-tall Utopia of the Seas!',
    position: [-24, 3.65, 72],
    lookAt: [-185, 34, 18],
    mode: 'walk',
  },
  {
    id: 'city-astronaut',
    group: 'Street & Beach Level',
    name: 'Cape Canaveral Cityscape',
    subtitle: 'Astronaut Blvd, A1A, 3D condos & stucco homes',
    position: [320, 62, 1180],
    lookAt: [1080, 18, 1340],
    mode: 'fly',
  },
  {
    id: 'cocoa-beach',
    group: 'Surrounding Space Coast',
    name: 'Oceanfront Condos & Beach',
    subtitle: '3D terraced condos, dunes & Northern Cocoa Beach',
    position: [1940, 92, 1380],
    lookAt: [1180, 22, 1520],
    mode: 'fly',
  },
  {
    id: 'space-coast-vab',
    group: 'Surrounding Space Coast',
    name: 'Space Coast & KSC Horizon',
    subtitle: 'High altitude · Port, Banana River & NASA VAB',
    position: [850, 520, 1650],
    lookAt: [-1200, 30, -2400],
    mode: 'fly',
  },
];

function setProgress(pct: number, text: string) {
  const bar = document.getElementById('loading-bar');
  const status = document.getElementById('loading-status');
  if (bar) bar.style.width = `${pct}%`;
  if (status) status.textContent = text;
}

function formatHour(hour: number): string {
  const h24 = Math.floor(hour) % 24;
  const mins = Math.floor((hour - Math.floor(hour)) * 60);
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${mins.toString().padStart(2, '0')} ${ampm}`;
}

function loadTextureAsync(loader: THREE.TextureLoader, url: string): Promise<THREE.Texture | undefined> {
  return new Promise((resolve) => {
    loader.load(
      url,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 16;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
        resolve(tex);
      },
      undefined,
      () => resolve(undefined)
    );
  });
}

async function boot() {
  const canvas = document.getElementById('scene-canvas') as HTMLCanvasElement;

  setProgress(10, 'Initializing photorealistic WebGL2 PBR & HDR pipeline…');
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    logarithmicDepthBuffer: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.localClippingEnabled = true;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.5, 48000);

  // HDR Post-Processing Composer (RenderPass -> UnrealBloomPass -> ACES OutputPass)
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.22,  // strength (ramps dynamically at sunset/night!)
    0.55,  // radius
    0.92   // threshold
  );
  const outputPass = new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  setProgress(22, 'Streaming verified OpenStreetMap data & Esri World Imagery satellite orthophotos…');
  const texLoader = new THREE.TextureLoader();
  const [landData, geoData, roadsData, buildingsData, satBounds, satCoreTex, satWideTex] = await Promise.all([
    fetch('./data/land.json').then((r) => r.json()) as Promise<LandData>,
    fetch('./data/geography.json').then((r) => r.json()) as Promise<GeographyData>,
    fetch('./data/roads.json').then((r) => r.json()) as Promise<OsmRoad[]>,
    fetch('./data/buildings.json').then((r) => r.json()) as Promise<OsmBuilding[]>,
    fetch('./data/sat_bounds.json').then((r) => r.json()).catch(() => undefined) as Promise<SatBounds | undefined>,
    loadTextureAsync(texLoader, './textures/sat_core.jpg'),
    loadTextureAsync(texLoader, './textures/sat_wide.jpg'),
  ]);

  setProgress(42, 'Synthesizing 1024px architectural PBR atlases, clouds & RT planar reflection water…');
  const textures = createTextureBundle();
  const atmosphere = createAtmosphere(scene, renderer, textures.cloudPuffMap);
  const water = createWaterSystem(scene);
  const labels: WorldLabel[] = [];

  setProgress(56, 'Projecting satellite orthophotos onto coastline, beaches, dunes & Space Coast horizon…');
  buildTerrainAndHorizon(scene, landData, textures, labels, satCoreTex, satWideTex, satBounds);

  setProgress(70, 'Launching 6 multi-deck Port Canaveral cruise ships & escort tugs…');
  const cruiseFleet = buildCruiseFleet(scene, textures, labels);

  setProgress(80, 'Constructing Cruise Terminals CT-1–10, Exploration Tower, The Cove & Jetty Park Pier…');
  const portLandmarks = buildPortLandmarks(scene, textures, labels);

  setProgress(89, `Building ${buildingsData.length.toLocaleString()} 3D Space Coast buildings with balconies, eaves & ${roadsData.length.toLocaleString()} roads…`);
  const roadsAndTraffic = buildRoadsAndTraffic(scene, roadsData, geoData, textures);
  const cityBuildings = buildCityBuildings(scene, buildingsData, portLandmarks.heroExclusionZones, textures);

  setProgress(96, 'Planting wind-animated Florida palms, live oaks & coastal dune sea oats…');
  const vegetation = buildFloridaVegetation(scene, landData, roadsData, buildingsData);

  // Camera Rig & Initial Hero Panorama
  const speedSlider = document.getElementById('slider-speed') as HTMLInputElement;
  const speedVal = document.getElementById('val-speed')!;
  const modeBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-mode]'));

  const rig = new CameraRig(
    camera,
    canvas,
    (spd) => {
      speedSlider.value = String(Math.round(spd));
      speedVal.textContent = `${Math.round(spd)} m/s`;
    },
    (mode: CameraMode) => {
      modeBtns.forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
    }
  );
  rig.snapTo(CAMERA_PRESETS[0].position, CAMERA_PRESETS[0].lookAt, CAMERA_PRESETS[0].mode);

  const minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
  const minimap = new Minimap(minimapCanvas, landData);

  // Populate Locations Drawer
  const locList = document.getElementById('locations-list')!;
  let lastGroup = '';
  CAMERA_PRESETS.forEach((preset, idx) => {
    if (preset.group !== lastGroup) {
      lastGroup = preset.group;
      const gDiv = document.createElement('div');
      gDiv.className = 'loc-group';
      gDiv.textContent = preset.group;
      locList.appendChild(gDiv);
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `loc-btn${idx === 0 ? ' active' : ''}`;
    btn.innerHTML = `<span class="loc-name">${preset.name}</span><span class="loc-sub">${preset.subtitle}</span>`;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      document.querySelectorAll('.loc-btn').forEach((el) => el.classList.remove('active'));
      btn.classList.add('active');
      if (preset.id === 'departing-prima') {
        const sp = cruiseFleet.movingShipPos;
        rig.flyToPreset({
          ...preset,
          position: [sp.x + 250, 48, sp.z + 210],
          lookAt: [sp.x, 22, sp.z],
        });
      } else {
        rig.flyToPreset(preset);
      }
    });
    locList.appendChild(btn);
  });

  const labelsLayer = document.getElementById('labels-layer')!;
  for (const lb of labels) {
    const el = document.createElement('div');
    el.className = `world-label ${lb.kind}`;
    el.textContent = lb.text;
    labelsLayer.appendChild(el);
    lb.el = el;
  }

  // Interactive Graphics & Environment State
  let currentTime = 10.5;
  let waveScale = 1.0;
  let hazeScale = 0.4;
  let usePlanarRefl = true;
  let useBloom = true;
  let autoCycle = false;
  let showLabels = true;
  let animateTraffic = true;
  let showMinimap = true;

  const timeSlider = document.getElementById('slider-time') as HTMLInputElement;
  const timeVal = document.getElementById('val-time')!;
  const timeChips = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-time]'));

  const applyTime = (hr: number) => {
    currentTime = hr;
    timeSlider.value = String(hr);
    timeVal.textContent = formatHour(hr);
    atmosphere.updateTimeOfDay(currentTime, hazeScale);
    // ZERO bloom in bright midday (crystal-sharp ships, terminals & sky!) -> cinematic glow at Golden Hour & Night!
    const nf = atmosphere.nightFactor;
    const isGolden = currentTime < 7.2 || (currentTime > 16.9 && currentTime < 19.2);
    bloomPass.strength = THREE.MathUtils.lerp(isGolden ? 0.16 : 0.0, 0.52, nf);
    bloomPass.threshold = THREE.MathUtils.lerp(isGolden ? 0.90 : 1.2, 0.62, nf);
    bloomPass.radius = THREE.MathUtils.lerp(0.32, 0.70, nf);
  };
  applyTime(10.5);

  timeSlider.addEventListener('input', () => {
    autoCycle = false;
    const chk = document.getElementById('chk-cycle') as HTMLInputElement | null;
    if (chk) chk.checked = false;
    timeChips.forEach((c) => c.classList.remove('active'));
    applyTime(parseFloat(timeSlider.value));
  });
  timeChips.forEach((chip) => {
    chip.addEventListener('click', (e) => {
      e.stopPropagation();
      autoCycle = false;
      const chk = document.getElementById('chk-cycle') as HTMLInputElement | null;
      if (chk) chk.checked = false;
      timeChips.forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      applyTime(parseFloat(chip.dataset.time || '10.8'));
    });
  });

  speedSlider.addEventListener('input', () => {
    rig.baseSpeed = parseFloat(speedSlider.value);
    speedVal.textContent = `${Math.round(rig.baseSpeed)} m/s`;
  });

  const waveSlider = document.getElementById('slider-wave') as HTMLInputElement;
  const waveVal = document.getElementById('val-wave')!;
  waveSlider.addEventListener('input', () => {
    waveScale = parseFloat(waveSlider.value);
    waveVal.textContent = `${waveScale.toFixed(1)}×`;
  });

  const hazeSlider = document.getElementById('slider-haze') as HTMLInputElement;
  const hazeVal = document.getElementById('val-haze')!;
  hazeSlider.addEventListener('input', () => {
    hazeScale = parseFloat(hazeSlider.value);
    hazeVal.textContent = `${hazeScale.toFixed(1)}×`;
    atmosphere.updateTimeOfDay(currentTime, hazeScale);
  });

  modeBtns.forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      rig.setMode(btn.dataset.mode as CameraMode);
    });
  });

  document.getElementById('chk-rtrefl')?.addEventListener('change', (e) => {
    usePlanarRefl = (e.target as HTMLInputElement).checked;
  });
  document.getElementById('chk-bloom')?.addEventListener('change', (e) => {
    useBloom = (e.target as HTMLInputElement).checked;
  });
  document.getElementById('chk-cycle')?.addEventListener('change', (e) => {
    autoCycle = (e.target as HTMLInputElement).checked;
  });
  document.getElementById('chk-labels')?.addEventListener('change', (e) => {
    showLabels = (e.target as HTMLInputElement).checked;
    labelsLayer.style.display = showLabels ? 'block' : 'none';
  });
  document.getElementById('chk-traffic')?.addEventListener('change', (e) => {
    animateTraffic = (e.target as HTMLInputElement).checked;
  });
  document.getElementById('chk-shadows')?.addEventListener('change', (e) => {
    const on = (e.target as HTMLInputElement).checked;
    renderer.shadowMap.enabled = on;
    atmosphere.sunLight.castShadow = on;
  });
  document.getElementById('chk-minimap')?.addEventListener('change', (e) => {
    showMinimap = (e.target as HTMLInputElement).checked;
    document.getElementById('minimap-wrap')?.classList.toggle('hidden', !showMinimap);
  });

  document.getElementById('btn-collapse-loc')?.addEventListener('click', (e) => {
    e.stopPropagation();
    locList.classList.toggle('collapsed');
    (e.target as HTMLButtonElement).textContent = locList.classList.contains('collapsed') ? '+' : '−';
  });
  document.getElementById('btn-collapse-ctrl')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const body = document.getElementById('controls-body')!;
    body.classList.toggle('collapsed');
    (e.target as HTMLButtonElement).textContent = body.classList.contains('collapsed') ? '+' : '−';
  });
  document.getElementById('btn-toggle-ui')?.addEventListener('click', (e) => {
    e.stopPropagation();
    document.body.classList.toggle('hud-hidden');
  });

  window.addEventListener('keydown', (e) => {
    if (document.activeElement?.tagName === 'INPUT') return;
    if (e.code === 'KeyH') {
      document.body.classList.toggle('hud-hidden');
    } else if (e.code.startsWith('Digit')) {
      const n = parseInt(e.code.replace('Digit', ''), 10);
      if (n >= 1 && n <= CAMERA_PRESETS.length) {
        const btns = document.querySelectorAll<HTMLButtonElement>('.loc-btn');
        btns[n - 1]?.click();
      }
    }
  });

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setSize(w, h);
    bloomPass.resolution.set(w, h);
  });

  const prov = document.getElementById('data-provenance');
  if (prov) {
    prov.innerHTML = `<strong>Verified Real Data:</strong> Esri World Imagery satellite orthophotos + ${buildingsData.length.toLocaleString()} OSM footprints (3D balconies &amp; hip roofs) + ${roadsData.length.toLocaleString()} roads + RT planar water reflections.`;
  }

  setProgress(100, 'Welcome to Cape Canaveral, Florida!');
  setTimeout(() => {
    document.getElementById('loading-screen')?.classList.add('hidden');
  }, 350);

  const hudCoords = document.getElementById('hud-coords')!;
  const hudHeading = document.getElementById('hud-heading')!;
  const hudSpeed = document.getElementById('hud-speed')!;
  const hudFps = document.getElementById('hud-fps')!;

  const clock = new THREE.Clock();
  const fwdVec = new THREE.Vector3();
  const projVec = new THREE.Vector3();
  let frameCount = 0;
  let fpsTimer = 0;

  (window as unknown as Record<string, unknown>).__cape3d = {
    rig,
    presets: CAMERA_PRESETS,
    setTime: applyTime,
    jumpTo: (id: string) => {
      const p = CAMERA_PRESETS.find((x) => x.id === id);
      if (p) {
        if (p.id === 'departing-prima') {
          const sp = cruiseFleet.movingShipPos;
          rig.snapTo([sp.x + 240, 44, sp.z + 195], [sp.x, 22, sp.z], 'fly');
        } else {
          rig.snapTo(p.position, p.lookAt, p.mode);
        }
      }
    },
  };

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.08);
    const elapsed = clock.elapsedTime;

    if (autoCycle) {
      let nextHr = currentTime + dt * 0.45;
      if (nextHr > 22.4) nextHr = 5.6;
      applyTime(nextHr);
    }

    rig.update(dt);
    atmosphere.updateSunTarget(camera.position);
    atmosphere.updateClouds(dt);

    const nf = atmosphere.nightFactor;
    cruiseFleet.update(dt, elapsed, nf, animateTraffic);
    portLandmarks.update(nf);
    roadsAndTraffic.update(dt, elapsed, nf, animateTraffic);
    cityBuildings.update(nf);
    vegetation.update(elapsed);
    water.update(elapsed, waveScale, atmosphere, cruiseFleet.movingShipPos, cruiseFleet.movingShipHeading);

    const movingLabel = labels.find((l) => l.text.includes('Norwegian Prima'));
    if (movingLabel) {
      movingLabel.position[0] = cruiseFleet.movingShipPos.x;
      movingLabel.position[2] = cruiseFleet.movingShipPos.z;
    }

    // 1. Real-time planar water reflection pass (reflects ships, clouds, terminals & glowing night windows!)
    water.renderReflection(renderer, scene, camera, usePlanarRefl);

    // 2. Main photorealistic PBR render pass (bypass bloom composer during crisp zero-bloom midday for max sharpness & FPS!)
    if (useBloom && bloomPass.strength > 0.01) {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }

    // Update 3D projected labels with smart screen-space decluttering
    if (showLabels && !document.body.classList.contains('hud-hidden')) {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const candidates: { lb: WorldLabel; sx: number; sy: number; dist: number; prio: number }[] = [];

      for (const lb of labels) {
        if (!lb.el) continue;
        projVec.set(lb.position[0], lb.position[1], lb.position[2]);
        const dist = projVec.distanceTo(camera.position);
        const isHorizonIcon = lb.text.includes('Kennedy Space Center') || lb.text.includes('Lighthouse');
        const maxDist = isHorizonIcon ? 18000 : lb.kind === 'ship' ? 4200 : 2800;
        projVec.project(camera);
        const sx = (projVec.x * 0.5 + 0.5) * w;
        const sy = (-projVec.y * 0.5 + 0.5) * h;

        if (projVec.z <= -1 || projVec.z >= 1 || dist > maxDist || dist < 45 || sx < 260 || sx > w - 270 || sy < 72 || sy > h - 65) {
          lb.el.style.display = 'none';
        } else {
          candidates.push({ lb, sx, sy, dist, prio: lb.kind === 'ship' ? 0 : 1 });
        }
      }

      candidates.sort((a, b) => a.prio - b.prio || a.dist - b.dist);
      const placed: { x: number; y: number }[] = [];

      for (const c of candidates) {
        let overlaps = false;
        for (const p of placed) {
          if (Math.abs(c.sx - p.x) < 138 && Math.abs(c.sy - p.y) < 30) {
            overlaps = true;
            break;
          }
        }
        if (overlaps) {
          c.lb.el!.style.display = 'none';
        } else {
          placed.push({ x: c.sx, y: c.sy });
          c.lb.el!.style.display = 'block';
          c.lb.el!.style.left = `${c.sx.toFixed(0)}px`;
          c.lb.el!.style.top = `${c.sy.toFixed(0)}px`;
          c.lb.el!.style.opacity = c.dist > 6000 ? '0.68' : '0.92';
        }
      }
    }

    hudCoords.textContent = formatCoords(camera.position.x, camera.position.y, camera.position.z);
    fwdVec.set(0, 0, -1).applyQuaternion(camera.quaternion);
    const hdg = headingDegFromForward(fwdVec.x, fwdVec.z);
    hudHeading.textContent = `HDG ${Math.round(hdg).toString().padStart(3, '0')}° ${compassCardinal(hdg)}`;
    hudSpeed.textContent = `${rig.currentSpeed.toFixed(1)} m/s`;

    if (showMinimap) {
      minimap.update(camera, cruiseFleet.movingShipPos);
    }

    frameCount++;
    fpsTimer += dt;
    if (fpsTimer >= 0.45) {
      hudFps.textContent = `${Math.round(frameCount / fpsTimer)} FPS`;
      frameCount = 0;
      fpsTimer = 0;
    }
  }

  animate();
}

boot().catch((err) => {
  console.error('Failed to initialize Cape Canaveral 3D:', err);
  setProgress(100, `Startup error: ${String(err)}`);
});
