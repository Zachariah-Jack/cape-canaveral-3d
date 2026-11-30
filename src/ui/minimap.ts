import * as THREE from 'three';
import type { LandData } from '../world/types';

export class Minimap {
  private ctx: CanvasRenderingContext2D;
  private bgCanvas: HTMLCanvasElement;
  private size = 180;
  // Map covers x in [-3200, 3200], z in [-2000, 4400] (6.4 km x 6.4 km Cape Canaveral & Port Canaveral radar!)
  private minX = -3200;
  private minZ = -2000;
  private span = 6400;

  constructor(private canvas: HTMLCanvasElement, landData: LandData) {
    this.ctx = canvas.getContext('2d')!;
    this.bgCanvas = document.createElement('canvas');
    this.bgCanvas.width = this.size;
    this.bgCanvas.height = this.size;
    this.prerenderMap(landData);
  }

  private toPx(x: number, z: number): [number, number] {
    const px = ((x - this.minX) / this.span) * this.size;
    const py = ((z - this.minZ) / this.span) * this.size;
    return [px, py];
  }

  private prerenderMap(landData: LandData) {
    const c = this.bgCanvas.getContext('2d')!;
    c.fillStyle = '#09243d';
    c.fillRect(0, 0, this.size, this.size);

    // Subtle radar grid
    c.strokeStyle = 'rgba(56, 189, 248, 0.1)';
    c.lineWidth = 1;
    for (let g = 30; g < this.size; g += 30) {
      c.beginPath(); c.moveTo(g, 0); c.lineTo(g, this.size); c.stroke();
      c.beginPath(); c.moveTo(0, g); c.lineTo(this.size, g); c.stroke();
    }

    // Draw verified OSM land polygons
    c.fillStyle = '#254238';
    c.strokeStyle = '#5fb090';
    c.lineWidth = 0.8;
    for (const poly of [...landData.farLand, ...landData.coreLand]) {
      if (poly.ext.length < 3) continue;
      c.beginPath();
      poly.ext.forEach(([x, z], i) => {
        const [px, py] = this.toPx(x, z);
        if (i === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      });
      c.closePath();
      c.fill();
      c.stroke();
    }

    // Draw Cruise Ship markers in gold
    const staticShips: [number, number][] = [
      [-188, 19],
      [1033, 17],
      [-1851, -496],
      [-1729, -320],
      [-1530, -876],
    ];
    c.fillStyle = '#fbbf24';
    for (const [sx, sz] of staticShips) {
      const [px, py] = this.toPx(sx, sz);
      c.fillRect(px - 3, py - 1.5, 6, 3);
    }
  }

  public update(camera: THREE.PerspectiveCamera, movingShipPos: THREE.Vector3) {
    const ctx = this.ctx;
    ctx.drawImage(this.bgCanvas, 0, 0);

    // Live departing cruise ship pulse dot
    const [msx, msy] = this.toPx(movingShipPos.x, movingShipPos.z);
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(msx, msy, 3, 0, Math.PI * 2);
    ctx.fill();

    // Live camera position + FOV cone
    const [cx, cy] = this.toPx(camera.position.x, camera.position.z);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const ang = Math.atan2(fwd.z, fwd.x);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    // FOV cone
    ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 26, -0.45, 0.45);
    ctx.closePath();
    ctx.fill();
    // Position marker
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }
}
