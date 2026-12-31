// Equirectangular sky helpers.
//
// A downloaded sky capture has its own sun azimuth, which almost never matches
// the direction this world wants the light to come from. Rolling the columns of
// an equirectangular image is exactly a yaw rotation, so the captured sun can be
// moved onto the art-directed bearing without touching the renderer's
// environment rotation. Keeping the maths here makes it testable without a GPU.

/** Texel layout of an equirectangular float image. */
export interface SkyImage {
  data: ArrayLike<number> & { [index: number]: number };
  width: number;
  height: number;
  /** Numbers per texel, normally 4 for RGBA. */
  stride: number;
}

export interface SkySample {
  /** Unit direction of the brightest texel, always above the horizon. */
  direction: { x: number; y: number; z: number };
  /** Linear colour of that texel, normalised so the largest channel is 1. */
  color: { r: number; g: number; b: number };
  luminance: number;
  azimuth: number;
  elevation: number;
}

const TAU = Math.PI * 2;

/** Bearing of a direction in the same convention as three.js `equirectUv`. */
export function azimuthOf(direction: { x: number; z: number }): number {
  const angle = Math.atan2(direction.z, direction.x);
  return angle < 0 ? angle + TAU : angle;
}

/** Column shift that moves content from `fromAzimuth` onto `toAzimuth`. */
export function rollColumnsFor(fromAzimuth: number, toAzimuth: number, width: number): number {
  const delta = ((toAzimuth - fromAzimuth) % TAU + TAU) % TAU;
  return ((Math.round(delta / TAU * width) % width) + width) % width;
}

/**
 * Finds the brightest direction in the sky, which for a daylight capture is the
 * sun. The vertical axis of the source image is unknown until it is read, so the
 * candidate below the horizon is mirrored rather than trusted.
 */
export function sampleSky(image: SkyImage, step = 1): SkySample {
  const { data, width, height, stride } = image;
  let best = -1;
  let bestX = 0;
  let bestY = 0;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const index = (y * width + x) * stride;
      const luminance = data[index] * 0.2126 + data[index + 1] * 0.7152 + data[index + 2] * 0.0722;
      if (luminance > best) { best = luminance; bestX = x; bestY = y; }
    }
  }
  const index = (bestY * width + bestX) * stride;
  const peak = Math.max(1e-6, data[index], data[index + 1], data[index + 2]);
  const u = (bestX + 0.5) / width;
  const v = (bestY + 0.5) / height;
  const azimuth = u * TAU - Math.PI;
  const elevation = Math.abs((v - 0.5) * Math.PI);
  const horizontal = Math.cos(elevation);
  return {
    direction: { x: Math.cos(azimuth) * horizontal, y: Math.sin(elevation), z: Math.sin(azimuth) * horizontal },
    color: { r: data[index] / peak, g: data[index + 1] / peak, b: data[index + 2] / peak },
    luminance: best, azimuth: azimuthOf({ x: Math.cos(azimuth), z: Math.sin(azimuth) }), elevation,
  };
}

/** Rotates an equirectangular image about the vertical axis, in place. */
export function rollEquirect(image: SkyImage, columns: number): void {
  const { data, width, height, stride } = image;
  const shift = ((columns % width) + width) % width;
  if (shift === 0) return;
  const row = new Float64Array(width * stride);
  for (let y = 0; y < height; y++) {
    const start = y * width * stride;
    for (let i = 0; i < row.length; i++) row[i] = data[start + i];
    for (let x = 0; x < width; x++) {
      const source = ((x - shift) % width + width) % width;
      for (let channel = 0; channel < stride; channel++) {
        data[start + x * stride + channel] = row[source * stride + channel];
      }
    }
  }
}
