import * as THREE from 'three';

// Sample the gust and the lag down each lock at the film (or simulation)
// cursor. Seeking back to a line also restores its hair pose.
export class HairWind {
  readonly flow = new THREE.Vector4(0, 0, 0, 0);

  sample(time: number, still: boolean, speed = 0, turn = 0) {
    if (still) {
      this.flow.set(0, 0, 0, 0);
      return;
    }
    const breeze = 0.46 + 0.24 * Math.sin(1.69 * time) + 0.12 * Math.cos(3.82 * time);
    const pressure = Math.min(1, speed * speed / 24);
    this.flow.set(time, breeze + pressure, pressure, turn);
  }
}

// Fade individual fibres before they become subpixel stripes in wider shots.
export function combHair(material: THREE.MeshStandardMaterial, wind: HairWind) {
  material.userData.bakeClass = 'hair';
  material.onBeforeCompile = shader => {
    shader.uniforms.hairFlow = { value: wind.flow };
    const strands = 'varying vec2 vStrand;\n';
    shader.vertexShader = strands + 'uniform vec4 hairFlow;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vStrand = vec2(uv.x, abs(uv.y));
      float tip = max(0.0, -uv.y);
      float reach = smoothstep(0.07, 0.39, -position.y);
      float bend = tip * tip * (1.0 + reach * 4.2);
      float phase = hairFlow.x * 4.8 - tip * 2.6 + position.x * 18.0 + position.z * 8.0;
      float flutter = hairFlow.y * (sin(phase) + 0.37 * sin(phase * 2.3 + 31.0 * position.y));
      transformed.x += bend * (0.0057 * flutter - 0.008 * hairFlow.w);
      transformed.y += bend * (0.0045 * hairFlow.y * sin(phase + 1.4) + 0.007 * hairFlow.z);
      float sheltered = smoothstep(0.06, 0.16, position.z) * reach;
      transformed.z -= bend * ((0.004 + reach * 0.014) * hairFlow.z + 0.0026 * flutter) * (1.0 - 0.86 * sheltered);`);
    shader.fragmentShader = strands + shader.fragmentShader
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        float comb = 6.2831853 * 44.0 * vStrand.x;
        float broad = comb + 0.41 * sin(comb - 3.0 * vStrand.y);
        float fine = 4.0 * comb + 1.2 * sin(comb + 5.0 * vStrand.y);
        float fibre = 0.23 * sin(broad) * (1.0 - smoothstep(0.85, 2.7, fwidth(broad)))
          + 0.22 * sin(fine) * (1.0 - smoothstep(0.85, 2.7, fwidth(fine)));
        float root = smoothstep(0.0, 0.33, vStrand.y);
        diffuseColor.rgb *= 0.82 + 0.21 * root + fibre * (0.38 + 0.62 * root);`)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor - 0.19 * fibre, 0.52, 0.94);`);
  };
}

// Comb the crown from the hairline back to the part. The same scalp fits the
// three heads; the shorter cut has more lift and a lower, uneven fringe.
export function hairCap(short = false) {
  // Start with an open hemisphere: the hairline needs a full ring, not a
  // sphere's collapsed pole with a triangle missing from every other edge.
  const cap = new THREE.SphereGeometry(1, 112, 26, 0, 2 * Math.PI, 0, Math.PI / 2);
  const { position, uv } = cap.attributes;
  const { sin, cos } = Math;
  for (let i = 0; i < position.count; i++) {
    const a = (uv.getX(i) - 0.25) * 2 * Math.PI, v = uv.getY(i);
    const front = cos(a);
    const edge = -0.117 + 0.106 * THREE.MathUtils.smoothstep(front, -0.8, 0)
      + (short ? 0.086 : 0.112) * THREE.MathUtils.smoothstep(front, 0.24, 0.81)
      + 0.0035 * sin(7 * a) + 0.001 * sin(13 * a);
    const phi = Math.acos((edge - 0.018) / 0.194) * (1 - v);
    const part = a + v * (short ? -0.57 : 0.74 * sin(a - 0.2)) + 0.04 * sin(5 * a + 4 * v);
    const lift = short ? 0.0024 : 0.0015;
    const wave = lift * (sin(13 * a + 2 * v) + 0.48 * cos(21 * a - 5 * v));
    const rim = 0.78 + 0.22 * THREE.MathUtils.smoothstep(v, 0, 0.14);
    const radius = (0.15 + wave) * sin(phi) * rim;
    position.setXYZ(i, radius * sin(part) - (short ? 0.017 : 0) * v,
      0.018 + (0.194 + (wave + (short ? 0.014 * front : 0)) * (1 - v)) * cos(phi),
      (radius + 0.012 * sin(phi) * rim) * cos(part) - 0.015 - 0.024 * v);
  }
  cap.computeVertexNormals();
  return cap;
}

export function hairLock(radius: number, ...path: [number, number, number][]) {
  // Round the guide polygon before sweeping the lock. Interpolating every
  // corner directly gives the waves hard ridges when backlit.
  const guide = path.map(p => new THREE.Vector3(...p));
  const points = [guide[0]];
  for (let i = 1; i < guide.length; i++) {
    const a = guide[i - 1], b = guide[i];
    points.push(a.clone().lerp(b, 0.24), b.clone().lerp(a, 0.24));
  }
  points.push(guide[guide.length - 1]);
  const curve = new THREE.CatmullRomCurve3(points);
  const fine = radius < 0.004;
  const steps = path.length * (fine ? 3 : 4), sides = fine ? 4 : radius < 0.008 ? 6 : 8;
  const lock = new THREE.TubeGeometry(curve, steps, radius, sides);
  const { position, normal, uv } = lock.attributes;
  const n = new THREE.Vector3(), outward = new THREE.Vector3(), depth = new THREE.Vector3();
  // A whole number of strokes around each cross section keeps the seam invisible.
  const strokes = Math.max(1, Math.round(radius / 0.0035));
  const phase = guide[1].x * 39 + guide[1].z * 27;
  const slope = radius / curve.getLength();
  for (let i = 0; i < position.count; i++) {
    const row = Math.floor(i / (sides + 1));
    const t = row / steps;
    const taper = radius * (0.47 * (1 - t) ** 4 + 0.995 * t ** 3);
    n.fromBufferAttribute(normal, i);
    if (i % (sides + 1) === 0) {
      outward.fromBufferAttribute(position, i).addScaledVector(n, -radius);
      outward.y = Math.max(0, outward.y);
      outward.normalize();
      depth.copy(outward).projectOnPlane(lock.tangents[row]).normalize();
    }
    // Flatten broad locks against the crown; individual flyaways stay round.
    const squash = radius > 0.009 ? 0.36 * n.dot(depth) : 0;
    const inset = (radius - taper) * squash;
    position.setXYZ(i, position.getX(i) - taper * n.x - inset * depth.x,
      position.getY(i) - taper * n.y - inset * depth.y, position.getZ(i) - taper * n.z - inset * depth.z);
    n.addScaledVector(depth, squash / 0.64)
      .addScaledVector(lock.tangents[row], slope * (2.985 * t * t - 1.88 * (1 - t) ** 3))
      .lerp(outward, (fine ? 0.33 : 0.45) * (1 - t ** 3)).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
    // Negative V identifies a free strand; keep the scalp's positive V fixed.
    uv.setXY(i, (uv.getY(i) * strokes + phase) / 44, -t);
  }
  return lock;
}

/** The muscles run from behind the ears to the collar. Bake the soft shade
 * below the jaw into the profile, including when dynamic shadows are off. */
export function neckProfile(shoulders: THREE.Vector2[] = []) {
  const base = shoulders.length ? [[0.073, 0.474], [0.062, 0.484]] : [[0.071, 0.469]];
  const neck = new THREE.LatheGeometry([...shoulders, ...[...base, [0.054, 0.496], [0.047, 0.514],
    [0.045, 0.53], [0.046, 0.548], [0.05, 0.575], [0.062, 0.616]]
    .map(([r, y]) => new THREE.Vector2(r, y))], 48);
  const p = neck.attributes.position;
  const colors = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const u = THREE.MathUtils.smoothstep(y, 0.49, 0.592);
    const angle = Math.abs(Math.atan2(x, z));
    const flare = shoulders.length ? 1 - THREE.MathUtils.smoothstep(y, 0.466, 0.501) : 0;
    const band = (1 - flare) * Math.exp(-(((angle - 0.54 - 1.42 * u) / 0.28) ** 2));
    const ridge = flare * Math.max(0, Math.cos(angle)) * Math.exp(-(((y - 0.422 - 0.16 * Math.abs(x)) / 0.011) ** 2));
    const tone = (0.92 + 0.12 * band + 0.16 * ridge) * (1 - 0.68 * THREE.MathUtils.smoothstep(y + z * 0.26, 0.495, 0.565));
    colors.setXYZ(i, tone, tone * 0.95, tone * 0.92);
    p.setXYZ(i, x * (1 + 0.063 * band - 0.028 * flare), y,
      z * (1.07 + 0.054 * band - 0.39 * flare) - 0.006 * u + 0.002 * ridge);
  }
  neck.setAttribute('color', colors);
  neck.computeVertexNormals();
  return neck;
}

// Concentrate the grid on the facial features and put its seam at the back.
function skinLongitude(u: number) {
  const angle = (u - 0.5) * 2 * Math.PI;
  return angle - 0.34 * Math.sin(angle);
}

function faceShape(adi: boolean, illustrated: boolean) {
  const shape = new THREE.SphereGeometry(1, 96, 88);
  const { position, uv } = shape.attributes;
  const { smoothstep, lerp } = THREE.MathUtils;
  for (let i = 0; i < position.count; i++) {
    const longitude = skinLongitude(uv.getX(i)), v = (uv.getY(i) - 0.5) * Math.PI;
    const latitude = v - 0.1 * Math.sin(2 * v) - 0.04 * Math.cos(v);
    const front = Math.cos(longitude) * Math.cos(latitude);
    const side = Math.sin(longitude) * Math.cos(latitude);
    const y = Math.sin(latitude) * 186 + 9;
    const jaw = smoothstep(-y, 32, 144);
    const angle = Math.exp(-(((y + 105) / 36) ** 2));
    const hinge = smoothstep(Math.abs(side), 0.75, 0.97) * Math.exp(-(((y + 48) / 40) ** 2));
    const x = side * (132 - (adi ? 12 : 22) * jaw + (adi ? 13 : 5) * angle + 3 * hinge);
    // Under the chin the jaw turns back towards the ears rather than rounding
    // off like the bottom of the cranium.
    const chin = Math.max(0, (-y - 111) / 66);
    let z = front * 134 + 49 * chin ** 3 * (2 - chin);
    if (front > 0) {
      const base = z;
      const bump = (cx: number, cy: number, w: number, h: number) =>
        Math.exp(-(((Math.abs(x) - cx) / w) ** 2 + ((y - cy) / h) ** 2));
      const arch = (Math.abs(x) - 50) / 25;
      const lid = Math.exp(-(arch ** 4)) * Math.exp(-(((y - 12 + 8 * arch ** 2 - 3 * arch) / 4) ** 2));
      const cheek = adi ? 12 : 14;
      z += 17 * bump(0, -14, adi ? 18 : 16, 45) + 18 * bump(0, -40, 18, 15) + 10 * bump(16, -47, 11, 9)
        - 5 * bump(13, -52, 6, 5) - 14 * bump(50, 3, 36, 26) + 12 * bump(50, 0, 25, 17) + 2.2 * lid
        + (adi ? 10 : 8) * bump(49, 31, 43, 17) + cheek * bump(74, -33, 41, 29) - 6 * bump(91, -79, 27, 32)
        + 2 * bump(6, -69, 5, 13) + 14 * bump(0, -84, 48, 33) + 3 * bump(9, -82, 20, 6)
        + 6 * bump(0, -98, 25, 7) - 3 * bump(0, -112, 21, 8) - 4 * bump(32, -88, 9, 8)
        + (adi ? 22 : 17) * bump(0, -136, 54, 34) - 5 * bump(103, 29, 24, 38);
      if (illustrated) {
        z += 3 * bump(50, 1, 32, 21) + 2 * bump(66, -39, 38, 33)
          - 5 * bump(0, -20, 16, 44) - 4 * bump(15, -47, 11, 9);
      }
      z = lerp(base, z, smoothstep(front, 0, 0.22));
    }
    const height = y + smoothstep(-y, 103, 177) * (26 - 40 * front) + (adi ? 6 : 10) * jaw;
    position.setXYZ(i, x / 1000, height / 1000, z / 1000);
    // Carry temple colour around the nape, not a second set of features.
    const skinX = lerp(x, Math.sign(longitude) * 127, smoothstep(-front, 0, 0.39));
    uv.setXY(i, 0.5 + skinX / 320, (y + 190) / 400);
  }
  shape.computeVertexNormals();
  return shape;
}

export class StoryFace {
  readonly mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>;
  private readonly map: THREE.CanvasTexture;
  private readonly expression = new THREE.Vector4();
  private readonly jaw = { value: 0 };

  /** Rolled helix, inner fold and soft lobe, tinted by the same skin as the neck. */
  static ear(side: number) {
    const ear = new THREE.SphereGeometry(1, 28, 18);
    const p = ear.attributes.position;
    const color = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3);
    for (let i = 0; i < p.count; i++) {
      const a = skinLongitude(ear.attributes.uv.getX(i)), y = p.getY(i);
      const latitude = Math.sqrt(1 - y * y);
      const x = side * latitude * Math.sin(a), z = latitude * Math.cos(a);
      const front = THREE.MathUtils.smoothstep(z, 0, 0.65);
      const r = Math.hypot((x - 0.2 - 0.11 * y) / 0.48, (y - 0.07) / 0.67);
      const rim = front * Math.exp(-(((r - 1.12) / 0.27) ** 2));
      const bowl = front * Math.exp(-1.9 * r * r);
      const fold = front * Math.exp(-(((x - 0.04 - 0.2 * y) / 0.17) ** 2 + ((y + 0.09) / 0.43) ** 2));
      p.setXYZ(i, side * (x * (1 + 0.055 * y) + 0.045 * y), y,
        z - 0.09 * x + 0.12 * rim - 0.16 * bowl + 0.115 * fold);
      const tone = 0.88 + 0.1 * z + 0.09 * rim - 0.54 * bowl + 0.29 * fold;
      color.setXYZ(i, tone, tone * (0.95 - 0.24 * bowl), tone * (0.93 - 0.19 * bowl));
    }
    ear.setAttribute('color', color);
    ear.computeVertexNormals();
    return ear;
  }

  constructor(character: 'Adi' | 'B2' | 'Drummer', style: 'natural' | 'illustrated' = 'natural') {
    const adi = character !== 'B2';
    const illustrated = character === 'B2' && style === 'illustrated';
    this.map = new THREE.CanvasTexture(this.paint(adi, character === 'Drummer', illustrated));
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.generateMipmaps = false;
    this.map.minFilter = THREE.LinearFilter;
    this.mesh = new THREE.Mesh(faceShape(adi, illustrated), new THREE.MeshStandardMaterial({
      map: this.map, emissive: illustrated ? '#fff4e9' : '#ffd1ae',
      emissiveIntensity: illustrated ? 0.15 : 0.061, roughness: 0.8,
    }));
    // Upload the painted skin and expression strips once. Speech, gaze and
    // blinking now move four UV offsets instead of re-uploading both faces.
    this.mesh.material.onBeforeCompile = shader => {
      shader.uniforms.expression = { value: this.expression };
      shader.uniforms.jaw = this.jaw;
      shader.vertexShader = 'uniform float jaw;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float lower = jaw * smoothstep(0.02, 0.115, position.z);
        float openJaw = lower * smoothstep(0.067, 0.128, -position.y);
        float lips = lower * (1.0 - smoothstep(0.012, 0.048, length(position.xy + vec2(0.0, 0.088))));
        transformed.x *= 1.0 - 0.1 * lips;
        transformed.y -= 0.012 * openJaw;
        transformed.z += 0.003 * lips - 0.006 * openJaw;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <map_pars_fragment>', `#include <map_pars_fragment>
          uniform vec4 expression;
          vec4 tile(vec2 p) { return texture2D(map, vec2(p.x / 640.0, 1.0 - p.y / 960.0)); }`)
        .replace('#include <map_fragment>', `
          vec2 p = vMapUv * vec2(320.0, -400.0) + vec2(-160.0, 190.0);
          vec3 skin = tile(p + vec2(160.0, 210.0)).rgb;
          float gloss = 0.0;
          if (abs(p.x) < 103.0 && p.y > -80.0 && p.y < -13.0) {
            vec4 brow = tile(p + vec2(464.0, expression.y));
            skin = mix(skin, brow.rgb, brow.a);
          }
          if (abs(p.x) < 94.0 && p.y > -26.0 && p.y < 18.0) {
            vec4 eyes = tile(p + vec2(464.0, expression.x));
            skin = mix(skin, eyes.rgb, eyes.a);
            gloss = eyes.a * (1.0 - smoothstep(7.0, 14.0, abs(p.y + 1.0)));
          } else if (abs(p.x) < 47.0 && p.y > 67.0 && p.y < 122.0) {
            vec4 mouth = tile(p + expression.zw);
            skin = mix(skin, mouth.rgb, mouth.a);
            gloss = 0.43 * mouth.a;
          }
          diffuseColor.rgb *= skin;`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.42, gloss);`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= skin;');
    };
    if (adi) this.mesh.scale.set(0.835, 0.8, 0.83);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.draw(0, 0, 0, false);
  }

  draw(seconds: number, level: number, glance: number, worried: boolean, eyelids = 0) {
    const mouth = Math.round(THREE.MathUtils.clamp(level, 0, 1) * 12);
    this.jaw.value = THREE.MathUtils.clamp(level, 0, 1);
    const blink = Math.round(Math.max(eyelids, 1 - Math.abs(seconds % 3.73 - 1.87) * 10) * 5);
    const eyes = blink ? 8 + blink : 4 + Math.round(glance * 4);
    const raise = Math.round(Math.sin(seconds * 2.3) * 1.4 - mouth * 0.16);
    const lips = mouth + (worried ? 13 : 0);
    this.expression.set(28 + eyes * 48, (worried ? 848 : 760) + raise,
      52 + lips % 3 * 104, 424 + Math.floor(lips / 3) * 60 - 88);
  }

  private paint(adi: boolean, painted: boolean, illustrated: boolean) {
    const canvas = document.createElement('canvas');
    const scale = painted ? 1.2 : 1.6;
    canvas.width = 640 * scale;
    canvas.height = 960 * scale;
    const c = canvas.getContext('2d')!;
    const origin = (x: number, y: number) => c.setTransform(scale, 0, 0, scale, x * scale, y * scale);
    origin(160, 210);
    const oval = (x: number, y: number, w: number, h: number, fill: string | CanvasGradient) => {
      c.fillStyle = fill;
      c.beginPath();
      c.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
      c.fill();
    };
    const shade = (x: number, y: number, size: number, color: string) => {
      const g = c.createRadialGradient(x, y, 0, x, y, size);
      g.addColorStop(0, color);
      g.addColorStop(1, color.slice(0, 7) + '00');
      oval(x, y, size, size, g);
    };
    const fill = (d: string, ink: string | CanvasGradient) => { c.fillStyle = ink; c.fill(new Path2D(d)); };
    c.fillStyle = illustrated ? '#bc7657' : painted ? '#144464' : adi ? '#8d5038' : '#a6644a';
    c.fillRect(-160, -210, 320, 400);
    shade(0, -9, 185, illustrated ? '#ffc799' : painted ? '#4bafd1' : adi ? '#d48d63' : '#ecaf88');
    shade(-11, -61, 87, painted ? '#7eccf48f' : '#ffdaaf4a');
    shade(0, adi ? -114 : -137, 89, '#30191496');
    shade(0, 52, 25, painted ? '#182c4595' : '#73372a77');
    shade(-3, 37, 10, painted ? '#a0d4e4' : '#ffdfbd6a');
    shade(0, 110, 20, '#48201862');
    shade(0, 132, 28, painted ? '#4da5cb77' : '#ffd49946');
    shade(0, 173, 54, '#28141172');
    if (!painted) {
      fill('M -5 31 Q -8 2 -2 -18 Q -1 8 2 30 Z', '#ffe1b53d');
      shade(0, 64, 12, '#52241b38');
      shade(-6, 64, 6, '#ffceaa42');
    }
    for (const side of [-1, 1]) {
      c.save();
      c.scale(side, 1);
      shade(111, -86, 66, '#321d186b');
      shade(79, 42, 54, painted ? '#6aaac498' : adi ? '#b2493946' : '#da5c5056');
      shade(58, -12, 51, painted ? '#172738b0' : '#572a1d80');
      shade(49, 3, 31, painted ? '#294366' : '#84442eae');
      shade(46, 11, 26, painted ? '#21344469' : '#6a352b41');
      shade(93, 89, 54, '#522b244c');
      shade(20, 31, 19, '#532e253d');
      shade(37, 88, 13, '#461f203d');
      shade(74, 27, 23, painted ? '#a4e6ff55' : '#ffdfb359');
      if (!painted) {
        shade(20, -13, 18, '#562b2043');
        shade(92, -2, 27, '#5b2b2439');
        shade(125, 37, 35, '#68312059');
        shade(58, -28, 20, '#ffd2a043');
        fill('M 14 17 Q 11 46 18 45 Q 5 45 14 17', '#48221923');
      }
      if (illustrated) {
        fill('M 6 50 Q 14 46 17 49 Q 13 52 6 50', '#74352bcd');
        fill('M 18 53 Q 25 49 20 42 Q 28 49 18 53', '#a14735a3');
        fill('M 49 26 Q 72 24 92 14 Q 81 29 49 26', '#fff0c968');
        shade(73, 40, 37, '#f0655759');
        for (const [x, y] of [[39, 34], [52, 29], [61, 38], [77, 31], [86, 39]]) {
          oval(x, y + side * 2, 1.2, 0.97, '#924a3654');
        }
      } else {
        fill('M 6 51 C 9 49 17 46 20 50 Q 16 54 6 51', '#321b19d9');
        fill('M 18 54 C 28 50 24 44 21 41 Q 30 49 18 54', '#421c1875');
        fill('M 23 50 Q 36 61 39 82 Q 34 61 23 54', '#672a1f18');
        fill('M 26 7 Q 45 23 71 12 Q 49 27 26 7', '#54262150');
        fill('M 28 13 Q 45 25 70 17 Q 48 27 28 13', '#f9cc9942');
        for (let i = 0; i < 65; i++) {
          const dx = Math.sin(i * 74.4 + side), dy = Math.cos(i * 42.9 + side);
          oval(62 + dx * 36, 42 + dy * (24 - 12 * dx * dx), 0.45 + 0.6 * dy ** 2, 0.66, '#68332628');
        }
      }
      c.restore();
    }
    // The pore pattern is part of the static skin, never repainted during speech.
    for (let n = 1; !illustrated && n <= 3900; n++) {
      c.fillStyle = n % 3 ? '#38171314' : '#ffdfa31e';
      c.fillRect(263 * (n * 0.75487766 % 1 - 0.5), 318 * (n * 0.56984029 % 1 - 0.5), 0.84, 1.03);
    }
    if (painted) {
      for (const y of [-57, -68, -79]) {
        fill(`M -64 ${y - 2} Q -26 ${y + 2} 65 ${y - 1} L 61 ${y + 5} Q 0 ${y + 9} -62 ${y + 4}`, '#f3ebdbe2');
      }
      oval(0, -66, 10, 18, '#331d19');
      oval(0, -66, 8, 15, '#dd9f32');
      oval(0, -66, 4.3, 12, '#331d19');
      oval(0, -66, 1.7, 8, '#df5628');
      for (const s of [-1, 1]) oval(21 * s, -66, 4, 4, '#ae3320');
      for (const s of [-1, 1]) for (let j = 0; j < 5; j++) oval(s * (68 + j * 5), 39 - j * 3, 1.8, 2.5, '#f6dcae');
    } else if (!adi) {
      oval(0, -42, 3.1, 3.7, '#912935');
      oval(-1, -43, 0.9, 1, '#ffbe8c');
    }
    for (const worried of [false, true]) for (const side of [-1, 1]) {
      origin(464, worried ? 848 : 760);
      c.scale(side, 1);
      c.translate(0, side * 1.2);
      c.rotate(worried ? 0.115 : -0.02);
      c.translate(4, painted ? -2 : adi ? -6 : -4);
      c.scale(0.94, 0.81);
      if (illustrated) {
        fill('M 16 -34 Q 16 -44 30 -46 C 62 -53 71 -58 96 -35 Q 78 -46 66 -44 C 48 -42 32 -35 16 -34', '#5b3629');
        fill('M 16 -34 L 19 -43 L 20 -37 Q 32 -40 47 -40 Q 28 -33 16 -34', '#402329b3');
        continue;
      }
      fill(adi
        ? 'M 18 -34 Q 20 -46 30 -47 C 60 -52 78 -54 96 -33 Q 79 -42 65 -41 L 25 -32 Z'
        : 'M 17 -33 Q 19 -43 27 -44 C 55 -50 68 -58 79 -48 Q 91 -39 97 -33 Q 80 -42 70 -44 C 56 -45 35 -32 17 -33',
      '#2e1d1cc7');
      c.lineWidth = adi ? 1.25 : 1.04;
      for (let j = 0; j < 41; j++) {
        const k = j / 41, h = -34 - (adi ? 8 : 10) * Math.sin(k * Math.PI) ** 1.25;
        const x = 18 + 70 * k, y = h + Math.cos(11.7 * j + side) * 1.75;
        c.strokeStyle = j % 3 ? '#241817ac' : '#4d332692';
        c.beginPath();
        c.moveTo(x, y);
        c.quadraticCurveTo(x + 4, y - 8 * (1 - k), x + 5 + k * 4, y - 10 + k * 13);
        c.stroke();
      }
    }
    for (let row = 0; row < 14; row++) for (const side of [-1, 1]) {
      const look = row < 9 ? row - 4 : 0;
      const blink = Math.max(0, row - 8) / 5;
      origin(464, 28 + row * 48);
      c.scale(side, 1);
      if (illustrated) {
        c.translate(3, 8.9 + side * 0.25);
        c.scale(0.92, 0.94);
      } else {
        c.translate(painted ? 14 : adi ? 8 : 7, (painted ? 5.5 : 8.3) + side * 0.53);
        c.scale(painted ? 0.68 : adi ? 0.81 : 0.86, painted ? 0.6 : adi ? 0.8 : 0.86);
      }
      fill('M 20 -12 C 33 -34 68 -41 88 -19 C 65 -36 36 -29 20 -12', '#48221d9e');
      fill('M 27 -21 C 43 -34 73 -37 88 -17 C 65 -31 44 -27 27 -16', '#ffcb9945');
      // Iris, lash line and fine lashes share the lid curve, even mid-blink.
      const outer = illustrated ? -11 : -13;
      const x1 = 35 + 8 * blink, y1 = illustrated ? -27 + 37 * blink : -25 + 32 * blink;
      const x2 = 67 + 7 * blink, y2 = illustrated ? -32 + 36 * blink : -31 + 33 * blink;
      const rim = `M 20 -6 C ${x1} ${y1} ${x2} ${y2} 87 ${outer}`;
      if (blink < 1) {
        const lid = new Path2D(rim + (illustrated ? ' C 74 4 43 10 20 -6 Z' : ' C 74 2 43 7 20 -6 Z'));
        const white = c.createRadialGradient(52, -5, 7, 51, -9, 34);
        white.addColorStop(0, illustrated ? '#fffdf2' : '#f3e6d4');
        white.addColorStop(0.68, illustrated ? '#ece5df' : '#d9cfc3');
        white.addColorStop(1, '#a05d55');
        c.fillStyle = white;
        c.fill(lid);
        c.save();
        c.clip(lid);
        const iris = illustrated ? 52 + side * look * 1.9 : 51 + side * look * 2.2;
        if (illustrated) {
          oval(iris, -10, 16.2, 16.6, '#112639');
          const teal = c.createRadialGradient(iris, -1, 1, iris, -8, 16);
          teal.addColorStop(0, '#92fff4');
          teal.addColorStop(0.48, '#26d1df');
          teal.addColorStop(0.86, '#1476ab');
          teal.addColorStop(1, '#154573');
          oval(iris, -10, 14, 14.4, teal);
          oval(iris, -11, 6.9, 7.6, '#0c192b');
          fill('M 16 -6 Q 53 -25 89 -11 L 95 -38 H 12 Z', '#35223966');
          oval(iris - side * 5.8, -15, 3.2, 3, '#fffefa');
          oval(iris + side * 8, -6, 1.7, 1.5, '#b4ffff');
          oval(iris + side * 5, -2, 1, 1.5, '#dcfff9');
        } else {
          oval(iris, -11, 14.8, 15.2, '#221616');
          const amber = c.createRadialGradient(iris, -4, 2, iris, -10, 14);
          amber.addColorStop(0, '#b6733d');
          amber.addColorStop(0.61, '#693923');
          amber.addColorStop(1, '#301a17');
          oval(iris, -11, 13.2, 13.6, amber);
          c.lineWidth = 0.76;
          for (let i = 0; i < 34; i++) {
            const a = i * Math.PI / 17;
            c.strokeStyle = i % 2 ? '#3317198b' : '#b0763a8c';
            c.beginPath();
            c.moveTo(iris + 6 * Math.cos(a), -11 + 7 * Math.sin(a));
            c.lineTo(iris + 11 * Math.cos(a), -11 + 12 * Math.sin(a));
            c.stroke();
          }
          oval(iris, -11, 7.2, 7.7, '#100e10');
          fill('M 16 -6 Q 53 -23 89 -13 L 95 -40 H 12 Z', '#250e1875');
          oval(23, -4, 4, 4, '#b36d60');
          oval(iris - side * 5, -15, 2.5, 2.3, '#fffcf0');
          oval(iris + side * 5, -5, 1.2, 1.2, '#ffe2b5cc');
        }
        c.restore();
        if (illustrated) {
          fill('M 20 -6 C 43 10 74 4 87 -11 C 73 8 42 12 20 -6', '#672e35cb');
          fill('M 30 1 Q 49 9 71 1 Q 49 12 30 1', '#ffe0b5bc');
        } else {
          fill('M 20 -6 C 43 7 74 2 87 -13 C 73 5 42 9 20 -6', '#582620b3');
          fill('M 30 0 Q 49 7 71 -1 Q 49 9 30 0', '#ffceb692');
        }
      }
      c.lineWidth = illustrated ? 3.7 : adi ? 2.1 : 3.2;
      c.strokeStyle = adi ? '#321c19' : '#211617';
      c.stroke(new Path2D(rim));
      if (illustrated) fill('M 80 -15 Q 90 -10 97 -18 Q 94 -8 83 -8', '#211617');
      else if (!adi) fill('M 83 -13 Q 90 -12 96 -18 Q 94 -11 84 -10', '#211617');
      for (let i = 0; i < 8; i += illustrated ? 2 : 1) {
        const t = 0.62 + 0.053 * i, v = 1 - t;
        const x = 20 * v ** 3 + 3 * v * t * (v * x1 + t * x2) + 87 * t ** 3;
        const y = -6 * v ** 3 + 3 * v * t * (v * y1 + t * y2) + outer * t ** 3;
        fill(`M ${x - 1} ${y} q 5 -1 7 -6 q -1 6 -6 7`, adi ? '#2c16154d' : '#281717c1');
      }
    }
    for (let i = 0; i < 26; i++) {
      const mouth = i % 13;
      const corner = i < 13 ? (adi ? -1.6 : -4.3) : 3;
      const open = mouth * 1.36;
      origin(52 + i % 3 * 104, 424 + Math.floor(i / 3) * 60);
      c.save();
      c.scale(1.02 - Math.max(0, mouth - 5) * 0.022, adi ? 0.87 : 0.93);
      const top = -1.6 - open * 0.29, bottom = 1 + open * 1.06;
      fill(`M -38 ${corner} C -25 ${corner} -13 ${top - 11} 0 ${top - 5}
        Q 9 ${top - 10} 38 ${corner - 0.9} Q 0 ${bottom * 2} -38 ${corner}`,
        illustrated ? '#a7494c' : painted ? '#552b32' : adi ? '#824639' : '#924943');
      const lip = c.createRadialGradient(0, bottom, 3, 0, bottom, 38);
      lip.addColorStop(0, illustrated ? '#ea8879' : painted ? '#a94c43' : adi ? '#ba7057' : '#ce7262');
      lip.addColorStop(1, illustrated ? '#b74354' : painted ? '#752d34' : adi ? '#8e4c40' : '#9e453e');
      fill(`M -37 ${corner} Q 0 ${bottom * 1.77 - 4} 36 ${corner - 0.9}
        C 18 ${bottom + 15} -18 ${bottom + 16} -37 ${corner}`, lip);
      oval(-3, bottom * 0.87 + 6, 17, 2.6, '#ffcca842');
      for (let j = -4; j <= 4; j++) oval(j * 3, bottom + 5 + Math.sin(j * 1.71), 0.6, 1.7, '#fcd4b278');
      const lips = new Path2D(`M -38 ${corner} Q -9 ${top - 1} 0 ${top + 1}
        Q 12 ${top - 1} 38 ${corner - 0.9} C 20 ${bottom * 1.2} -20 ${bottom * 1.2 + 1} -38 ${corner}`);
      c.fillStyle = '#39181c';
      c.fill(lips);
      if (mouth > 2) {
        c.clip(lips);
        const tooth = Math.min(4.6, open * 0.32);
        fill(`M -27 -11 H 27 V ${top + tooth - 1} Q 0 ${top + tooth + 2} -27 ${top + tooth - 1}`, '#d6b8a2');
        oval(0, bottom + 2, 20, 6, '#8a3e42');
      }
      c.restore();
    }
    return canvas;
  }

  dispose() {
    this.map.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
