export interface PolyWithHoles {
  ext: [number, number][];
  holes: [number, number][][];
  area: number;
}

export interface LandData {
  coreLand: PolyWithHoles[];
  farLand: PolyWithHoles[];
  beaches: PolyWithHoles[];
  dockAprons: PolyWithHoles[];
  seawalls: [number, number][][];
  coastline: [number, number][];
}

export interface OsmPier {
  type: string;
  name: string;
  pts: [number, number][];
}

export interface OsmNamedPoly {
  name: string;
  pts: [number, number][];
}

export interface OsmLandmark {
  name: string;
  xz: [number, number];
  tags?: Record<string, string>;
}

export interface GeographyData {
  origin: { lat: number; lon: number };
  coastlines: [number, number][][];
  piers: OsmPier[];
  beaches: OsmNamedPoly[];
  parks: OsmNamedPoly[];
  marinas: OsmNamedPoly[];
  water_polys: OsmNamedPoly[];
  parkings: OsmNamedPoly[];
  landmarks: OsmLandmark[];
}

export interface OsmRoad {
  hw: string;
  name: string;
  lanes: number;
  bridge: boolean;
  oneway: boolean;
  pts: [number, number][];
}

export interface OsmBuilding {
  b: string;
  name: string;
  levels: number;
  height: number;
  c: [number, number];
  pts: [number, number][];
}

export interface WorldLabel {
  text: string;
  position: [number, number, number];
  kind: 'landmark' | 'ship';
  el?: HTMLDivElement;
}

export interface CameraPreset {
  id: string;
  group: string;
  name: string;
  subtitle: string;
  position: [number, number, number];
  lookAt: [number, number, number];
  mode?: 'fly' | 'walk' | 'orbit';
}
