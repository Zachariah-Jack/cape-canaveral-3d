import * as THREE from 'three';
import type { AtmosphereController } from './skyAndLighting';

export interface WaterSystem {
  mesh: THREE.Mesh;
  uniforms: Record<string, THREE.IUniform>;
  renderReflection: (renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, enabled: boolean) => void;
  update: (elapsed: number, waveScale: number, atm: AtmosphereController, movingShipPos: THREE.Vector3, movingShipHeading: number) => void;
}

const WATER_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uWaveScale;
  uniform mat4 uTextureMatrix;

  varying vec3 vWorldPos;
  varying float vOceanFactor;
  varying vec4 vReflCoord;

  float coastX(float z) {
    if (z >= 120.0) {
      return 2060.0 - (z - 120.0) * 0.222;
    }
    return 2060.0 + (-z + 120.0) * 0.34;
  }

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float cx = coastX(wp.z);
    float oceanMask = smoothstep(cx - 180.0, cx + 420.0, wp.x);
    vOceanFactor = oceanMask;

    float amp = mix(0.05, 0.52, oceanMask) * uWaveScale;
    float w1 = sin(wp.x * 0.022 + wp.z * 0.011 - uTime * 1.15) * 0.55;
    float w2 = sin(wp.x * 0.041 - wp.z * 0.032 - uTime * 1.55) * 0.28;
    float w3 = cos(wp.x * 0.078 + wp.z * 0.061 - uTime * 2.15) * 0.17;
    wp.y += (w1 + w2 + w3) * amp;

    vWorldPos = wp.xyz;
    vReflCoord = uTextureMatrix * wp;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WATER_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uWaveScale;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyZenith;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uNightFactor;
  uniform vec3 uShipPos;
  uniform float uShipHeading;
  uniform sampler2D uReflectionMap;
  uniform float uUsePlanarRefl;

  varying vec3 vWorldPos;
  varying float vOceanFactor;
  varying vec4 vReflCoord;

  // Compact value noise for realistic organic surf foam & wave variation
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise2(p);
      p = p * 2.04 + vec2(17.1, 31.7);
      a *= 0.5;
    }
    return v;
  }

  float waveHeight(vec2 p, float t, float ocean) {
    float s = mix(0.28, 1.0, ocean) * uWaveScale;
    float h = 0.0;
    h += sin(p.x * 0.052 + p.y * 0.021 + t * 1.2) * 0.34 * ocean;
    h += sin(p.x * 0.112 - p.y * 0.061 + t * 1.8) * 0.18 * (0.45 + 0.55 * ocean);
    h += sin(p.x * 0.28 + p.y * 0.22 - t * 2.4) * 0.082;
    h += cos(p.x * 0.49 - p.y * 0.39 + t * 3.05) * 0.052;
    h += sin(p.x * 1.18 + p.y * 0.94 - t * 3.85) * 0.025;
    h += cos(p.x * 2.25 - p.y * 1.85 + t * 4.65) * 0.014;
    // Organic choppy micro-ripples
    h += (noise2(p * 0.38 + vec2(t * 0.55, -t * 0.42)) - 0.5) * 0.065;
    return h * s;
  }

  float coastX(float z) {
    if (z >= 120.0) {
      return 2060.0 - (z - 120.0) * 0.222;
    }
    return 2060.0 + (-z + 120.0) * 0.34;
  }

  void main() {
    vec2 xz = vWorldPos.xz;
    vec3 viewVec = cameraPosition - vWorldPos;
    float dist = length(viewVec);
    vec3 V = viewVec / max(dist, 0.001);

    // Analytical finite-difference normal with clean anti-aliasing fade
    float eps = mix(0.24, 1.35, clamp(dist / 2400.0, 0.0, 1.0));
    float h0 = waveHeight(xz, uTime, vOceanFactor);
    float hx = waveHeight(xz + vec2(eps, 0.0), uTime, vOceanFactor);
    float hz = waveHeight(xz + vec2(0.0, eps), uTime, vOceanFactor);

    float normalFade = 1.0 - smoothstep(1600.0, 10500.0, dist) * 0.72;
    vec3 N = normalize(vec3((h0 - hx) / eps * 1.45 * normalFade, 1.0, (h0 - hz) / eps * 1.45 * normalFade));

    float cx = coastX(xz.y);
    float shoreDist = xz.x - cx;
    float shallowOcean = exp(-max(shoreDist, 0.0) / 290.0) * step(-45.0, shoreDist);
    float bananaRiver = smoothstep(-2050.0, -2650.0, xz.x);

    // Rich photorealistic Florida Atlantic & Port Canaveral water optical absorption
    vec3 deepAtlantic = vec3(0.014, 0.095, 0.215);
    vec3 shallowEmerald = vec3(0.042, 0.365, 0.385);
    vec3 harborTeal = vec3(0.026, 0.165, 0.215);
    vec3 riverLagoon = vec3(0.042, 0.145, 0.135);

    vec3 waterBase = mix(harborTeal, deepAtlantic, vOceanFactor);
    waterBase = mix(waterBase, shallowEmerald, shallowOcean * 0.76);
    waterBase = mix(waterBase, riverLagoon, bananaRiver * 0.65);
    waterBase *= mix(1.0, 0.12, uNightFactor);

    // Physical Schlick Fresnel
    float NdotV = max(dot(N, V), 0.0);
    float fresnel = 0.03 + 0.97 * pow(1.0 - NdotV, 4.4);

    // Procedural fallback sky reflection
    vec3 R = reflect(-V, N);
    vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, pow(clamp(R.y, 0.0, 1.0), 0.55));

    // REAL-TIME RAY-TRACED-STYLE PLANAR MIRROR REFLECTION (reflects cruise ships, terminals, clouds & night lights!)
    vec3 reflectionCol = skyRefl;
    if (uUsePlanarRefl > 0.5 && vReflCoord.w > 0.001) {
      vec2 reflUv = vReflCoord.xy / vReflCoord.w;
      float distAtten = 1.0 - smoothstep(150.0, 4800.0, dist) * 0.65;
      vec2 waveDistort = N.xz * mix(0.038, 0.075, vOceanFactor) * distAtten;
      vec2 sampleUv = clamp(reflUv + waveDistort, vec2(0.003), vec2(0.997));
      vec3 planarSample = texture2D(uReflectionMap, sampleUv).rgb;
      // Blend cleanly near viewport edges & far distance
      float edgeMask = smoothstep(0.0, 0.04, reflUv.x) * smoothstep(1.0, 0.96, reflUv.x)
                     * smoothstep(0.0, 0.04, reflUv.y) * smoothstep(1.0, 0.96, reflUv.y);
      reflectionCol = mix(skyRefl, planarSample, edgeMask * 0.92);
    }

    // Crisp sun specular sparkle + silver moonlight path at night!
    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);
    float NdotH = max(dot(N, H), 0.0);
    float sunVis = smoothstep(-0.04, 0.08, L.y);
    vec3 sunSpec = uSunColor * (pow(NdotH, 480.0) * 4.2 + pow(NdotH, 42.0) * 0.36) * sunVis;

    // Moon specular glint across dark Atlantic waves at night!
    vec3 moonDir = normalize(vec3(0.42, 0.34, -0.58));
    vec3 Hm = normalize(moonDir + V);
    float mNdotH = max(dot(N, Hm), 0.0);
    vec3 moonSpec = vec3(0.68, 0.82, 1.0) * (pow(mNdotH, 240.0) * 2.2 + pow(mNdotH, 28.0) * 0.18) * uNightFactor;

    // Subsurface turquoise glow on sunlit Atlantic wave crests
    float sss = pow(max(0.0, dot(V, -L + N * 0.45)), 3.0) * max(0.0, h0) * vOceanFactor * sunVis;
    vec3 sssCol = vec3(0.06, 0.56, 0.54) * sss * 0.95;

    // Organic lacy FBM Atlantic surf lines & shoreline foam
    float surfNoise = fbm(xz * 0.045 + vec2(uTime * 0.12, -uTime * 0.08));
    float surfZone = smoothstep(-20.0, 10.0, shoreDist) * (1.0 - smoothstep(22.0, 145.0, shoreDist));
    float inletMask = 1.0 - smoothstep(-150.0, -70.0, xz.y) * (1.0 - smoothstep(60.0, 155.0, xz.y));
    float surfCrest = sin(shoreDist * 0.17 - uTime * 2.0 + surfNoise * 4.2);
    float surfFoam = smoothstep(0.45, 0.9, surfCrest) * smoothstep(0.32, 0.72, surfNoise) * surfZone * inletMask * 0.9;
    float shoreEdgeFoam = exp(-abs(shoreDist - 5.0) / 13.0) * (0.55 + 0.45 * surfNoise) * inletMask * 0.78;
    float whitecaps = smoothstep(0.34, 0.58, h0) * smoothstep(0.42, 0.75, surfNoise) * vOceanFactor * 0.32 * uWaveScale;

    // Animated Kelvin V-wake & propwash foam behind the departing cruise ship!
    vec2 shipRel = xz - uShipPos.xz;
    float cs = cos(-uShipHeading);
    float sn = sin(-uShipHeading);
    vec2 localShip = vec2(shipRel.x * cs - shipRel.y * sn, shipRel.x * sn + shipRel.y * cs);
    float wakeFoam = 0.0;
    if (localShip.x < 145.0 && localShip.x > -720.0 && abs(localShip.y) < 185.0) {
      float behindStern = -(localShip.x + 145.0);
      if (behindStern > 0.0 && behindStern < 560.0) {
        float trailWidth = 14.0 + behindStern * 0.085;
        float centerMask = exp(-pow(localShip.y / trailWidth, 2.0)) * (1.0 - behindStern / 560.0);
        float churn = 0.45 + 0.55 * fbm(vec2(behindStern * 0.09 - uTime * 1.4, localShip.y * 0.12));
        wakeFoam += centerMask * churn * 0.92;
        float armY = 18.0 + behindStern * 0.31;
        float armMask = exp(-pow((abs(localShip.y) - armY) / 7.5, 2.0)) * (1.0 - behindStern / 560.0);
        wakeFoam += armMask * (0.55 + 0.45 * surfNoise) * 0.58;
      }
      float bowDist = length(vec2((localShip.x - 148.0) * 0.65, localShip.y));
      wakeFoam += exp(-bowDist / 16.0) * 0.48;
    }

    float totalFoam = clamp(surfFoam + shoreEdgeFoam + whitecaps + wakeFoam, 0.0, 1.0);
    vec3 foamColor = mix(vec3(0.93, 0.96, 0.98), uSkyHorizon * 0.45 + vec3(0.45), 0.32) * mix(1.0, 0.18, uNightFactor);

    // Combine deep optical water + real-time Fresnel reflection + sun/moon speculars + lacy seafoam!
    float reflStrength = clamp(mix(0.16, 0.94, fresnel), 0.14, 0.94);
    vec3 col = mix(waterBase, reflectionCol, reflStrength) + sunSpec + moonSpec + sssCol;
    col = mix(col, foamColor, totalFoam);

    float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createWaterSystem(scene: THREE.Scene): WaterSystem {
  const geo = new THREE.PlaneGeometry(42000, 42000, 220, 220);
  geo.rotateX(-Math.PI / 2);

  // Offscreen real-time planar reflection render target (768x768 crisp reflections of cruise ships, clouds & night lights!)
  const reflRT = new THREE.WebGLRenderTarget(768, 768, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.HalfFloatType,
  });

  const virtualCamera = new THREE.PerspectiveCamera();
  const textureMatrix = new THREE.Matrix4();
  const biasMatrix = new THREE.Matrix4().set(
    0.5, 0.0, 0.0, 0.5,
    0.0, 0.5, 0.0, 0.5,
    0.0, 0.0, 0.5, 0.5,
    0.0, 0.0, 0.0, 1.0
  );
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.15);
  const lookAtPoint = new THREE.Vector3();
  const camTarget = new THREE.Vector3();
  const camUp = new THREE.Vector3();

  const uniforms: Record<string, THREE.IUniform> = {
    uTime: { value: 0 },
    uWaveScale: { value: 1.0 },
    uSunDir: { value: new THREE.Vector3(0.5, 0.6, 0.3) },
    uSunColor: { value: new THREE.Color(0xfff5e4) },
    uSkyHorizon: { value: new THREE.Color(0x9ec9ea) },
    uSkyZenith: { value: new THREE.Color(0x1652a4) },
    uFogColor: { value: new THREE.Color(0x9ec9ea) },
    uFogDensity: { value: 0.000095 },
    uNightFactor: { value: 0 },
    uShipPos: { value: new THREE.Vector3(1950, 0, -45) },
    uShipHeading: { value: 0 },
    uReflectionMap: { value: reflRT.texture },
    uTextureMatrix: { value: textureMatrix },
    uUsePlanarRefl: { value: 1.0 },
  };

  const mat = new THREE.ShaderMaterial({
    vertexShader: WATER_VERTEX,
    fragmentShader: WATER_FRAGMENT,
    uniforms,
    depthWrite: true,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0;
  scene.add(mesh);

  return {
    mesh,
    uniforms,

    renderReflection(renderer, sceneRef, camera, enabled) {
      uniforms.uUsePlanarRefl.value = enabled ? 1.0 : 0.0;
      if (!enabled) return;

      // Mirror camera across water plane y = 0
      virtualCamera.fov = camera.fov;
      virtualCamera.aspect = camera.aspect;
      virtualCamera.near = camera.near;
      virtualCamera.far = camera.far;
      virtualCamera.updateProjectionMatrix();

      camera.getWorldDirection(camTarget);
      lookAtPoint.copy(camera.position).add(camTarget);

      virtualCamera.position.set(camera.position.x, -camera.position.y, camera.position.z);
      lookAtPoint.y = -lookAtPoint.y;

      camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
      camUp.y = -camUp.y;
      virtualCamera.up.copy(camUp);
      virtualCamera.lookAt(lookAtPoint);
      virtualCamera.updateMatrixWorld();

      // Build projective reflection texture matrix
      textureMatrix.copy(biasMatrix);
      textureMatrix.multiply(virtualCamera.projectionMatrix);
      textureMatrix.multiply(virtualCamera.matrixWorldInverse);

      // Render reflected world above y = 0 (skip water mesh itself!)
      const prevTarget = renderer.getRenderTarget();
      const prevShadowAuto = renderer.shadowMap.autoUpdate;
      const prevClip = renderer.clippingPlanes;
      mesh.visible = false;
      renderer.shadowMap.autoUpdate = false;
      renderer.clippingPlanes = [clipPlane];
      renderer.setRenderTarget(reflRT);
      renderer.clear();
      renderer.render(sceneRef, virtualCamera);
      renderer.setRenderTarget(prevTarget);
      renderer.clippingPlanes = prevClip;
      renderer.shadowMap.autoUpdate = prevShadowAuto;
      mesh.visible = true;
    },

    update(elapsed, waveScale, atm, movingShipPos, movingShipHeading) {
      uniforms.uTime.value = elapsed;
      uniforms.uWaveScale.value = waveScale;
      uniforms.uSunDir.value.copy(atm.sunDirection);
      uniforms.uSunColor.value.copy(atm.sunColor);
      uniforms.uSkyHorizon.value.copy(atm.skyHorizonColor);
      uniforms.uSkyZenith.value.copy(atm.skyZenithColor);
      uniforms.uNightFactor.value = atm.nightFactor;
      if (scene.fog instanceof THREE.FogExp2) {
        uniforms.uFogColor.value.copy(scene.fog.color);
        uniforms.uFogDensity.value = scene.fog.density;
      }
      uniforms.uShipPos.value.copy(movingShipPos);
      uniforms.uShipHeading.value = movingShipHeading;
    },
  };
}
