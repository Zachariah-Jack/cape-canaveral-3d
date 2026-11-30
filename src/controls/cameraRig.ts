import * as THREE from 'three';
import type { CameraPreset } from '../world/types';

export type CameraMode = 'fly' | 'walk' | 'orbit';

export class CameraRig {
  public mode: CameraMode = 'fly';
  public baseSpeed = 85;
  public currentSpeed = 0;

  private yaw = 0;
  private pitch = -0.25;
  private orbitTarget = new THREE.Vector3(-188, 22, 19);
  private orbitDist = 340;

  private keys = new Set<string>();
  private isDragging = false;
  private dragButton = 0;
  private lastX = 0;
  private lastY = 0;

  // Smooth fly-to transition state
  private transition: {
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startLook: THREE.Vector3;
    endLook: THREE.Vector3;
    t: number;
    duration: number;
  } | null = null;

  private prevPos = new THREE.Vector3();

  constructor(
    public readonly camera: THREE.PerspectiveCamera,
    private readonly dom: HTMLElement,
    private readonly onSpeedChange?: (speed: number) => void,
    private readonly onModeChange?: (mode: CameraMode) => void
  ) {
    this.prevPos.copy(camera.position);
    this.bindEvents();
  }

  private bindEvents() {
    window.addEventListener('keydown', (e) => {
      if (document.activeElement?.tagName === 'INPUT') return;
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => this.keys.clear());

    this.dom.addEventListener('mousedown', (e) => {
      this.isDragging = true;
      this.dragButton = e.button;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.transition = null;
    });
    window.addEventListener('mouseup', () => {
      this.isDragging = false;
    });
    window.addEventListener('mousemove', (e) => {
      const locked = document.pointerLockElement === this.dom;
      if (!this.isDragging && !locked) return;
      const dx = locked ? e.movementX : e.clientX - this.lastX;
      const dy = locked ? e.movementY : e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;

      if (this.mode === 'orbit' && this.dragButton === 2) {
        // Right-drag pan in orbit mode
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
        const panScale = this.orbitDist * 0.0014;
        this.orbitTarget.addScaledVector(right, -dx * panScale);
        this.orbitTarget.addScaledVector(up, dy * panScale);
      } else {
        const sens = locked ? 0.0022 : 0.0034;
        this.yaw -= dx * sens;
        this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens, -Math.PI * 0.48, Math.PI * 0.48);
      }
    });

    this.dom.addEventListener('contextmenu', (e) => e.preventDefault());
    this.dom.addEventListener('dblclick', () => {
      if (this.mode !== 'orbit' && document.pointerLockElement !== this.dom) {
        this.dom.requestPointerLock?.();
      }
    });

    this.dom.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (this.mode === 'orbit') {
          const factor = e.deltaY > 0 ? 1.12 : 0.89;
          this.orbitDist = THREE.MathUtils.clamp(this.orbitDist * factor, 25, 4200);
        } else {
          const delta = e.deltaY > 0 ? -10 : 10;
          this.baseSpeed = THREE.MathUtils.clamp(this.baseSpeed + delta, 5, 320);
          this.onSpeedChange?.(this.baseSpeed);
        }
      },
      { passive: false }
    );
  }

  public setMode(next: CameraMode) {
    this.mode = next;
    if (document.pointerLockElement === this.dom) {
      document.exitPointerLock?.();
    }
    if (next === 'walk') {
      // Drop smoothly to street-level pedestrian eye height (+3.65m above water = ~1.75m above sidewalk)
      this.camera.position.y = 3.65;
      this.pitch = THREE.MathUtils.clamp(this.pitch, -0.35, 0.7);
    } else if (next === 'orbit') {
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      this.orbitDist = THREE.MathUtils.clamp(Math.max(95, this.camera.position.y * 2.2), 60, 900);
      this.orbitTarget.copy(this.camera.position).addScaledVector(fwd, this.orbitDist);
      this.orbitTarget.y = Math.max(8, this.orbitTarget.y);
    }
    this.onModeChange?.(next);
  }

  public snapTo(pos: [number, number, number], lookAt: [number, number, number], mode?: CameraMode) {
    this.transition = null;
    this.camera.position.set(pos[0], pos[1], pos[2]);
    this.camera.lookAt(lookAt[0], lookAt[1], lookAt[2]);
    this.syncAnglesFromCamera();
    this.orbitTarget.set(lookAt[0], lookAt[1], lookAt[2]);
    this.orbitDist = this.camera.position.distanceTo(this.orbitTarget);
    if (mode) this.setMode(mode);
  }

  public flyToPreset(preset: CameraPreset) {
    const curLook = new THREE.Vector3(0, 0, -1)
      .applyQuaternion(this.camera.quaternion)
      .multiplyScalar(150)
      .add(this.camera.position);

    this.transition = {
      startPos: this.camera.position.clone(),
      endPos: new THREE.Vector3(...preset.position),
      startLook: curLook,
      endLook: new THREE.Vector3(...preset.lookAt),
      t: 0,
      duration: 1.35,
    };
    this.orbitTarget.set(...preset.lookAt);
    this.orbitDist = new THREE.Vector3(...preset.position).distanceTo(this.orbitTarget);
    if (preset.mode && preset.mode !== this.mode) {
      this.mode = preset.mode;
      this.onModeChange?.(this.mode);
    }
  }

  private syncAnglesFromCamera() {
    const eul = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.yaw = eul.y;
    this.pitch = THREE.MathUtils.clamp(eul.x, -Math.PI * 0.48, Math.PI * 0.48);
  }

  public update(dt: number) {
    if (this.transition) {
      this.transition.t += dt / this.transition.duration;
      const u = Math.min(1, this.transition.t);
      // Cubic ease-in-out
      const ease = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      this.camera.position.lerpVectors(this.transition.startPos, this.transition.endPos, ease);
      const look = new THREE.Vector3().lerpVectors(this.transition.startLook, this.transition.endLook, ease);
      this.camera.lookAt(look);
      this.syncAnglesFromCamera();
      if (u >= 1) {
        this.transition = null;
      }
      this.currentSpeed = this.camera.position.distanceTo(this.prevPos) / Math.max(dt, 0.001);
      this.prevPos.copy(this.camera.position);
      return;
    }

    const boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 3.0 : 1.0;

    if (this.mode === 'orbit') {
      const rotSpeed = 1.1 * dt;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) this.yaw += rotSpeed;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) this.yaw -= rotSpeed;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) this.orbitDist = Math.max(25, this.orbitDist * (1 - 0.9 * dt));
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) this.orbitDist = Math.min(4200, this.orbitDist * (1 + 0.9 * dt));

      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
      const offset = new THREE.Vector3(0, 0, this.orbitDist).applyQuaternion(q);
      this.camera.position.copy(this.orbitTarget).add(offset);
      this.camera.position.y = Math.max(2.5, this.camera.position.y);
      this.camera.lookAt(this.orbitTarget);
    } else {
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
      this.camera.quaternion.copy(q);

      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);

      if (this.mode === 'walk') {
        forward.y = 0;
        forward.normalize();
        right.y = 0;
        right.normalize();
        const walkSpeed = 7.5 * boost; // realistic brisk walk / jog
        if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) this.camera.position.addScaledVector(forward, walkSpeed * dt);
        if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) this.camera.position.addScaledVector(forward, -walkSpeed * dt);
        if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) this.camera.position.addScaledVector(right, walkSpeed * dt);
        if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) this.camera.position.addScaledVector(right, -walkSpeed * dt);
        this.camera.position.y = 3.65;
      } else {
        // Free-fly mode: altitude-aware adaptive speed so low-level inspection feels silky & high-altitude flight covers miles!
        const altFactor = THREE.MathUtils.clamp(0.32 + this.camera.position.y / 220, 0.28, 3.8);
        const speed = this.baseSpeed * altFactor * boost;
        if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) this.camera.position.addScaledVector(forward, speed * dt);
        if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) this.camera.position.addScaledVector(forward, -speed * dt);
        if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) this.camera.position.addScaledVector(right, speed * dt);
        if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) this.camera.position.addScaledVector(right, -speed * dt);
        if (this.keys.has('KeyE') || this.keys.has('Space')) this.camera.position.y += speed * 0.72 * dt;
        if (this.keys.has('KeyQ') || this.keys.has('KeyC')) this.camera.position.y -= speed * 0.72 * dt;

        this.camera.position.y = THREE.MathUtils.clamp(this.camera.position.y, 2.2, 4200);
      }
    }

    // Keep within huge 20km world envelope
    this.camera.position.x = THREE.MathUtils.clamp(this.camera.position.x, -8500, 8500);
    this.camera.position.z = THREE.MathUtils.clamp(this.camera.position.z, -11000, 9000);

    this.currentSpeed = this.camera.position.distanceTo(this.prevPos) / Math.max(dt, 0.001);
    this.prevPos.copy(this.camera.position);
  }
}
