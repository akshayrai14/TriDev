import * as THREE from 'three';
import { ghats } from '../data/ghats';
import { CITY_LEVEL as CITY_FLOOR, GHAT_LENGTH as GHAT_SPAN } from './ghatMath';
import { seededRandom } from './math';

export type TextureKind = 'stone' | 'plaster' | 'wood' | 'moss' | 'sand' | 'asphalt' | 'iron' | 'litter' | 'plain';
export interface MaterialMaps { color: THREE.Texture; height: THREE.Texture; normal?: THREE.Texture | null }
export const MATERIAL_FILES = (['sandstone', 'plaster', 'wood', 'linen', 'gamcha', 'moss', 'carpet'] as const).map(name => ({
  name,
  colorUrl: `${import.meta.env.BASE_URL}textures/${name}.webp`,
  heightUrl: `${import.meta.env.BASE_URL}textures/${name}-height.webp`,
}));
type GeneratedMaterial = typeof MATERIAL_FILES[number]['name'];

/**
 * Real surfaces are read mostly from how light breaks across them, not from
 * their colour. Each kind carries how rough it is, how much of the sky it should
 * reflect, how deep its relief cuts and how far that relief is softened first -
 * lime plaster reads as gentle undulation, not as the fine speckle of its scan.
 */
const SURFACE: Record<TextureKind, { roughness: number; metalness: number; relief: number; soften: number; environment: number }> = {
  stone: { roughness: 0.94, metalness: 0.01, relief: 0.58, soften: 1, environment: 1.05 },
  plaster: { roughness: 0.94, metalness: 0.0, relief: 0.8, soften: 2, environment: 0.95 },
  wood: { roughness: 0.72, metalness: 0.0, relief: 1.7, soften: 0, environment: 0.9 },
  moss: { roughness: 0.97, metalness: 0.0, relief: 2.1, soften: 1, environment: 0.8 },
  sand: { roughness: 0.96, metalness: 0.0, relief: 0.7, soften: 0, environment: 1.0 },
  asphalt: { roughness: 0.92, metalness: 0.0, relief: 0, soften: 0, environment: 0.8 },
  iron: { roughness: 0.63, metalness: 0.22, relief: 0, soften: 0, environment: 1.0 },
  litter: { roughness: 0.98, metalness: 0.0, relief: 0, soften: 0, environment: 0.55 },
  plain: { roughness: 0.74, metalness: 0.04, relief: 0, soften: 0, environment: 1.0 },
};

/**
 * The weather written on the old riverfront, in world space so it runs across
 * every merged wall and step regardless of their UVs: broad blotches of damp and
 * sun, dark drip streaks below every storey's ledge, the monsoon's silt line on
 * walls facing the river, the wet green-black band where the Ganga laps the
 * lowest steps, and the grime splashed up the foot of the lanes' walls.
 */
