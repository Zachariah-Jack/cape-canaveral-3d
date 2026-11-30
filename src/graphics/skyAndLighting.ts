import * as THREE from 'three';

export interface AtmosphereController {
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

// Physically-calibrated custom GLSL Atmospheric Sky Dome (rich tropical Florida azure midday, dramatic golden sunset, starry night — ZERO whiteout blowout!)
const SKY_VERTEX = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uZenithColor;
  uniform vec3 uMidSkyColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uGoldenFactor;
  uniform float uNightFactor;

  varying vec3 vWorldDir;

  void main() {
    vec3 dir = normalize(vWorldDir);
    float elev = clamp(dir.y, 0.0, 1.0);

    // Rich multi-stop Rayleigh-style vertical sky gradient
    vec3 col = mix(uHorizonColor, uMidSkyColor, smoothstep(0.0, 0.24, elev));
    col = mix(col, uZenithColor, smoothstep(0.18, 0.82, elev));

    // Warm horizon Mie scatter glow around the sun azimuth
    vec3 sunD = normalize(uSunDir);
    float sunDot = max(dot(dir, sunD), 0.0);
    float horizonGlow = pow(1.0 - elev, 4.0) * pow(max(dot(normalize(vec3(dir.x, 0.0, dir.z)), normalize(vec3(sunD.x, 0.0, sunD.z))), 0.0), 3.0);
    col += uSunColor * horizonGlow * mix(0.18, 0.65, uGoldenFactor) * (1.0 - uNightFactor);

    // Crisp sun aureole + solar disc (only when above horizon)
    float sunAbove = smoothstep(-0.04, 0.06, sunD.y);
    float sunHalo = pow(sunDot, 28.0) * 0.28 + pow(sunDot, 220.0) * 0.65;
    float sunDisc = smoothstep(0.99935, 0.99975, sunDot) * 2.2;
    col += uSunColor * (sunHalo + sunDisc) * sunAbove * (1.0 - uNightFactor);

    // Subtle below-horizon ocean-blue tint so planar reflections & far horizon never show white
    if (dir.y < 0.0) {
      col = mix(uHorizonColor, uZenithColor * 0.45, clamp(-dir.y * 4.0, 0.0, 1.0));
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createAtmosphere(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  cloudPuffMap?: THREE.CanvasTexture
): AtmosphereController {
  // Custom calibrated sky dome sphere (always centered on world, never blows out to white!)
  const skyUniforms: Record<string, THREE.IUniform> = {
    uZenithColor: { value: new THREE.Color(0x0c4296) },
    uMidSkyColor: { value: new THREE.Color(0x3a84d6) },
    uHorizonColor: { value: new THREE.Color(0x98c9f0) },
    uSunDir: { value: new THREE.Vector3(0.5, 0.6, 0.3).normalize() },
    uSunColor: { value: new THREE.Color(0xfff4e0) },
    uGoldenFactor: { value: 0 },
    uNightFactor: { value: 0 },
  };
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(26000, 32, 20),
    new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    })
  );
  scene.add(skyDome);

  // High-resolution 4096x4096 crisp directional sunlight
  const sunLight = new THREE.DirectionalLight(0xfff4e2, 2.15);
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

  // Balanced sky/ground hemisphere ambient (keeps shadowed building sides & ship balconies richly sculpted!)
  const hemiLight = new THREE.HemisphereLight(0x74b4f0, 0x565042, 0.68);
  scene.add(hemiLight);

  // Subtle cool ocean fill light from the East
  const fillLight = new THREE.DirectionalLight(0x5faef0, 0.28);
  fillLight.position.set(900, 340, 220);
  scene.add(fillLight);

  // High-altitude fluffy white Florida cumulus clouds (2,600–3,800m high in the blue sky — NEVER near the ground!)
  const cloudGroup = new THREE.Group();
  const cloudSprites: { sprite: THREE.Sprite; speed: number }[] = [];
  const cloudMat = new THREE.SpriteMaterial({
    map: cloudPuffMap ?? null,
    color: 0xffffff,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    fog: false,
  });

