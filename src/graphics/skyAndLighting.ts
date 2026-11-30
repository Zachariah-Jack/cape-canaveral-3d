import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';

export interface AtmosphereController {
  sky: Sky;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  fillLight: THREE.DirectionalLight;
  sunDirection: THREE.Vector3;
  sunColor: THREE.Color;
  skyHorizonColor: THREE.Color;
  skyZenithColor: THREE.Color;
  nightFactor: number;
  updateTimeOfDay: (hour: number, hazeMultiplier: number) => void;
  updateSunTarget: (cameraPos: THREE.Vector3) => void;
  updateClouds: (dt: number) => void;
}

export function createAtmosphere(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  cloudPuffMap?: THREE.CanvasTexture
): AtmosphereController {
  const sky = new Sky();
  sky.scale.setScalar(45000);
  scene.add(sky);

  const skyUniforms = sky.material.uniforms;
  skyUniforms['turbidity'].value = 1.6;
  skyUniforms['rayleigh'].value = 0.72;
  skyUniforms['mieCoefficient'].value = 0.0022;
  skyUniforms['mieDirectionalG'].value = 0.85;

  // High-resolution 4096x4096 crisp soft directional sunlight!
  const sunLight = new THREE.DirectionalLight(0xfff5e4, 2.55);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(4096, 4096);
  sunLight.shadow.camera.near = 25;
  sunLight.shadow.camera.far = 3800;
  const d = 1050;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.06;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Sky / coastal sand bounce hemisphere light
  const hemiLight = new THREE.HemisphereLight(0x8ec8f8, 0x6b6452, 0.78);
  scene.add(hemiLight);

  // Subtle cool Atlantic ocean bounce fill from the East
  const fillLight = new THREE.DirectionalLight(0x6fbcf8, 0.34);
  fillLight.position.set(900, 340, 220);
  scene.add(fillLight);

  // High-altitude Florida Space Coast Cumulus Clouds (strictly high in the sky at 2,400–3,400m, never near the ground!)
  const cloudGroup = new THREE.Group();
  const cloudSprites: { sprite: THREE.Sprite; speed: number }[] = [];
  const cloudMat = new THREE.SpriteMaterial({
    map: cloudPuffMap ?? null,
    color: 0xffffff,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
    fog: false,
  });

  if (cloudPuffMap) {
    let seed = 31415;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 42; i++) {
      const cx = (rand() - 0.5) * 28000;
      const cz = (rand() - 0.5) * 28000;
      const cy = 2400 + rand() * 1100;
      const clusterCount = 2 + Math.floor(rand() * 2);
      for (let k = 0; k < clusterCount; k++) {
        const sp = new THREE.Sprite(cloudMat);
        sp.position.set(cx + (rand() - 0.5) * 650, cy + (rand() - 0.5) * 120, cz + (rand() - 0.5) * 520);
        const w = 1100 + rand() * 1200;
        const h = w * (0.34 + rand() * 0.14);
        sp.scale.set(w, h, 1);
        cloudGroup.add(sp);
        cloudSprites.push({ sprite: sp, speed: 6 + rand() * 7 });
      }
    }
    scene.add(cloudGroup);
  }

  // Starfield points visible at night!
  const starPos: number[] = [];
  let sSeed = 777;
  const sRand = () => { sSeed = (sSeed * 16807) % 2147483647; return (sSeed - 1) / 2147483646; };
  for (let i = 0; i < 900; i++) {
    const theta = sRand() * Math.PI * 2;
    const phi = Math.acos(0.12 + sRand() * 0.88);
    const r = 18000;
    starPos.push(r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xe2ecff, size: 36, transparent: true, opacity: 0, fog: false });
  const stars = new THREE.Points(starGeo, starMat);
  scene.add(stars);

  // Glowing Moon disc over the Atlantic Ocean at night (matches moon specular direction in water shader!)
  const moonMat = new THREE.MeshBasicMaterial({ color: 0xfff8e6, transparent: true, opacity: 0, fog: false });
  const moonMesh = new THREE.Mesh(new THREE.SphereGeometry(420, 20, 20), moonMat);
  moonMesh.position.set(0.42 * 16000, 0.34 * 16000, -0.58 * 16000);
  scene.add(moonMesh);

  // Distance atmospheric aerial-perspective fog
  const fog = new THREE.FogExp2(0xa5cce8, 0.000095);
  scene.fog = fog;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  let envRT: THREE.WebGLRenderTarget | null = null;
  let lastEnvHour = -999;

  const sunDirection = new THREE.Vector3(0.5, 0.6, 0.4).normalize();
  const sunColor = new THREE.Color(0xfff5e4);
  const skyHorizonColor = new THREE.Color(0xa5cce8);
  const skyZenithColor = new THREE.Color(0x1652a4);

  const controller: AtmosphereController = {
    sky,
    sunLight,
    hemiLight,
    fillLight,
    sunDirection,
    sunColor,
    skyHorizonColor,
    skyZenithColor,
    nightFactor: 0,

    updateTimeOfDay(hour: number, hazeMultiplier: number) {
      const dayT = (hour - 6.0) / 12.5;
      const elevationRad = Math.sin(Math.max(-0.18, Math.min(1.18, dayT)) * Math.PI) * 1.18;
      const clampedElev = Math.max(-0.22, elevationRad);
      const azimuthRad = THREE.MathUtils.lerp(Math.PI * 0.48, -Math.PI * 0.48, THREE.MathUtils.clamp(dayT, 0, 1));

      const cosE = Math.cos(clampedElev);
      sunDirection.set(
        Math.sin(azimuthRad) * cosE,
        Math.sin(clampedElev),
        Math.cos(azimuthRad) * cosE * 0.48
      ).normalize();

      skyUniforms['sunPosition'].value.copy(sunDirection);

      const sunHeight = sunDirection.y;
      const nightFactor = THREE.MathUtils.smoothstep(-sunHeight, -0.08, 0.14);
      const goldenFactor = 1.0 - THREE.MathUtils.smoothstep(Math.abs(sunHeight - 0.11), 0.0, 0.25);
      controller.nightFactor = nightFactor;

      skyUniforms['turbidity'].value = THREE.MathUtils.lerp(0.85, 5.8, goldenFactor) * (0.75 + hazeMultiplier * 0.25);
      skyUniforms['rayleigh'].value = THREE.MathUtils.lerp(1.45, 2.8, goldenFactor) * (1 - nightFactor * 0.9);
      skyUniforms['mieCoefficient'].value = THREE.MathUtils.lerp(0.0012, 0.0095, goldenFactor);

      const daySun = new THREE.Color(0xfff6e8);
      const goldSun = new THREE.Color(0xff8e38);
      const moonSun = new THREE.Color(0x6c8cc4);
      sunColor.copy(daySun).lerp(goldSun, goldenFactor * 0.92).lerp(moonSun, nightFactor);

      sunLight.color.copy(sunColor);
      sunLight.intensity = THREE.MathUtils.lerp(2.65, 0.28, nightFactor) * (0.68 + 0.32 * THREE.MathUtils.clamp(sunHeight * 3.0 + 0.3, 0.25, 1));

      const dayHoriz = new THREE.Color(0x7cb8e8);
      const goldHoriz = new THREE.Color(0xeb9254);
      const nightHoriz = new THREE.Color(0x050c1a);
      skyHorizonColor.copy(dayHoriz).lerp(goldHoriz, goldenFactor * 0.88).lerp(nightHoriz, nightFactor);

      const dayZenith = new THREE.Color(0x0d47a1);
      const goldZenith = new THREE.Color(0x213969);
      const nightZenith = new THREE.Color(0x020710);
      skyZenithColor.copy(dayZenith).lerp(goldZenith, goldenFactor * 0.72).lerp(nightZenith, nightFactor);

      hemiLight.color.copy(skyHorizonColor).lerp(new THREE.Color(0xdbeafe), 0.22 * (1 - nightFactor));
      hemiLight.groundColor.setHex(nightFactor > 0.5 ? 0x101826 : 0x6b6450);
      hemiLight.intensity = THREE.MathUtils.lerp(0.76, 0.22, nightFactor);

      fillLight.intensity = THREE.MathUtils.lerp(0.34, 0.1, nightFactor);

      // Tint clouds naturally across day, golden sunset, and midnight
      const cloudDay = new THREE.Color(0xffffff);
      const cloudGold = new THREE.Color(0xffcfa0);
      const cloudNight = new THREE.Color(0x152236);
      cloudMat.color.copy(cloudDay).lerp(cloudGold, goldenFactor * 0.85).lerp(cloudNight, nightFactor);
      cloudMat.opacity = THREE.MathUtils.lerp(0.54, 0.08, nightFactor);

      // Crisp starry Florida night sky + glowing Atlantic moon when sun sets
      scene.background = nightFactor > 0.65 ? new THREE.Color(0x040a16) : null;
      sky.visible = nightFactor <= 0.65;
      starMat.opacity = THREE.MathUtils.smoothstep(nightFactor, 0.45, 0.9) * 0.92;
      moonMat.opacity = THREE.MathUtils.smoothstep(nightFactor, 0.35, 0.85);

      fog.color.copy(skyHorizonColor);
      // Ultra-clean air across Port Canaveral & Cape Canaveral — gentle atmospheric fade only far toward the horizon!
      fog.density = 0.000032 * hazeMultiplier * (1 + goldenFactor * 0.18);

      renderer.toneMappingExposure = THREE.MathUtils.lerp(0.98, 0.92, nightFactor);

      if (Math.abs(hour - lastEnvHour) > 0.35) {
        lastEnvHour = hour;
        const envScene = new THREE.Scene();
        const envSky = new Sky();
        envSky.scale.setScalar(1000);
        const u = envSky.material.uniforms;
        u['turbidity'].value = skyUniforms['turbidity'].value;
        u['rayleigh'].value = skyUniforms['rayleigh'].value;
        u['mieCoefficient'].value = skyUniforms['mieCoefficient'].value;
        u['mieDirectionalG'].value = skyUniforms['mieDirectionalG'].value;
        u['sunPosition'].value.copy(sunDirection);
        envScene.add(envSky);

        const oceanSphere = new THREE.Mesh(
          new THREE.SphereGeometry(500, 16, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
          new THREE.MeshBasicMaterial({
            color: nightFactor > 0.5 ? 0x050e1c : 0x104166,
            side: THREE.BackSide,
          })
        );
        envScene.add(oceanSphere);

        const nextEnv = pmrem.fromScene(envScene, 0.03);
        scene.environment = nextEnv.texture;
        if (envRT) envRT.dispose();
        envRT = nextEnv;
      }
    },

    updateSunTarget(cameraPos: THREE.Vector3) {
      const snap = 16;
      const cx = Math.round(cameraPos.x / snap) * snap;
      const cz = Math.round(cameraPos.z / snap) * snap;
      sunLight.target.position.set(cx, 0, cz);
      const dir = sunDirection.clone();
      if (dir.y < 0.14) {
        dir.set(-0.35, 0.38, -0.55).normalize();
      }
      sunLight.position.set(cx + dir.x * 1600, dir.y * 1600, cz + dir.z * 1600);
    },

    updateClouds(dt: number) {
      for (const c of cloudSprites) {
        c.sprite.position.x += c.speed * dt;
        if (c.sprite.position.x > 14000) c.sprite.position.x = -14000;
      }
    },
  };

  controller.updateTimeOfDay(10.5, 0.8);
  return controller;
}