const WEATHER_VERTEX_HEAD = /* glsl */`
varying vec3 vWeatherPosition;
varying vec3 vWeatherNormal;
`;
/** Shared by every weathered material: how far dusk has fallen, which lights the lanes' painted windows. */
export const weatherUniforms = { weatherEvening: { value: 0 } };
const WEATHER_VERTEX_BODY = /* glsl */`
#include <worldpos_vertex>
{
  vec4 weatherPosition = vec4( transformed, 1.0 );
  #ifdef USE_BATCHING
    weatherPosition = batchingMatrix * weatherPosition;
  #endif
  #ifdef USE_INSTANCING
    weatherPosition = instanceMatrix * weatherPosition;
  #endif
  vWeatherPosition = ( modelMatrix * weatherPosition ).xyz;
  vWeatherNormal = normalize( ( vec4( transformedNormal, 0.0 ) * viewMatrix ).xyz );
}
`;
export const surfaceNoise = /* glsl */`
float weatherHash2( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float weatherNoise( vec2 p ) {
  vec2 i = floor( p ); vec2 f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( weatherHash2( i ), weatherHash2( i + vec2( 1.0, 0.0 ) ), f.x ),
    mix( weatherHash2( i + vec2( 0.0, 1.0 ) ), weatherHash2( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
`;
const WEATHER_FRAGMENT_HEAD = /* glsl */`
varying vec3 vWeatherPosition;
varying vec3 vWeatherNormal;
uniform float weatherEvening;
${surfaceNoise}
float weatherHash( float p ) { p = fract( p * 0.1031 ); p *= p + 33.33; p *= p + p; return fract( p ); }
float weatherLine( float x ) { float i = floor( x ); float f = fract( x ); f = f * f * ( 3.0 - 2.0 * f ); return mix( weatherHash( i ), weatherHash( i + 1.0 ), f ); }
float weatherShoreAt( float k ) { return sin( k * 0.13 ) * 7.0 + sin( k * 0.31 ) * 1.4; }
float weatherShore( float z ) {
  float along = clamp( -z / ${GHAT_SPAN.toFixed(1)}, 0.0, ${ghats.length.toFixed(1)} );
  float k = floor( along );
  return mix( weatherShoreAt( k ), weatherShoreAt( k + 1.0 ), along - k );
}
// The colours shutters are painted in the lanes - teal, peacock blue, sage, indigo and oxblood.
vec3 weatherShutter( float h ) {
  float i = floor( h * 5.0 );
  return i < 1.0 ? vec3( 0.029, 0.165, 0.144 ) : i < 2.0 ? vec3( 0.027, 0.133, 0.191 )
    : i < 3.0 ? vec3( 0.091, 0.202, 0.125 ) : i < 4.0 ? vec3( 0.031, 0.109, 0.258 ) : vec3( 0.195, 0.047, 0.035 );
}
`;
// Use panel coordinates so the paint, runoff and exposed iron stay with the
// train and with each falling shoulder, rather than sliding through them.
export const weatherIron: THREE.MeshStandardMaterial['onBeforeCompile'] = shader => {
  const panel = 'varying vec3 vPanel;\n';
  shader.vertexShader = panel + shader.vertexShader.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    vec2 planeUV = abs(normal.y) > 0.7 ? position.xz : abs(normal.x) > 0.7 ? position.zy : position.xy;
    vPanel = vec3(planeUV, position.y);`);
  shader.fragmentShader = panel + surfaceNoise + shader.fragmentShader
    .replace('#include <color_fragment>', `
      #include <color_fragment>
      float scaleRust = weatherNoise(vPanel.xy * 1.56) * 0.55 + weatherNoise(vPanel.xy * 11.0) * 0.45;
      float runoff = weatherNoise(vPanel.xy * vec2(12.5, 0.93));
      float oil = (1.0 - smoothstep(0.6, 1.91, vPanel.z)) + smoothstep(0.63, 0.91, scaleRust);
      float chip = smoothstep(0.73, 0.84, scaleRust + 0.17 * (runoff - 0.5));
      chip *= 1.0 - smoothstep(0.025, 0.12, length(fwidth(vPanel.xy)));
      diffuseColor.rgb *= (0.64 + 0.48 * scaleRust + 0.25 * runoff) * mix(vec3(1.0), vec3(0.6, 0.48, 0.36), min(1.0, oil));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.031, 0.019), chip * 0.74);`)
    .replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor * (0.77 + 0.48 * runoff), 0.91, chip);`);
};
const WEATHER_FRAGMENT_BODY = /* glsl */`
#include <color_fragment>
vec3 weatherN = normalize( vWeatherNormal );
vec3 weatherP = vWeatherPosition;
float weatherNear = 1.0 - smoothstep( 70.0, 190.0, distance( weatherP, cameraPosition ) );
float weatherWall = 1.0 - smoothstep( 0.35, 0.7, abs( weatherN.y ) );
vec2 weatherSide = normalize( vec2( -weatherN.z, weatherN.x ) + vec2( 1e-4, 0.0 ) );
float weatherU = dot( weatherP.xz, weatherSide );
vec2 weatherQ = mix( weatherP.xz, vec2( weatherU, weatherP.y ), weatherWall );
float weatherBlotch = weatherNoise( weatherQ * 0.31 ) * 0.62 + weatherNoise( weatherQ * 1.13 + 17.0 ) * 0.38;
float weatherLocal = weatherP.x - weatherShore( weatherP.z );
float weatherRiver = smoothstep( -46.0, -38.0, weatherLocal );
// Houses start at the lanes' level inland and above the ghats' terraces on the riverfront.
float weatherFoot = mix( ${CITY_FLOOR.toFixed(2)}, 6.6, weatherRiver );
// Broad blotches of damp and sun-bleached lime.
diffuseColor.rgb *= mix( 0.78, 1.08, weatherBlotch );
diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 1.05, 0.95, 0.8 ), smoothstep( 0.5, 0.9, weatherNoise( weatherQ * 0.17 + 41.0 ) ) * 0.8 );
// Drip streaks fall from every storey's ledge and fade on the way down; steps and terraces stay clear.
float weatherColumn = smoothstep( 0.58, 0.95, weatherLine( weatherU * 3.6 ) ) * ( 0.45 + 0.55 * weatherHash( floor( weatherU * 5.0 ) ) );
float weatherStorey = fract( ( weatherP.y - ${CITY_FLOOR.toFixed(2)} ) / 3.05 );
float weatherDrip = weatherColumn * pow( weatherStorey, 1.4 ) * weatherWall * weatherNear * smoothstep( weatherFoot, weatherFoot + 1.0, weatherP.y );
diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.55, 0.54, 0.52 ), WEATHER_DRIP * weatherDrip );
// The monsoon's silt line on everything facing the river, with a dark tide mark at its top.
float weatherFloodTop = 4.1 + weatherLine( weatherP.z * 0.021 ) * 1.4 + ( weatherLine( weatherP.z * 0.7 + weatherP.x * 0.3 ) - 0.5 ) * 0.35;
float weatherFlood = ( 1.0 - smoothstep( weatherFloodTop - 0.4, weatherFloodTop + 0.04, weatherP.y ) ) * weatherRiver * mix( 0.35, 1.0, weatherWall );
diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.66, 0.63, 0.56 ), weatherFlood * ( 0.6 + 0.4 * weatherBlotch ) );
diffuseColor.rgb *= 1.0 - 0.3 * weatherRiver * weatherWall * exp( -pow( ( weatherP.y - weatherFloodTop ) / 0.08, 2.0 ) );
// Wet, algae-dark stone where the river laps the lowest steps.
float weatherWet = 1.0 - smoothstep( 0.2, 0.62 + 0.3 * weatherLine( weatherP.z * 0.6 + weatherP.x ), weatherP.y );
// Water pools in irregular, shallow hollows above the tide line. Keep the
// highlights in the BRDF so they move with the eye, not with the stone map.
weatherWet = max( weatherWet, weatherNear * weatherRiver * max(0.0, weatherN.y)
  * (1.0 - smoothstep(0.75, 2.2, weatherP.y)) * smoothstep(0.56, 0.74, weatherBlotch) );
diffuseColor.rgb *= mix( 1.0, 0.5, weatherWet );
diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.82, 1.0, 0.7 ), weatherWet * 0.7 );
// Splash grime at the foot of the lanes' walls.
float weatherGrime = ( 1.0 - smoothstep( weatherFoot + 0.05, weatherFoot + 1.3 + 0.35 * weatherLine( weatherU * 1.7 ), weatherP.y ) )
  * step( weatherFoot - 0.2, weatherP.y ) * weatherWall * ( 1.0 - weatherRiver ) * ( 0.6 + 0.4 * weatherBlotch );
diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.62, 0.58, 0.52 ), weatherGrime );
#ifdef WEATHER_WINDOWS
// Seen from the river or across the rooftops, the lanes' houses keep their windows as paint: an
// opening in most bays of every storey above the street, arched on some houses, shuttered in colour
// or lit after dark, under lime-washed surrounds and ledges, with now and then a painted board. Near
// the lanes the modelled windows take over, and where a pixel spans a whole window only its average
// darkening is kept, so distant walls do not shimmer.
float paneU = weatherU;
float paneAA = max( max( fwidth( paneU ), fwidth( weatherP.y ) ), 1e-3 );
float paneShow = smoothstep( -40.0, -44.0, weatherLocal ) * step( 0.95, weatherWall )
  * smoothstep( 36.0, 54.0, distance( weatherP, cameraPosition ) );
if ( paneShow > 0.001 ) {
  float paneWall = floor( dot( weatherP.xz, normalize( weatherN.xz + vec2( 1e-4, 0.0 ) ) ) * 1.3 );
  vec2 paneCell = vec2( paneU / 1.55, ( weatherP.y - ${CITY_FLOOR.toFixed(2)} ) / 3.05 );
  vec2 paneId = floor( paneCell );
  float mx = ( fract( paneCell.x ) - 0.5 ) * 1.55;
  float my = fract( paneCell.y ) * 3.05;
  float paneSeed = weatherHash2( paneId + vec2( paneWall * 7.31, paneWall * 1.97 ) );
  float paneStyle = weatherHash( paneWall * 3.71 + 0.5 );
  float paneUpper = step( 0.5, paneId.y );
  float paneBoard = step( 0.972, paneSeed ) * paneUpper;
  float paneHas = step( 0.2, paneSeed ) * paneUpper * ( 1.0 - paneBoard );
  float paneRect = max( abs( mx ) - 0.33, max( 0.95 - my, my - 2.25 ) );
  float paneArch = my > 1.92 ? max( length( vec2( mx, my - 1.92 ) ) - 0.33, 0.95 - my ) : paneRect;
  float paneD = mix( paneRect, paneArch, step( 0.55, paneStyle ) );
  float paneOpen = ( 1.0 - smoothstep( -paneAA, paneAA, paneD ) ) * paneHas;
  float paneFrame = ( 1.0 - smoothstep( 0.09 - paneAA, 0.09 + paneAA, paneD ) ) * paneHas - paneOpen;
  float paneSill = ( smoothstep( 0.82 - paneAA, 0.82 + paneAA, my ) - smoothstep( 0.95 - paneAA, 0.95 + paneAA, my ) )
    * ( 1.0 - smoothstep( 0.46 - paneAA, 0.46 + paneAA, abs( mx ) ) ) * paneHas;
  float paneLedge = smoothstep( 2.9 - paneAA, 2.9 + paneAA, my ) * step( 0.35, paneStyle ) * paneUpper;
  float paneUnder = ( smoothstep( 2.78 - paneAA, 2.78 + paneAA, my ) - smoothstep( 2.9 - paneAA, 2.9 + paneAA, my ) ) * step( 0.35, paneStyle ) * paneUpper;
  float paneShut = step( 0.2, paneSeed ) * ( 1.0 - step( 0.42, paneSeed ) );
  float paneLit = step( 0.42, paneSeed ) * ( 1.0 - step( 0.6, paneSeed ) );
  vec3 paneSlats = weatherShutter( fract( paneSeed * 13.7 ) ) * ( 0.8 + 0.2 * step( 0.5, fract( my * 7.0 ) ) );
  vec3 paneInside = mix( vec3( 0.035, 0.032, 0.03 ), paneSlats, paneShut );
  vec3 paneColor = diffuseColor.rgb * ( 1.0 - 0.3 * paneUnder );
  paneColor = mix( paneColor, vec3( 0.8, 0.76, 0.66 ) * ( 0.8 + 0.2 * weatherBlotch ), clamp( paneFrame + paneSill + paneLedge, 0.0, 1.0 ) * 0.62 );
  paneColor = mix( paneColor, paneInside, paneOpen );
  float paneBoardMask = ( 1.0 - smoothstep( 0.66 - paneAA, 0.66 + paneAA, abs( mx ) ) )
    * ( smoothstep( 0.75 - paneAA, 0.75 + paneAA, my ) - smoothstep( 2.45 - paneAA, 2.45 + paneAA, my ) ) * paneBoard;
  vec3 paneBoardColor = my > 1.95 ? ( fract( paneSeed * 41.0 ) < 0.5 ? vec3( 0.52, 0.04, 0.03 ) : vec3( 0.03, 0.09, 0.32 ) ) : vec3( 0.82, 0.8, 0.72 );
  paneColor = mix( paneColor, paneBoardColor, paneBoardMask );
  // About one window in seven reads as a dark opening; that is all a wall keeps when its windows are smaller than a pixel.
  vec3 paneAverage = diffuseColor.rgb * mix( 1.0, 0.86, paneUpper );
  float paneSharp = 1.0 - smoothstep( 0.1, 0.28, paneAA );
  diffuseColor.rgb = mix( diffuseColor.rgb, mix( paneAverage, paneColor, paneSharp ), paneShow );
  totalEmissiveRadiance += vec3( 1.0, 0.56, 0.24 ) * 1.35 * weatherEvening * paneOpen * paneLit * paneShow;
}
#endif
`;
/** three's roughness chunk, with the relief as a gentle break-up and wet stone made glossy. */
const reliefRoughness = (wet: string) => /* glsl */`
float roughnessFactor = roughness;
#ifdef USE_ROUGHNESSMAP
  vec4 texelRoughness = texture2D( roughnessMap, vRoughnessMapUv );
  roughnessFactor *= mix( 0.84, 1.10, texelRoughness.g )${wet};
#endif
`;

/**
 * Turns a height map into a tangent-space normal map with a Sobel filter. The
 * bundled material maps only carry relief, and a normal map lights that relief
 * per pixel instead of only nudging the shading the way a bump map does.
 */
