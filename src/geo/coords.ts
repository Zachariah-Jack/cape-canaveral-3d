// Real-world ENU metric coordinate system centered at Port Canaveral main shipping channel
// 1 world unit = 1.0 meter
// +X = East, -Z = North, +Y = Up (standard right-handed Three.js Y-up)

export const ORIGIN_LAT = 28.4090;
export const ORIGIN_LON = -80.6100;
export const METERS_PER_DEG_LAT = 110824.0;
export const METERS_PER_DEG_LON = 111320.0 * Math.cos((ORIGIN_LAT * Math.PI) / 180);

export function latLonToXZ(lat: number, lon: number): [number, number] {
  const x = (lon - ORIGIN_LON) * METERS_PER_DEG_LON;
  const z = -(lat - ORIGIN_LAT) * METERS_PER_DEG_LAT;
  return [x, z];
}

export function xzToLatLon(x: number, z: number): { lat: number; lon: number } {
  const lat = ORIGIN_LAT - z / METERS_PER_DEG_LAT;
  const lon = ORIGIN_LON + x / METERS_PER_DEG_LON;
  return { lat, lon };
}

export function formatCoords(x: number, y: number, z: number): string {
  const { lat, lon } = xzToLatLon(x, z);
  const latStr = `${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? 'N' : 'S'}`;
  const lonStr = `${Math.abs(lon).toFixed(4)}° ${lon >= 0 ? 'E' : 'W'}`;
  return `${latStr} · ${lonStr} · ALT ${Math.max(0, y).toFixed(0)}m`;
}

export function headingDegFromForward(fx: number, fz: number): number {
  // North is -Z (0 deg), East is +X (90 deg), South is +Z (180 deg), West is -X (270 deg)
  let deg = (Math.atan2(fx, -fz) * 180) / Math.PI;
  if (deg < 0) deg += 360;
  return deg;
}

export function compassCardinal(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}