  if (cloudPuffMap) {
    let seed = 31415;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 38; i++) {
      const cx = (rand() - 0.5) * 26000;
      const cz = (rand() - 0.5) * 26000;
      const cy = 2600 + rand() * 1200;
      const clusterCount = 2 + Math.floor(rand() * 2);
      for (let k = 0; k < clusterCount; k++) {
        const sp = new THREE.Sprite(cloudMat);
        sp.position.set(cx + (rand() - 0.5) * 650, cy + (rand() - 0.5) * 120, cz + (rand() - 0.5) * 520);
        const w = 1150 + rand() * 1250;
        const h = w * (0.32 + rand() * 0.14);
        sp.scale.set(w, h, 1);
        cloudGroup.add(sp);
        cloudSprites.push({ sprite: sp, speed: 6 + rand() * 7 });
      }
    }
    scene.add(cloudGroup);
  }

  // Crisp night starfield + radiant Moon over the Atlantic Ocean
  const starPos: number[] = [];
  let sSeed = 777;
  const sRand = () => { sSeed = (sSeed * 16807) % 2147483647; return (sSeed - 1) / 2147483646; };
  for (let i = 0; i < 1100; i++) {
    const theta = sRand() * Math.PI * 2;
    const phi = Math.acos(0.14 + sRand() * 0.86);
    const r = 20000;
    starPos.push(r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xe6f0ff, size: 38, transparent: true, opacity: 0, fog: false });
  const stars = new THREE.Points(starGeo, starMat);
  scene.add(stars);

  const moonMat = new THREE.MeshBasicMaterial({ color: 0xfff6e0, transparent: true, opacity: 0, fog: false });
  const moonMesh = new THREE.Mesh(new THREE.SphereGeometry(420, 20, 20), moonMat);
  moonMesh.position.set(0.42 * 18000, 0.34 * 18000, -0.58 * 18000);
  scene.add(moonMesh);

  // Subtle distant atmospheric perspective fog (ultra-clear near camera!)
  const fog = new THREE.FogExp2(0x98c9f0, 0.00003);
  scene.fog = fog;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  let envRT: THREE.WebGLRenderTarget | null = null;
  let lastEnvHour = -999;

  const sunDirection = new THREE.Vector3(0.5, 0.6, 0.4).normalize();
  const sunColor = new THREE.Color(0xfff4e2);
  const skyHorizonColor = new THREE.Color(0x98c9f0);
  const skyZenithColor = new THREE.Color(0x0c4296);

  const controller: AtmosphereController = {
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

      const sunHeight = sunDirection.y;
      const nightFactor = THREE.MathUtils.smoothstep(-sunHeight, -0.08, 0.14);
      const goldenFactor = 1.0 - THREE.MathUtils.smoothstep(Math.abs(sunHeight - 0.11), 0.0, 0.25);
      controller.nightFactor = nightFactor;

      // Rich calibrated colors for tropical midday, fiery golden hour, and midnight indigo
      const dayZenith = new THREE.Color(0x0c4296);
      const goldZenith = new THREE.Color(0x1f3468);
      const nightZenith = new THREE.Color(0x020612);
      skyZenithColor.copy(dayZenith).lerp(goldZenith, goldenFactor * 0.78).lerp(nightZenith, nightFactor);

      const dayMid = new THREE.Color(0x3a84d6);
      const goldMid = new THREE.Color(0x70567d);
      const nightMid = new THREE.Color(0x061024);
      const midColor = dayMid.clone().lerp(goldMid, goldenFactor * 0.78).lerp(nightMid, nightFactor);

      const dayHoriz = new THREE.Color(0x92c4ec);
      const goldHoriz = new THREE.Color(0xee8d4d);
      const nightHoriz = new THREE.Color(0x09162a);
      skyHorizonColor.copy(dayHoriz).lerp(goldHoriz, goldenFactor * 0.9).lerp(nightHoriz, nightFactor);

      const daySun = new THREE.Color(0xfff4e2);
      const goldSun = new THREE.Color(0xff8c36);
      const moonSun = new THREE.Color(0x6c8cc4);
      sunColor.copy(daySun).lerp(goldSun, goldenFactor * 0.92).lerp(moonSun, nightFactor);

      skyUniforms.uZenithColor.value.copy(skyZenithColor);
      skyUniforms.uMidSkyColor.value.copy(midColor);
      skyUniforms.uHorizonColor.value.copy(skyHorizonColor);
      skyUniforms.uSunDir.value.copy(sunDirection);
      skyUniforms.uSunColor.value.copy(sunColor);
      skyUniforms.uGoldenFactor.value = goldenFactor;
      skyUniforms.uNightFactor.value = nightFactor;

      sunLight.color.copy(sunColor);
      sunLight.intensity = THREE.MathUtils.lerp(2.35, 0.28, nightFactor) * (0.72 + 0.28 * THREE.MathUtils.clamp(sunHeight * 3.0 + 0.3, 0.25, 1));

      hemiLight.color.copy(midColor).lerp(new THREE.Color(0xdcf0ff), 0.45 * (1 - nightFactor));
      hemiLight.groundColor.setHex(nightFactor > 0.5 ? 0x0e1522 : 0x8c8474);
      hemiLight.intensity = THREE.MathUtils.lerp(1.12, 0.24, nightFactor);

      // Soft opposite-side sky bounce fill so shadowed facades stay airy & crisp in Florida daylight
      fillLight.position.set(-sunDirection.x * 900, 420, -sunDirection.z * 900);
      fillLight.intensity = THREE.MathUtils.lerp(0.55, 0.1, nightFactor);

      // Tint clouds cleanly across day/sunset/night
      const cloudDay = new THREE.Color(0xf8fbff);
      const cloudGold = new THREE.Color(0xffbe88);
      const cloudNight = new THREE.Color(0x111d30);
      cloudMat.color.copy(cloudDay).lerp(cloudGold, goldenFactor * 0.88).lerp(cloudNight, nightFactor);
      cloudMat.opacity = THREE.MathUtils.lerp(0.62, 0.08, nightFactor);

      starMat.opacity = THREE.MathUtils.smoothstep(nightFactor, 0.42, 0.88) * 0.95;
      moonMat.opacity = THREE.MathUtils.smoothstep(nightFactor, 0.32, 0.82);

      fog.color.copy(skyHorizonColor);
      fog.density = 0.00003 * hazeMultiplier * (1 + goldenFactor * 0.16);

      renderer.toneMappingExposure = THREE.MathUtils.lerp(0.92, 0.94, nightFactor);

      // Rebuild PMREM HDR reflection cubemap from our clean calibrated sky dome!
      if (Math.abs(hour - lastEnvHour) > 0.35) {
        lastEnvHour = hour;
        const envScene = new THREE.Scene();
        const envSky = new THREE.Mesh(
          new THREE.SphereGeometry(500, 24, 16),
          new THREE.ShaderMaterial({
            vertexShader: SKY_VERTEX,
            fragmentShader: SKY_FRAGMENT,
            uniforms: skyUniforms,
            side: THREE.BackSide,
          })
        );
        envScene.add(envSky);
        const nextEnv = pmrem.fromScene(envScene, 0.02);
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

  controller.updateTimeOfDay(10.5, 0.4);
  return controller;
}