export function normalFromHeight(source: THREE.Texture, strength: number, soften = 0): THREE.Texture | null {
  const image = source.image as CanvasImageSource & { width?: number; height?: number };
  const width = Math.max(1, Math.round(Number(image?.width ?? 0)));
  const height = Math.max(1, Math.round(Number(image?.height ?? 0)));
  if (width < 2 || height < 2) return null;
  const read = document.createElement('canvas');
  read.width = width;
  read.height = height;
  const context = read.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(image, 0, 0, width, height);
  const output = context.getImageData(0, 0, width, height);
  const { buffer, byteOffset, byteLength } = output.data;
  const pixels = new Uint8Array(buffer, byteOffset, byteLength);
  let relief = new Float32Array(width * height);
  for (let i = 0; i < relief.length; i++) relief[i] = pixels[i * 4] / 255;
  // A wrapped box blur, run along rows then columns, so the tile still repeats without a seam.
  for (let pass = 0; pass < 2 && soften > 0; pass++) {
    const blurred = new Float32Array(relief.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let sum = 0;
        for (let k = -soften; k <= soften; k++) {
          sum += pass === 0
            ? relief[y * width + ((x + k + width) % width)]
            : relief[((y + k + height) % height) * width + x];
        }
        blurred[y * width + x] = sum / (soften * 2 + 1);
      }
    }
    relief = blurred;
  }
  // Relief now owns the heights. Reuse the RGBA bytes, with one normalization
  // per texel. Adding 128 before byte truncation rounds the [0, 255] mapping.
  for (let y = 0; y < height; y++) {
    const top = (y === 0 ? height - 1 : y - 1) * width;
    const row = y * width;
    const bottom = (y + 1 === height ? 0 : y + 1) * width;
    for (let x = 0; x < width; x++) {
      const left = x === 0 ? width - 1 : x - 1;
      const right = x + 1 === width ? 0 : x + 1;
      const dx = relief[top + left] + 2 * relief[row + left] + relief[bottom + left]
        - relief[top + right] - 2 * relief[row + right] - relief[bottom + right];
      const dy = relief[top + left] + 2 * relief[top + x] + relief[top + right]
        - relief[bottom + left] - 2 * relief[bottom + x] - relief[bottom + right];
      const nx = dx * strength;
      const ny = dy * strength;
      const scale = 127.5 / Math.sqrt(nx * nx + ny * ny + 1);
      const index = (y * width + x) * 4;
      pixels[index] = nx * scale + 128;
      pixels[index + 1] = ny * scale + 128;
      pixels[index + 2] = scale + 128;
      pixels[index + 3] = 255;
    }
  }
  context.putImageData(output, 0, 0);
  const texture = new THREE.CanvasTexture(read);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = 8;
  return texture;
}

const bakeKey = (m: THREE.MeshStandardMaterial) => [
  m.userData.bakeClass ?? '', m.userData.textureKind ?? '', m.side, m.transparent, m.opacity, m.depthWrite,
  m.depthTest, m.alphaTest, m.flatShading, m.roughness, m.metalness, m.envMapIntensity, m.bumpScale,
  m.normalScale.x, m.normalScale.y, m.map?.uuid, m.normalMap?.uuid, m.bumpMap?.uuid, m.roughnessMap?.uuid,
  m.metalnessMap?.uuid, m.aoMap?.uuid, m.alphaMap?.uuid, m.customProgramCacheKey(),
].join('|');

/**
 * Palette materials that differ only by colour are drawn as one. The colour is
 * written into the vertices and every part shares a single white material, so a
 * ghat built from forty shades of plaster and stone costs a handful of draw
 * calls instead of forty - in the colour, shadow and occlusion passes alike.
 * Emissive and hand-built materials are left alone; they change at run time.
 */
export class ColorBaker {
  private cache = new Map<string, THREE.MeshStandardMaterial>();

  constructor(private owned: Set<THREE.Material>) {}

  /** The shared material that draws `material` from vertex colours, or null if it has to stay as it is. */
  resolve(material: THREE.Material): THREE.MeshStandardMaterial | null {
    if (!(material instanceof THREE.MeshStandardMaterial)) return null;
    if (material.userData.baked === true) return material;
    if (material.userData.palette !== true || material.vertexColors || material.emissive.getHex() !== 0) return null;
    const key = bakeKey(material);
    const cached = this.cache.get(key);
    if (cached) return cached;
    const baked = material.clone();
    baked.color.setRGB(1, 1, 1);
    baked.vertexColors = true;
    baked.onBeforeCompile = material.onBeforeCompile;
    baked.customProgramCacheKey = material.customProgramCacheKey;
    baked.userData = { ...material.userData, palette: false, baked: true };
    this.cache.set(key, baked);
    this.owned.add(baked);
    return baked;
  }

  get materials(): IterableIterator<THREE.MeshStandardMaterial> {
    return this.cache.values();
  }
}

// A bake class marks surfaces that are textured after they are built (cloth gets
// its weave once the generated maps load), so their UVs must survive the merge.
const usesUv = (m: THREE.Material) => m instanceof THREE.MeshStandardMaterial && (m.userData.bakeClass !== undefined
  || !!(m.map || m.normalMap || m.bumpMap || m.roughnessMap || m.metalnessMap || m.aoMap || m.alphaMap || m.emissiveMap));

/**
 * A plain copy of a geometry's vertices and index. `BufferGeometry.clone()`
 * first runs the source's own constructor with its defaults, so cloning a
 * 12-sided sphere builds and throws away a 32 x 16 one. The riverfront copies
 * tens of thousands of parts, and this is most of what building a ghat costs.
 */
export function copyGeometry(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const interleaved = {};
  const copy = (attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) =>
    attribute instanceof THREE.InterleavedBufferAttribute ? attribute.clone(interleaved) : attribute.clone();
  if (source.index) geometry.setIndex(source.index.clone());
  for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, copy(attribute));
  for (const name of ['position', 'normal', 'color'] as const) {
    const list = source.morphAttributes[name];
    if (list) geometry.morphAttributes[name] = list.map(copy);
  }
  geometry.morphTargetsRelative = source.morphTargetsRelative;
  return geometry;
}

/**
 * How far a trunk of unit radius reaches at height `t` (0 at the ground, 1 at
 * the crown) and bearing `angle`: buttress roots flare where it meets the
 * ground and fade into shallow flutes, and it thins as it climbs.
 */
export function trunkRadius(t: number, angle: number): number {
  const flare = 1 + 0.55 * (1 - t) ** 5;
  const taper = 1 - 0.38 * t;
  const flute = 0.05 + 0.12 * (1 - t) ** 3;
  return flare * taper * (1 + flute * Math.cos(angle * 5 + t * 1.3));
}

/** A trunk one unit tall that stands on its origin, shaped by `trunkRadius` and bowed a little as old trees are. */
function trunkGeometry(): THREE.BufferGeometry {
  const sides = 12;
  const rings = 7;
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let ring = 0; ring <= rings; ring++) {
    const t = ring / rings;
    for (let side = 0; side <= sides; side++) {
      const angle = side / sides * Math.PI * 2;
      const radius = trunkRadius(t, angle);
      position.push(Math.cos(angle) * radius + 0.12 * Math.sin(t * Math.PI), t, Math.sin(angle) * radius);
      // The bark repeats round and up the trunk instead of stretching over all of it.
      uv.push(side / sides * 2, t * 3);
    }
  }
  for (let ring = 0; ring < rings; ring++) {
    for (let side = 0; side < sides; side++) {
      const a = ring * (sides + 1) + side;
      const b = a + sides + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(index);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  // The seam's two columns share their places; give them one normal so the seam does not show.
  const normal = geometry.getAttribute('normal') as THREE.BufferAttribute;
  const shared = new THREE.Vector3();
  for (let ring = 0; ring <= rings; ring++) {
    const first = ring * (sides + 1);
    const last = first + sides;
    shared.set(normal.getX(first) + normal.getX(last), normal.getY(first) + normal.getY(last), normal.getZ(first) + normal.getZ(last)).normalize();
    normal.setXYZ(first, shared.x, shared.y, shared.z);
    normal.setXYZ(last, shared.x, shared.y, shared.z);
  }
  return geometry;
}

/**
 * Leaf cards round a crown of unit radius, laid on a golden spiral that leaves
 * the underside thin as a real crown's is. Each card faces out, and its
 * normals lean towards the crown's own so the light rounds the whole mass
 * instead of glinting off every card.
 */
function leafClusterGeometry(): THREE.BufferGeometry {
  const cards = 22;
  const random = seededRandom(5113);
  const position = new Float32Array(cards * 12);
  const normal = new Float32Array(cards * 12);
  const uv = new Float32Array(cards * 8);
  const index: number[] = [];
  const out = new THREE.Vector3();
  const across = new THREE.Vector3();
  const up = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const bitangent = new THREE.Vector3();
  const corner = new THREE.Vector3();
  const lean = new THREE.Vector3();
  const golden = Math.PI * (3 - Math.sqrt(5));
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let card = 0; card < cards; card++) {
    const height = 0.96 - card / (cards - 1) * 1.62;
    const ring = Math.sqrt(1 - height * height);
    const angle = card * golden;
    out.set(Math.cos(angle) * ring + (random() - 0.5) * 0.3, height, Math.sin(angle) * ring + (random() - 0.5) * 0.3).normalize();
    const reach = 0.5 + random() * 0.2;
    const size = 0.52 + random() * 0.16;
    across.set(-out.z, 0, out.x);
    if (across.lengthSq() < 1e-6) across.set(1, 0, 0);
    across.normalize();
    up.crossVectors(out, across);
    const roll = random() * Math.PI * 2;
    tangent.copy(across).multiplyScalar(Math.cos(roll)).addScaledVector(up, Math.sin(roll));
    bitangent.copy(up).multiplyScalar(Math.cos(roll)).addScaledVector(across, -Math.sin(roll));
    const quarter = card % 4;
    corners.forEach(([u, v], k) => {
      const vertex = card * 4 + k;
      corner.copy(out).multiplyScalar(reach).addScaledVector(tangent, u * size).addScaledVector(bitangent, v * size);
      lean.set(corner.x, corner.y + 0.25, corner.z).normalize().multiplyScalar(0.6).addScaledVector(out, 0.4).normalize();
      corner.toArray(position, vertex * 3);
      lean.toArray(normal, vertex * 3);
      uv[vertex * 2] = (quarter % 2) * 0.5 + (u + 1) * 0.25;
      uv[vertex * 2 + 1] = Math.floor(quarter / 2) * 0.5 + (v + 1) * 0.25;
    });
    const first = card * 4;
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(index);
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geometry;
}

/**
 * A triangular flag one unit long and 0.6 deep, hoisted at its origin. Its two
 * faces are separate triangles so it shows from both sides in a one-sided batch.
 */
function pennantGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0, 0, -0.6, 0, 1, -0.3, 0,
    0, 0, 0, 1, -0.3, 0, 0, -0.6, 0,
  ], 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, -1, 0, 0, -1], 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(12).fill(0), 2));
  return geometry;
}

