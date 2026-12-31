/// <reference types="vite/client" />

interface Window {
  __banaras?: {
    getState: () => import('./world/GhatEngine').GhatSnapshot;
    getCharacter: () => string;
    getBoats: () => import('./world/BoatFleet').BoatFleet['debug'];
    getBoatSimulation: () => {
      time: number; seated: number; transfer: 'walking' | 'sitting' | 'standing' | null;
      character: import('./world/Traveler').Traveler['pose'];
    };
    getLandSimulation: () => {
      grounded: boolean; velocity: number; character: import('./world/Traveler').Traveler['pose'];
      animals: import('./world/AnimalFleet').AnimalFleet['debug'];
    };
    getCamera: () => { position: number[]; focus: number[]; steadyHeight: number; worldOrigin: number[] };
    getWorld: () => import('./world/GhatWorld').GhatWorld['debug'] | null;
    getPearl: () => import('./world/BlackPearl').BlackPearl['debug'] & {
      typed: string; stage: import('./world/GhatEngine').ShipStage | null; aboard: string | null; player: number[]; prop: string | null;
    };
    getSolids: (x: number, z: number, reach: number) => import('./world/ghatMath').Solid[];
    getStory: () => {
      perch: import('./world/Perch').Perch['debug']; change: import('./world/Transformation').Transformation['debug'];
      outfit: import('./world/Traveler').OutfitId; death: { time: number; yaw: number; roll: number } | null;
      fade: number; fallPeak: number; safeSpot: number[]; grounded: boolean; swimming: boolean; player: number[];
      pose: import('./world/Traveler').Traveler['pose'];
      train: import('./world/trainMath').TrainState & { built: boolean; visible: boolean; shake: number };
      music: import('./world/music').ThemeId | null; magic: number; peepalDetail: number; lane: string | null;
      bike: import('./world/BikeRide').BikeRide['debug']; doorway: { time: number; up: boolean; moved: boolean } | null;
      sites: { peepal: number[]; peepalStanding: boolean; ladder: number[]; trackZ: number; footwayZ: number } | null;
    };
    placeAt: (x: number, z: number, yaw?: number) => boolean;
    /** Pins the camera at `from` looking at `to` (world metres); `null` hands the camera back to the game. */
    shoot: (from: number[] | null, to?: number[]) => void;
    getBike: () => import('./world/BikeRide').BikeRide['debug'];
    arrive: (id: import('./data/ghats').GhatId) => boolean;
    hurryTrain: () => void;
    getVisuals: () => {
      quality: import('./world/GhatEngine').Quality; qualityScale: number; software: boolean;
      shadows: boolean; post: import('./world/postprocess').PostDetail | 'unavailable';
      exposure: number; fieldOfView: number;
    };
    setQuality: (quality: import('./world/GhatEngine').Quality) => void;
    setReflections: (on: boolean) => void;
    getReflection: () => { ms: number; calls: number; triangles: number; census: Record<string, number> } | null;
    getPerformance: () => {
      drawCalls: number; triangles: number; programs: number; geometries: number; textures: number;
      objects: number; meshes: number; visibleMeshes: number; casters: number; autoMatrices: number;
      fps: number; qualityScale: number; breakdown: Record<string, number>; reflectionMs: number;
    };
    getBoatAudio?: () => { running: boolean; engineLevel: number; rowingLevel: number } | null;
    getSwim: () => {
      mode: 'land' | 'leap' | 'boat-leap' | 'climb' | 'water';
      stance: import('./world/swimMath').SwimStance | null; stroke: import('./world/swimMath').SwimStroke | null;
      x: number; y: number; z: number; vx: number; vy: number; vz: number; pitch: number; depth: number;
      headY: number; surface: number; splashes: { particles: number; rings: number }; wet: { legs: number; body: number };
      character: import('./world/Traveler').Traveler['pose'];
    };
    getSnack: () => {
      phase: import('./world/stallMath').SnackPhase; elapsed: number; taken: number;
      held: { item: import('./world/Traveler').HeldItem | null; consumed: number };
      pose: import('./world/stallMath').SnackPose; hand: number[]; player: number[]; spot: number[];
      facing: number; prop: number[] | null; counter: number[]; splashes: { particles: number; rings: number };
      stream: { from: number[]; length: number } | null;
    } | null;
  };
  __verdant?: {
    getState: () => import('./world/GardenEngine').WorldSnapshot;
    getPlants: () => import('./data/catalog').PlantedFlower[];
  };
}