/**
 * Mipmaps average a spray's leaves into the gaps between them, and a plain
 * alpha test would thin a distant crown to nothing; sharpen the cut by the
 * mip level instead, so a tree keeps its mass at any range.
 */
const FOLIAGE_ALPHA = /* glsl */ `
  vec2 leafTexel = vMapUv * 512.0;
  float leafLod = max( 0.0, 0.5 * log2( max( dot( dFdx( leafTexel ), dFdx( leafTexel ) ), dot( dFdy( leafTexel ), dFdy( leafTexel ) ) ) ) );
  diffuseColor.a *= 1.0 + leafLod * 0.25;
  #include <alphatest_fragment>
`;

/**
 * A leaf card keeps the crown's normal on both its faces: leaves seen through
 * a gap on the far side stay in the crown's shade, or glow when the sun is
 * behind it, rather than turning to face whoever is looking.
 */
const FOLIAGE_NORMAL = THREE.ShaderChunk.normal_fragment_begin
  .replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;');

export class WorldAssets {
  readonly geometries = new Set<THREE.BufferGeometry>();
  readonly materials = new Set<THREE.Material>();
  readonly textures = new Set<THREE.Texture>();
  readonly baker = new ColorBaker(this.materials);
  readonly box = new THREE.BoxGeometry(1, 1, 1);
  readonly sphere = new THREE.SphereGeometry(1, 12, 8);
  readonly pebble = new THREE.DodecahedronGeometry(1, 0);
  readonly cylinder = new THREE.CylinderGeometry(1, 1, 1, 12);
  readonly cone = new THREE.ConeGeometry(1, 1, 12);
  readonly roof = new THREE.ConeGeometry(1, 1, 4);
  readonly ring = new THREE.TorusGeometry(1, 0.09, 5, 16);
  /** A trunk one unit tall: fluted, flaring into its roots and thinning as it climbs. */
  readonly trunk = trunkGeometry();
  /** Leaf cards round a unit crown; drawn with `foliage`, a crown costs a few dozen triangles. */
  readonly leafCluster = leafClusterGeometry();
  /** A two-sided triangular flag one unit long, hoisted at its origin. */
  readonly pennant = pennantGeometry();
  readonly signMaterial: THREE.MeshStandardMaterial;
  /** Materials by texture kind, then colour; nearly every part asks for one, so the lookup builds no key. */
  private materialCache = new Map<TextureKind, Map<string, THREE.MeshStandardMaterial>>();
  private glowingCache = new Map<TextureKind, Map<string, THREE.MeshStandardMaterial>>();
  private foliageCache = new Map<string, THREE.MeshStandardMaterial>();
  private leafAtlas: THREE.Texture | null = null;
  private textureCache = new Map<TextureKind, THREE.Texture>();
  private generated = new Map<GeneratedMaterial, MaterialMaps>();
  private shapeCache = new Map<string, THREE.BufferGeometry>();
  private models = new Map<string, readonly THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]>();
  private disposed = false;

  constructor() {
    [this.box, this.sphere, this.pebble, this.cylinder, this.cone, this.roof, this.ring, this.trunk, this.leafCluster, this.pennant]
      .forEach(geometry => this.geometries.add(geometry));
    this.signMaterial = new THREE.MeshStandardMaterial({ map: this.signAtlas(), roughness: 0.9 });
    this.materials.add(this.signMaterial);
  }

  async prepareGeneratedTextures(): Promise<void> {
    const loader = new THREE.TextureLoader();
    await Promise.all(MATERIAL_FILES.map(async ({ name, colorUrl, heightUrl }) => {
      const [color, height] = await Promise.all([loader.loadAsync(colorUrl), loader.loadAsync(heightUrl)]);
      if (this.disposed) { color.dispose(); height.dispose(); return; }
      color.colorSpace = THREE.SRGBColorSpace;
      height.colorSpace = THREE.NoColorSpace;
      for (const texture of [color, height]) {
        if (name !== 'carpet') texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.anisotropy = 8;
        this.textures.add(texture);
      }
      const kind: TextureKind = name === 'sandstone' ? 'stone' : name === 'plaster' ? 'plaster'
        : name === 'wood' ? 'wood' : name === 'moss' ? 'moss' : 'plain';
      let normal: THREE.Texture | null = null;
      try {
        // The scarf and carpet sample the height map directly.
        if (name !== 'gamcha' && name !== 'carpet') normal = normalFromHeight(height, SURFACE[kind].relief || 1.4, SURFACE[kind].soften);
      } catch (error) {
        console.warn(`The ${name} relief could not be turned into a normal map.`, error);
      }
      if (normal) this.textures.add(normal);
      this.generated.set(name, { color, height, normal });
      if (kind !== 'plain') this.textureCache.set(kind, color);
    }));
    if (this.disposed) return;
    const cached = [this.materialCache, this.glowingCache].flatMap(caches => [...caches.values()].flatMap(byColor => [...byColor.values()]));
    for (const material of [...cached, ...this.baker.materials]) {
      const kind = material.userData.textureKind;
      if (kind === 'stone' || kind === 'plaster' || kind === 'wood' || kind === 'moss') {
        const maps = this.materialMaps(kind === 'stone' ? 'sandstone' : kind);
        material.map = maps.color;
        this.applyRelief(material, kind, maps);
        material.needsUpdate = true;
      }
    }
  }

  /**
   * Gives a material its per-pixel relief: a normal map where one was generated,
   * and the same relief as a roughness break-up so wet-looking flat panels give
   * way to stone that catches the light unevenly.
   */
  private applyRelief(material: THREE.MeshStandardMaterial, kind: TextureKind, maps: MaterialMaps): void {
    const surface = SURFACE[kind];
    if (maps.normal) {
      material.normalMap = maps.normal;
      material.normalScale.set(1, 1);
      material.bumpMap = null;
    } else {
      material.bumpMap = maps.height;
      material.bumpScale = kind === 'stone' ? 0.065 : kind === 'sand' ? 0.013 : 0.025;
    }
    material.roughnessMap = maps.height;
    material.roughness = surface.roughness;
    material.metalness = surface.metalness;
    material.envMapIntensity = surface.environment;
    // The relief map averages around mid grey, so use it as a gentle break-up
    // rather than letting it halve the roughness and make dry stone look wet.
    // Plaster and stone also carry the riverfront's weather.
    const weathered = kind === 'plaster' || kind === 'stone';
    material.onBeforeCompile = shader => {
      if (!weathered) {
        shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', reliefRoughness(''));
        return;
      }
      shader.uniforms.weatherEvening = weatherUniforms.weatherEvening;
      shader.vertexShader = WEATHER_VERTEX_HEAD + shader.vertexShader.replace('#include <worldpos_vertex>', WEATHER_VERTEX_BODY);
      shader.fragmentShader = `#define WEATHER_DRIP ${kind === 'plaster' ? '0.85' : '0.6'}\n${kind === 'plaster' ? '#define WEATHER_WINDOWS\n' : ''}${WEATHER_FRAGMENT_HEAD}${shader.fragmentShader
        .replace('#include <color_fragment>', WEATHER_FRAGMENT_BODY)
        .replace('#include <roughnessmap_fragment>', reliefRoughness(' * mix( 1.0, 0.21, weatherWet )'))
        .replace('#include <lights_fragment_end>', /* glsl */`
          #include <lights_fragment_end>
          // An analytic first bounce: cool water below the steps, warm paving
          // inland. It reaches walls and soffits more than upward-facing stone.
          float lowWall = 1.0 - smoothstep(0.0, 7.5, weatherP.y - weatherFoot * (1.0 - weatherRiver));
          float riverView = weatherRiver * smoothstep(1.0, 13.0, weatherLocal) * (0.5 + 0.5 * weatherN.x);
          vec3 returnLight = mix(vec3(0.21, 0.112, 0.056), vec3(0.066, 0.17, 0.18), riverView);
          reflectedLight.indirectDiffuse += diffuseColor.rgb * returnLight * lowWall
            * (1.0 - max(0.0, weatherN.y)) * (1.0 - 0.58 * weatherEvening);
        `)}`;
    };
    material.customProgramCacheKey = () => weathered ? `relief-weather-${kind}` : 'relief-roughness';
  }

  private generatedFor(kind: TextureKind): MaterialMaps | undefined {
    const name: GeneratedMaterial | null = kind === 'stone' ? 'sandstone'
      : kind === 'plaster' ? 'plaster' : kind === 'wood' ? 'wood' : kind === 'moss' ? 'moss' : null;
    return name ? this.generated.get(name) : undefined;
  }

  materialMaps(name: GeneratedMaterial): MaterialMaps {
    const maps = this.generated.get(name);
    if (!maps) throw new Error(`The ${name} material maps have not loaded.`);
    return maps;
  }

  sharedModel(key: string, build: () => THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]): readonly THREE.Mesh<THREE.BufferGeometry, THREE.Material>[] {
    const cached = this.models.get(key);
    if (cached) return cached;
    const model = build();
    this.models.set(key, model);
    return model;
  }

  disposeBatches(root: THREE.Object3D): void {
    const owners = new Set<string>();
    root.traverse(item => owners.add(item.uuid));
    root.traverse(item => {
      if (!(item instanceof THREE.Mesh)) return;
      const owner = item.geometry.userData.batchOwner;
      if (typeof owner !== 'string' || !owners.has(owner)) return;
      if (this.geometries.delete(item.geometry)) item.geometry.dispose();
    });
    root.removeFromParent();
  }

  material(color: string, kind: TextureKind = 'plain', emissive = false): THREE.MeshStandardMaterial {
    const caches = emissive ? this.glowingCache : this.materialCache;
    let byColor = caches.get(kind);
    if (!byColor) caches.set(kind, byColor = new Map());
    const cached = byColor.get(color);
    if (cached) return cached;
    const surface = SURFACE[kind];
    const material = new THREE.MeshStandardMaterial({
      color, roughness: surface.roughness, metalness: surface.metalness, envMapIntensity: surface.environment,
      ...(emissive ? { emissive: color, emissiveIntensity: 0.55 } : {}),
    });
    if (kind === 'iron') {
      material.onBeforeCompile = weatherIron;
    } else if (kind !== 'plain') {
      material.map = this.texture(kind);
      const generated = this.generatedFor(kind);
      if (generated) this.applyRelief(material, kind, generated);
      else {
        material.bumpMap = material.map;
        material.bumpScale = kind === 'asphalt' ? 0.012 : kind === 'sand' ? 0.009 : 0.025;
      }
      if (kind === 'asphalt' || kind === 'sand') {
        const road = kind === 'asphalt';
        material.onBeforeCompile = shader => {
          shader.vertexShader = WEATHER_VERTEX_HEAD + shader.vertexShader.replace('#include <worldpos_vertex>', WEATHER_VERTEX_BODY);
          shader.fragmentShader = WEATHER_FRAGMENT_HEAD + shader.fragmentShader
            .replace('#include <color_fragment>', /* glsl */`
              #include <color_fragment>
              vec2 ground = vWeatherPosition.xz;
              float grit = weatherNoise(ground * 0.42) * 0.33 + weatherNoise(ground * 0.086) * 0.67;
              ${road ? `
              float dampPatch = smoothstep(0.64, 0.83, grit + 0.09 * weatherNoise(ground * 1.9));
              diffuseColor.rgb *= (0.78 + 0.43 * grit) * (1.0 - 0.36 * dampPatch);
              ` : `
              float dampPatch = 1.0 - smoothstep(0.0, 0.76, vWeatherPosition.y + 0.13 * grit);
              float silt = weatherNoise(ground * vec2(0.19, 0.04) + grit * 2.0);
              float wash = weatherNoise(ground * vec2(2.5, 0.74) + 3.1 * silt);
              diffuseColor.rgb *= mix(vec3(0.49,0.38,0.28), vec3(1.03,0.96,0.86), 0.5 * (grit + silt));
              diffuseColor.rgb *= (0.83 + 0.34 * wash) * (1.0 - 0.5 * dampPatch);
              `}
            `)
            .replace('#include <roughnessmap_fragment>', /* glsl */`
              #include <roughnessmap_fragment>
              roughnessFactor = mix(roughnessFactor, 0.23 + 0.12 * grit, dampPatch);
            `);
        };
        material.customProgramCacheKey = () => `river-surface-${kind}`;
      }
      material.userData.tiled = true;
      material.userData.textureKind = kind;
    }
    if (!emissive) material.userData.palette = true;
    byColor.set(color, material);
    this.materials.add(material);
    return material;
  }

  own<T extends THREE.BufferGeometry>(geometry: T): T {
    this.geometries.add(geometry);
    return geometry;
  }

  /**
   * Leaves of one shade, drawn through an atlas of leaf sprays and cut out by
   * alpha. Every shade bakes into the same material, so a ghat's trees are one
   * draw call, and their shadows fall dappled through the gaps.
   */
  foliage(color: string): THREE.MeshStandardMaterial {
    const cached = this.foliageCache.get(color);
    if (cached) return cached;
    const material = new THREE.MeshStandardMaterial({
      color, map: this.leaves(), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.82, metalness: 0, envMapIntensity: 0.75,
    });
    material.userData.palette = true;
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <alphatest_fragment>', FOLIAGE_ALPHA)
        .replace('#include <normal_fragment_begin>', FOLIAGE_NORMAL);
    };
    material.customProgramCacheKey = () => 'foliage';
    this.foliageCache.set(color, material);
    this.materials.add(material);
    return material;
  }

  /** Four sprays of pointed leaves on their twigs, one in each quarter, in pale greens the palette colour tints. */
  private leaves(): THREE.Texture {
    if (this.leafAtlas) return this.leafAtlas;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('The browser could not draw the leaves.');
    const random = seededRandom(7331);
    for (let cell = 0; cell < 4; cell++) {
      const cx = (cell % 2) * 256 + 128;
      const cy = Math.floor(cell / 2) * 256 + 128;
      const twigs: [number, number][] = [];
      ctx.strokeStyle = '#5d4b37';
      ctx.lineWidth = 2.4;
      for (let t = 0, count = 5 + Math.floor(random() * 3); t < count; t++) {
        const angle = t / count * Math.PI * 2 + random() * 0.7;
        const length = 56 + random() * 34;
        twigs.push([angle, length]);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(angle) * length, cy + Math.sin(angle) * length);
        ctx.stroke();
      }
      // Every leaf stays inside its own quarter, or a card would show a sliver of its neighbour's spray.
      for (let i = 0; i < 170; i++) {
        const [angle, length] = twigs[i % twigs.length];
        const along = 0.2 + random() * 0.85;
        const spread = (random() - 0.5) * 38;
        const lx = cx + Math.cos(angle) * length * along - Math.sin(angle) * spread;
        const ly = cy + Math.sin(angle) * length * along + Math.cos(angle) * spread;
        if (Math.hypot(lx - cx, ly - cy) > 90) continue;
        const size = 9 + random() * 7;
        const width = size * (0.36 + random() * 0.14);
        const light = 56 + random() * 28;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(angle + (random() - 0.5) * 1.7);
        ctx.fillStyle = `hsl(${76 + random() * 28}, ${20 + random() * 20}%, ${light}%)`;
        ctx.beginPath();
        ctx.ellipse(0, 0, size, width, 0, 0, Math.PI * 2);
        ctx.fill();
        // The drawn-out tip the peepal and the neem both carry.
        ctx.beginPath();
        ctx.moveTo(size * 0.78, -width * 0.48);
        ctx.lineTo(size * 1.5, 0);
        ctx.lineTo(size * 0.78, width * 0.48);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = `hsla(66, 24%, ${Math.min(94, light + 12)}%, 0.55)`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-size * 0.85, 0);
        ctx.lineTo(size * 1.25, 0);
        ctx.stroke();
        ctx.restore();
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    this.textures.add(texture);
    this.leafAtlas = texture;
    return texture;
  }

  arch(width: number, height: number, frame: boolean): THREE.BufferGeometry {
    const key = `arch:${width}:${height}:${frame}`;
    const cached = this.shapeCache.get(key);
    if (cached) return cached;
    const radius = width / 2;
    const shoulder = height - radius;
    const shape = new THREE.Shape();
    shape.moveTo(-radius, 0);
    shape.lineTo(radius, 0);
    shape.lineTo(radius, shoulder);
    shape.absarc(0, shoulder, radius, 0, Math.PI, false);
    shape.lineTo(-radius, 0);
    if (frame) {
      const inset = 0.115;
      const hole = new THREE.Path();
      hole.moveTo(-radius + inset, 0.04);
      hole.lineTo(-radius + inset, shoulder);
      hole.absarc(0, shoulder, radius - inset, Math.PI, 0, true);
      hole.lineTo(radius - inset, 0.04);
      hole.closePath();
      shape.holes.push(hole);
    }
    const geometry = this.own(new THREE.ExtrudeGeometry(shape, { depth: frame ? 0.17 : 0.035, bevelEnabled: false, curveSegments: 8 }));
    this.shapeCache.set(key, geometry);
    return geometry;
  }

  private texture(kind: TextureKind): THREE.Texture {
    const cached = this.textureCache.get(kind);
    if (cached) return cached;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('The browser could not create the riverfront textures.');
    const random = seededRandom(kind === 'stone' ? 61 : kind === 'plaster' ? 82 : 93);
    ctx.fillStyle = '#e2ddd3';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 14000; i++) {
      const shade = Math.round(110 + random() * 145);
      ctx.fillStyle = `rgba(${shade},${shade},${shade},${0.04 + random() * 0.13})`;
      ctx.fillRect(random() * 256, random() * 256, kind === 'wood' ? 0.8 : 0.5 + random() * 4, kind === 'wood' ? 8 + random() * 25 : 0.5 + random() * 3);
    }
    if (kind === 'stone') {
      for (let row = 0; row < 4; row++) {
        ctx.fillStyle = '#aaa49a';
        ctx.fillRect(0, row * 64, 256, 1.4);
        ctx.fillStyle = '#f9f1df';
        ctx.fillRect(0, row * 64 + 1.5, 256, 1);
        for (let col = -1; col < 4; col++) {
          const x = col * 98 + (row % 2) * 49;
          ctx.fillStyle = '#aaa49a';
          ctx.fillRect(x, row * 64, 1.5, 64);
        }
      }
    }
    if (kind === 'plaster') {
      for (let i = 0; i < 25; i++) {
        const x = random() * 256;
        const y = random() * 256;
        ctx.fillStyle = '#9e978415';
        ctx.beginPath();
        ctx.ellipse(x, y, 3 + random() * 11, 3 + random() * 8, random() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (kind === 'asphalt') {
      // Worn tar: dark binder, pale chips of aggregate and the smoother patches where it was mended.
      for (let i = 0; i < 9000; i++) {
        const light = random() < 0.32;
        ctx.fillStyle = light ? `rgba(250,248,240,${0.18 + random() * 0.3})` : `rgba(38,36,34,${0.25 + random() * 0.4})`;
        const size = 0.6 + random() * (light ? 1.2 : 1.8);
        ctx.fillRect(random() * 256, random() * 256, size, size * (0.6 + random() * 0.8));
      }
      for (let i = 0; i < 9; i++) {
        ctx.fillStyle = random() < 0.5 ? '#1e1c1a14' : '#fffaf00c';
        const x = random() * 256;
        const y = random() * 256;
        const rx = 14 + random() * 40;
        const ry = 8 + random() * 22;
        const turn = random() * Math.PI;
        // Drawn at every wrap so the patch carries across the tile's seams.
        for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) {
          ctx.beginPath();
          ctx.ellipse(x + dx, y + dy, rx, ry, turn, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    if (kind === 'litter') {
      // A forest floor: fallen leaves, brown, olive, dark and pale, and twigs among them. Each is drawn again
      // wherever it crosses the tile's edge, so the floor repeats without seams.
      const shades = ['74,60,42', '128,94,58', '118,124,72', '236,226,196', '52,46,36', '160,128,76'];
      const wrapped = (x: number, y: number, reach: number, draw: (x: number, y: number) => void) => {
        for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) {
          if (x + dx > -reach && x + dx < 256 + reach && y + dy > -reach && y + dy < 256 + reach) draw(x + dx, y + dy);
        }
      };
      for (let i = 0; i < 4200; i++) {
        const x = random() * 256;
        const y = random() * 256;
        const rx = 2.4 + random() * 3.8;
        const ry = rx * (0.38 + random() * 0.3);
        const turn = random() * Math.PI;
        ctx.fillStyle = `rgba(${shades[Math.floor(random() * shades.length)]},${0.32 + random() * 0.4})`;
        wrapped(x, y, rx, (px, py) => {
          ctx.beginPath();
          ctx.ellipse(px, py, rx, ry, turn, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      ctx.lineCap = 'round';
      for (let i = 0; i < 260; i++) {
        const x = random() * 256;
        const y = random() * 256;
        const length = 5 + random() * 14;
        const turn = random() * Math.PI;
        const ex = Math.cos(turn) * length;
        const ey = Math.sin(turn) * length;
        ctx.strokeStyle = `rgba(70,54,38,${0.4 + random() * 0.3})`;
        ctx.lineWidth = 0.7 + random() * 0.8;
        wrapped(x, y, length, (px, py) => {
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + ex, py + ey);
          ctx.stroke();
        });
      }
    }
    if (kind === 'sand') {
      for (let i = 0; i < 6700; i++) {
        ctx.fillStyle = random() < 0.6 ? '#624e3576' : '#fffde1a3';
        const size = 0.5 + 2.1 * random() ** 4;
        ctx.fillRect(random() * 256, random() * 256, size, size * 0.72);
      }
      for (let row = 0; row < 26; row++) {
        for (let column = 0; column < 256; column += 2) {
          const y = row * 10 + Math.sin(column * Math.PI / 128 + row * 0.63) * 2.3;
          ctx.fillStyle = '#80776132';
          ctx.fillRect(column, y, 2, 0.7);
          ctx.fillStyle = '#fff5da40';
          ctx.fillRect(column, y + 0.9, 2, 1);
        }
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    if (kind === 'asphalt') texture.repeat.setScalar(1.85);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    this.textures.add(texture);
    this.textureCache.set(kind, texture);
    return texture;
  }

  private signAtlas(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 2048;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('The browser could not paint the ghat signs.');
    const shopSigns = [
      ['KASHI CHAI', 'KULHAD CHAI  /  MASALA  /  FRESH EVERY MORNING'],
      ['RIVER VIEW', 'GUEST HOUSE  /  ROOMS ABOVE THE GANGA'],
      ['THE GHAT CAFE', 'COFFEE  /  BREAKFAST  /  SLOW MORNINGS'],
      ['FLOWERS & DIYAS', 'MARIGOLDS  /  LEAF BOWLS  /  HANDMADE'],
      ['BANARAS BOOKS', 'POETRY  /  STORIES  /  OLD POSTCARDS'],
      ['LASSI CORNER', 'FRESH CURD  /  CLAY CUPS'],
      ['A QUIET PLACE', 'PLEASE RESPECT THE RITES AND THE PEOPLE HERE'],
      ['NORTH ALONG THE GANGA', 'CITY TO YOUR LEFT  /  RIVER TO YOUR RIGHT'],
      ['BOAT RIDES', 'A BOATMAN IS WAITING  /  APPROACH THE WATER'],
      ['SUBAH-E-BANARAS', 'THE MORNING BELONGS TO EVERYONE'],
      ['KASHI', '\u0915\u093e\u0936\u0940  /  \u092c\u0928\u093e\u0930\u0938'],
      ['CHAI', '\u091a\u093e\u092f  /  A LITTLE PAUSE BY THE RIVER'],
      ['ALAKNANDA', 'VARANASI  /  GANGA RIVER CRUISE'],
      ['MOTOR BOAT', 'BOARD HERE  /  EXPLORE THE GANGA'],
      ['ROWING BOAT', 'OARS, WATER AND YOUR OWN PACE'],
      ['SANDBANK RIDES', 'HORSES & CAMELS  /  WALK CLOSER TO MEET THEM'],
    ];
    const labels = [
      ...ghats.map(ghat => [ghat.name.toUpperCase(), `${String(ghat.index + 1).padStart(2, '0')}  /  84     ${ghat.district.toUpperCase()}`]),
      ...shopSigns,
    ];
    labels.forEach(([title, subtitle], i) => {
      const x = (i % 4) * 512;
      const y = Math.floor(i / 4) * 80;
      ctx.fillStyle = i < 84 ? '#e9dbc0' : i === 90 ? '#7d796c' : '#345b58';
      ctx.fillRect(x, y, 512, 80);
      ctx.strokeStyle = i < 84 ? '#c1ab82' : '#cbb887';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 5, y + 5, 502, 70);
      ctx.textAlign = 'center';
      ctx.fillStyle = i < 84 ? '#5b4332' : '#fff0ce';
      let size = 28;
      ctx.font = `600 ${size}px Georgia, serif`;
      while (ctx.measureText(title).width > 474) {
        size--;
        ctx.font = `600 ${size}px Georgia, serif`;
      }
      ctx.fillText(title, x + 256, y + 37);
      ctx.font = '11px Segoe UI, sans-serif';
      ctx.fillText(subtitle, x + 256, y + 60);
    });
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    this.textures.add(texture);
    return texture;
  }

  signGeometry(index: number, width: number, height: number): THREE.BufferGeometry {
    const geometry = new THREE.PlaneGeometry(width, height);
    const uv = geometry.attributes.uv;
    const x = index % 4 * 512 + 2;
    const y = Math.floor(index / 4) * 80 + 2;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (x + uv.getX(i) * 508) / 2048, 1 - (y + (1 - uv.getY(i)) * 76) / 2048);
    }
    return geometry;
  }

  dispose(): void {
    this.disposed = true;
    this.geometries.forEach(geometry => geometry.dispose());
    this.materials.forEach(material => material.dispose());
    this.textures.forEach(texture => texture.dispose());
  }
}

/**
 * Every part a batch was given for one material: the geometry and the matrix
 * that moves it into place. Nothing is copied until the batch finishes, when
 * each mesh is written once, straight into arrays of exactly its size. Copying
 * each part into a geometry of its own and merging the copies afterwards cost
 * a riverfront most of its build time, and growing arrays part by part cost
 * nearly as much again in fresh memory.
 */
class BatchRun {
  readonly sources: THREE.BufferGeometry[] = [];
  /** Sixteen numbers a part, column-major like `Matrix4.elements`. */
  readonly matrices: number[] = [];

  constructor(readonly material: THREE.Material) {}

  add(source: THREE.BufferGeometry, matrix: THREE.Matrix4): void {
    this.sources.push(source);
    const e = matrix.elements;
    this.matrices.push(e[0], e[1], e[2], e[3], e[4], e[5], e[6], e[7], e[8], e[9], e[10], e[11], e[12], e[13], e[14], e[15]);
  }
}

const partMatrix = new THREE.Matrix4();
const partNormalMatrix = new THREE.Matrix3();
const colorByte = (value: number) => Math.round(THREE.MathUtils.clamp(value, 0, 1) * 255);

export class GeometryBatch {
  private runs = new Map<THREE.Material, BatchRun>();
  private transform = new THREE.Object3D();
  private lineMatrix = new THREE.Matrix4();
  private lineRotation = new THREE.Quaternion();
  private lineVector = new THREE.Vector3();
  private lineCenter = new THREE.Vector3();
  private lineScale = new THREE.Vector3();

  constructor(readonly assets: WorldAssets) {}

  add(
    source: THREE.BufferGeometry, material: THREE.Material,
    x: number, y: number, z: number, sx = 1, sy = sx, sz = sx, ry = 0, rx = 0, rz = 0,
  ): void {
    this.transform.position.set(x, y, z);
    this.transform.rotation.set(rx, ry, rz);
    this.transform.scale.set(sx, sy, sz);
    this.transform.updateMatrix();
    this.record(source, material, this.transform.matrix);
  }

  box(material: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0, rz = 0): void {
    this.add(this.assets.box, material, x, y, z, w, h, d, ry, 0, rz);
  }

  /** Shear along X so adjacent sections of a winding deck meet without cracks. */
  strip(material: THREE.Material, from: number, to: number, z0: number, z1: number, y: number, height: number, width: number) {
    this.lineMatrix.set(to - from, 0, 0, (from + to) / 2,
      0, height, 0, y, z1 - z0, 0, width, (z0 + z1) / 2, 0, 0, 0, 1);
    this.record(this.assets.box, material, this.lineMatrix);
  }

  /** A rectangular member with its ends on two arbitrary joints. */
  beam(material: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, height: number, width: number) {
    const d = this.lineVector.subVectors(b, a);
    this.box(material, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2,
      d.length(), height, width, -Math.atan2(d.z, d.x), Math.atan2(d.y, Math.hypot(d.x, d.z)));
  }

  ball(material: THREE.Material, x: number, y: number, z: number, sx: number, sy = sx, sz = sx): void {
    this.add(this.assets.sphere, material, x, y, z, sx, sy, sz);
  }

  cylinder(material: THREE.Material, x: number, y: number, z: number, radius: number, height: number, rz = 0): void {
    this.add(this.assets.cylinder, material, x, y, z, radius, height, radius, 0, 0, rz);
  }

  line(material: THREE.Material, from: THREE.Vector3, to: THREE.Vector3, radius = 0.025): void {
    const vector = this.lineVector.subVectors(to, from);
    this.lineScale.set(radius, vector.length(), radius);
    this.lineRotation.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, vector.normalize());
    this.lineCenter.addVectors(from, to).multiplyScalar(0.5);
    this.record(this.assets.cylinder, material, this.lineMatrix.compose(this.lineCenter, this.lineRotation, this.lineScale));
  }

  sign(index: number, x: number, y: number, z: number, width: number, height: number, ry = 0): void {
    this.box(this.assets.material('#70513b', 'wood'), x, y, z, width + 0.06, height + 0.06, 0.09, ry);
    const geometry = this.assets.signGeometry(index, width, height);
    this.add(geometry, this.assets.signMaterial, x + Math.sin(ry) * 0.051, y, z + Math.cos(ry) * 0.051, 1, 1, 1, ry);
    geometry.dispose();
  }

  slab(material: THREE.Material, x1: number, x2: number, shift: number, startZ: number, endZ: number, top: number, bottom = -0.45): void {
    // The shore shifts in X towards the box's negative-Z face.
    this.lineMatrix.set(x2 - x1, 0, -shift, (x1 + x2 + shift) / 2,
      0, top - bottom, 0, (top + bottom) / 2,
      0, 0, startZ - endZ, (startZ + endZ) / 2, 0, 0, 0, 1);
    this.record(this.assets.box, material, this.lineMatrix);
  }

  finish(parent: THREE.Object3D, castShadow = true): THREE.Mesh<THREE.BufferGeometry, THREE.Material>[] {
    const meshes: THREE.Mesh<THREE.BufferGeometry, THREE.Material>[] = [];
    const merged = new Map<THREE.Material, BatchRun[]>();
    for (const run of this.runs.values()) {
      const target = this.assets.baker.resolve(run.material) ?? run.material;
      const list = merged.get(target);
      if (list) list.push(run);
      else merged.set(target, [run]);
    }
    for (const [material, runs] of merged) {
      const geometry = assemble(runs, material);
      this.assets.own(geometry);
      geometry.userData.batchOwner = parent.uuid;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      parent.add(mesh);
      meshes.push(mesh);
    }
    this.runs.clear();
    return meshes;
  }

  private record(source: THREE.BufferGeometry, material: THREE.Material, matrix: THREE.Matrix4): void {
    let run = this.runs.get(material);
    if (!run) {
      run = new BatchRun(material);
      this.runs.set(material, run);
    }
    run.add(source, matrix);
  }
}

/** An attribute's values as a flat array `size` wide: its own array when that is plain, otherwise a copy. */
function flat(attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, size: number): ArrayLike<number> {
  if (attribute instanceof THREE.BufferAttribute && !attribute.normalized && attribute.itemSize === size) return attribute.array;
  const values = new Float32Array(attribute.count * size);
  for (let i = 0; i < attribute.count; i++) {
    for (let c = 0; c < size && c < attribute.itemSize; c++) values[i * size + c] = attribute.getComponent(i, c);
  }
  return values;
}

/**
 * Writes every part drawn with `material` into one geometry. A material that
 * bakes keeps only what its shader reads - position, normal, a byte colour per
 * vertex and, if it samples a texture, uv - and parts drawn with a palette
 * colour carry that colour in their vertices.
 */
function assemble(runs: readonly BatchRun[], material: THREE.Material): THREE.BufferGeometry {
  const baked = material.userData.baked === true;
  let vertices = 0;
  let indices = 0;
  let indexed = false;
  let normals = baked;
  let uvs = baked && usesUv(material);
  let colorSize = 0;
  const extraSizes = new Map<string, number>();
  for (const run of runs) {
    for (const source of run.sources) {
      const count = source.getAttribute('position').count;
      vertices += count;
      indices += source.index ? source.index.count : count;
      indexed ||= source.index !== null;
      if (baked) continue;
      normals ||= !!source.getAttribute('normal');
      uvs ||= !!source.getAttribute('uv');
      const color = source.getAttribute('color');
      if (color && !colorSize) colorSize = color.itemSize;
      for (const name of Object.keys(source.attributes)) {
        if (name !== 'position' && name !== 'normal' && name !== 'uv' && name !== 'color' && !extraSizes.has(name)) {
          extraSizes.set(name, source.getAttribute(name).itemSize);
        }
      }
    }
  }

  const positions = new Float32Array(vertices * 3);
  const normalData = normals ? new Float32Array(vertices * 3) : null;
  const uvData = uvs ? new Float32Array(vertices * 2) : null;
  const bytes = baked ? new Uint8Array(vertices * 4) : null;
  // The same bytes four at a time, so a painted part's colour is one native fill.
  const words = bytes ? new Uint32Array(bytes.buffer) : null;
  const colors = colorSize ? new Float32Array(vertices * colorSize).fill(1) : null;
  const extras = [...extraSizes].map(([name, size]) => ({ name, size, data: new Float32Array(vertices * size) }));
  const index = indexed ? (vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices)) : null;
  const bounds = new Float64Array([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
  let start = 0;
  let indexAt = 0;

  for (const run of runs) {
    const tiled = run.material.userData.tiled === true;
    // A palette colour is painted into the vertices of the shared baked material.
    const paint = bytes && run.material !== material ? (run.material as THREE.MeshStandardMaterial).color : null;
    const word = paint ? packColor(colorByte(paint.r), colorByte(paint.g), colorByte(paint.b)) : WHITE;
    for (let part = 0; part < run.sources.length; part++) {
      let source = run.sources[part];
      const matrix = partMatrix.fromArray(run.matrices, part * 16);
      let placed: THREE.BufferGeometry | null = null;
      if (normalData && !source.getAttribute('normal')) {
        // Rare: a part without normals among parts with them gets its own, worked out where it stands.
        placed = copyGeometry(source).applyMatrix4(matrix);
        placed.computeVertexNormals();
        source = placed;
        matrix.identity();
      }
      const e = matrix.elements;
      const position = source.getAttribute('position');
      const count = position.count;
      placePoints(flat(position, 3), count, e, positions, start, bounds);

      const normal = source.getAttribute('normal');
      if (normalData && normal) {
        placeDirections(flat(normal, 3), count, partNormalMatrix.getNormalMatrix(matrix).elements, normalData, start);
      }

      if (uvData) {
        const uv = source.getAttribute('uv');
        if (tiled && normalData) tileCoordinates(positions, normalData, uvData, start, count);
        else if (uv) uvData.set(flat(uv, 2), start * 2);
      }

      const color = source.getAttribute('color');
      if (words && bytes) {
        if (paint || !color) words.fill(word, start, start + count);
        else {
          for (let i = 0, o = start * 4; i < count; i++, o += 4) {
            bytes[o] = colorByte(color.getX(i));
            bytes[o + 1] = colorByte(color.getY(i));
            bytes[o + 2] = colorByte(color.getZ(i));
            bytes[o + 3] = color.itemSize > 3 ? colorByte(color.getW(i)) : 255;
          }
        }
      } else if (colors && color) {
        for (let i = 0, o = start * colorSize; i < count; i++, o += colorSize) {
          for (let c = 0; c < colorSize && c < color.itemSize; c++) colors[o + c] = color.getComponent(i, c);
        }
      }

      for (const extra of extras) {
        const attribute = source.getAttribute(extra.name);
        if (!attribute) continue;
        const { size, data } = extra;
        for (let i = 0, o = start * size; i < count; i++, o += size) {
          for (let c = 0; c < size && c < attribute.itemSize; c++) data[o + c] = attribute.getComponent(i, c);
        }
        if (extra.name !== 'tangent') continue;
        for (let o = start * size, end = (start + count) * size; o < end; o += size) {
          const x = data[o];
          const y = data[o + 1];
          const z = data[o + 2];
          const tx = e[0] * x + e[4] * y + e[8] * z;
          const ty = e[1] * x + e[5] * y + e[9] * z;
          const tz = e[2] * x + e[6] * y + e[10] * z;
          const scale = 1 / (Math.sqrt(tx * tx + ty * ty + tz * tz) || 1);
          data[o] = tx * scale;
          data[o + 1] = ty * scale;
          data[o + 2] = tz * scale;
        }
      }

      if (index) {
        const order = source.index;
        if (order) {
          offsetIndices(order.array, order.count, start, index, indexAt);
          indexAt += order.count;
        } else {
          countIndices(count, start, index, indexAt);
          indexAt += count;
        }
      }
      placed?.dispose();
      start += count;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  if (normalData) geometry.setAttribute('normal', new THREE.BufferAttribute(normalData, 3));
  if (uvData) geometry.setAttribute('uv', new THREE.BufferAttribute(uvData, 2));
  if (bytes) geometry.setAttribute('color', new THREE.BufferAttribute(bytes, 4, true));
  else if (colors) geometry.setAttribute('color', new THREE.BufferAttribute(colors, colorSize));
  for (const { name, size, data } of extras) geometry.setAttribute(name, new THREE.BufferAttribute(data, size));
  if (index) geometry.setIndex(new THREE.BufferAttribute(index, 1));

  // The bounds come almost free here; left to three.js they cost each new mesh a slow walk on its first frame.
  if (vertices > 0) {
    const box = new THREE.Box3(new THREE.Vector3(bounds[0], bounds[1], bounds[2]), new THREE.Vector3(bounds[3], bounds[4], bounds[5]));
    const center = box.getCenter(new THREE.Vector3());
    geometry.boundingBox = box;
    geometry.boundingSphere = new THREE.Sphere(center, Math.sqrt(farthest(positions, center.x, center.y, center.z)));
  }
  return geometry;
}

// The hot loops of `assemble` live in small functions of their own: called once
// a part, each settles on the one array type it sees and is optimised early,
// where one long function running a few times a riverfront never is.

const LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
const packColor = (r: number, g: number, b: number) =>
  (LITTLE_ENDIAN ? (255 << 24 | b << 16 | g << 8 | r) : (r << 24 | g << 16 | b << 8 | 255)) >>> 0;
const WHITE = packColor(255, 255, 255);

/** Writes `count` points moved by `e` from vertex `start` of `out`, widening `bounds` (min x y z, max x y z) to take them in. */
function placePoints(from: ArrayLike<number>, count: number, e: readonly number[], out: Float32Array, start: number, bounds: Float64Array): void {
  const e0 = e[0], e1 = e[1], e2 = e[2], e4 = e[4], e5 = e[5], e6 = e[6];
  const e8 = e[8], e9 = e[9], e10 = e[10], e12 = e[12], e13 = e[13], e14 = e[14];
  let minX = bounds[0], minY = bounds[1], minZ = bounds[2];
  let maxX = bounds[3], maxY = bounds[4], maxZ = bounds[5];
  for (let i = 0, o = start * 3, end = count * 3; i < end; i += 3, o += 3) {
    const x = from[i];
    const y = from[i + 1];
    const z = from[i + 2];
    // Rounded as the array will store them, so the bounds are exactly the ones three.js would find.
    const px = Math.fround(e0 * x + e4 * y + e8 * z + e12);
    const py = Math.fround(e1 * x + e5 * y + e9 * z + e13);
    const pz = Math.fround(e2 * x + e6 * y + e10 * z + e14);
    out[o] = px;
    out[o + 1] = py;
    out[o + 2] = pz;
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
    if (pz < minZ) minZ = pz;
    if (pz > maxZ) maxZ = pz;
  }
  bounds[0] = minX;
  bounds[1] = minY;
  bounds[2] = minZ;
  bounds[3] = maxX;
  bounds[4] = maxY;
  bounds[5] = maxZ;
}

/** Turns `count` directions by the normal matrix `m` and writes them, unit length, from vertex `start` of `out`. */
function placeDirections(from: ArrayLike<number>, count: number, m: readonly number[], out: Float32Array, start: number): void {
  const m0 = m[0], m1 = m[1], m2 = m[2], m3 = m[3], m4 = m[4], m5 = m[5], m6 = m[6], m7 = m[7], m8 = m[8];
  for (let i = 0, o = start * 3, end = count * 3; i < end; i += 3, o += 3) {
    const x = from[i];
    const y = from[i + 1];
    const z = from[i + 2];
    const nx = m0 * x + m3 * y + m6 * z;
    const ny = m1 * x + m4 * y + m7 * z;
    const nz = m2 * x + m5 * y + m8 * z;
    const scale = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
    out[o] = nx * scale;
    out[o + 1] = ny * scale;
    out[o + 2] = nz * scale;
  }
}

/** Tiled surfaces take their texture from where they stand, so neighbouring parts run on without a seam. */
function tileCoordinates(positions: Float32Array, normals: Float32Array, out: Float32Array, start: number, count: number): void {
  for (let i = start, end = start + count; i < end; i++) {
    const nx = Math.abs(normals[i * 3]);
    const ny = Math.abs(normals[i * 3 + 1]);
    out[i * 2] = (nx > 0.5 ? positions[i * 3 + 2] : positions[i * 3]) / 3.4;
    out[i * 2 + 1] = (ny > 0.5 ? positions[i * 3 + 2] : positions[i * 3 + 1]) / 3.4;
  }
}

function offsetIndices(from: ArrayLike<number>, count: number, shift: number, out: Uint16Array | Uint32Array, at: number): void {
  for (let i = 0; i < count; i++) out[at + i] = from[i] + shift;
}

function countIndices(count: number, shift: number, out: Uint16Array | Uint32Array, at: number): void {
  for (let i = 0; i < count; i++) out[at + i] = shift + i;
}

/** The squared distance from (x, y, z) to the farthest of `positions`. */
function farthest(positions: Float32Array, x: number, y: number, z: number): number {
  let most = 0;
  for (let o = 0; o < positions.length; o += 3) {
    const dx = positions[o] - x;
    const dy = positions[o + 1] - y;
    const dz = positions[o + 2] - z;
    const distance = dx * dx + dy * dy + dz * dz;
    if (distance > most) most = distance;
  }
  return most;
}

/** Keep the weave at the same scale on a jacket, a narrow placket and a sleeve.
 * Measure along the folds rather than stretching one texture over each piece. */
export function clothPanel(profile: THREE.Vector2[], segments: number, start = 0, arc = Math.PI * 2) {
  const shape = new THREE.LatheGeometry(profile, segments, start, arc);
  const { uv } = shape.attributes;
  const tile = 0.22;
  const turns = Math.max(1, Math.round(Math.max(...profile.map(p => p.x)) * 2 * Math.PI / tile));
  let along = 0;
  for (let j = 0; j < profile.length; j++) {
    if (j) along += profile[j].distanceTo(profile[j - 1]);
    for (let i = 0; i <= segments; i++)
      uv.setXY(i * profile.length + j, (start + arc * i / segments) * turns / (2 * Math.PI), along / tile);
  }
  return shape;
}

/** Pull the sleeve cap into the shoulder seam, independently of the arm's IK pivot. */
export function upperSleeve(side: number, rows: number[][]) {
  const shape = clothPanel(rows.map(([r, y]) => new THREE.Vector2(r, y)), 32, -Math.PI);
  const { position } = shape.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const cap = THREE.MathUtils.smoothstep(y, -0.093, 0.037);
    const wrinkle = Math.sin(126 * y + 52 * x * side + 21 * z) * Math.sin(54 * y - 41 * z);
    const ease = 1 + 0.065 * wrinkle * THREE.MathUtils.smoothstep(y, -0.158, -0.12) * (1 - cap);
    position.setXYZ(i, x * ease - side * (0.011 * THREE.MathUtils.smoothstep(y, -0.15, -0.069) + 0.034 * cap),
      y - cap * (0.002 + 0.31 * side * x), z * ease * (1 + 0.23 * cap));
  }
  shape.computeVertexNormals();
  return shape;
}

export function mergeRigidMeshes(root: THREE.Group, geometries: Set<THREE.BufferGeometry>, baker?: ColorBaker): void {
  const groups: THREE.Group[] = [];
  root.traverse(item => { if (item instanceof THREE.Group) groups.push(item); });
  for (const group of groups) {
    // Batch within each joint, retaining the shared vertices of hair and cloth.
    const byMaterial = new Map<THREE.Material, BatchRun[]>();
    for (const child of [...group.children]) {
      if (!(child instanceof THREE.Mesh) || Array.isArray(child.material)) continue;
      child.updateMatrix();
      const target = baker?.resolve(child.material) ?? child.material;
      const parts = byMaterial.get(target) ?? [];
      let run = parts.at(-1);
      if (!run || run.material !== child.material) {
        run = new BatchRun(child.material);
        parts.push(run);
        byMaterial.set(target, parts);
      }
      run.add(child.geometry, child.matrix);
      group.remove(child);
    }
    for (const [material, parts] of byMaterial) {
      const geometry = assemble(parts, material);
      geometries.add(geometry);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
}
