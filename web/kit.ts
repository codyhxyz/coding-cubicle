import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * The look: vertex lighting, 64-pixel textures and gamma-space blending, as a PS2 would have done it.
 * Everything solid shares one material and one texture array, so the scene draws in a few calls.
 */

THREE.ColorManagement.enabled = false;

const SIZE = 64;

/** Tileable value noise, 0 to 1. */
function noise(seed: number, cells: number) {
  let s = seed;
  const grid = Array.from({ length: cells * cells }, () => (s = (s * 16807) % 2147483647) / 2147483647);
  const at = (x: number, y: number) => grid[(y % cells) * cells + (x % cells)]!;
  const ease = (t: number) => t * t * (3 - 2 * t);
  return (px: number, py: number) => {
    const x = (px / SIZE) * cells, y = (py / SIZE) * cells;
    const i = Math.floor(x), j = Math.floor(y);
    const u = ease(x - i), v = ease(y - j);
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
}

const coarse = noise(11, 5), middling = noise(23, 13), fine = noise(37, 32), grit = noise(53, 64);
const near = (x: number, period: number, width: number) => ((x % period) + period) % period < width;

/** Brightness of each texel. Colour comes from the vertices, so one texture serves many materials. */
const LAYERS = {
  plain: (x, y) => 0.95 + coarse(x, y) * 0.04 + grit(x, y) * 0.03,
  tiles: (x, y) => (near(x, 64, 1.2) || near(y, 64, 1.2) ? 0.86 : 0.97) + grit(x, y) * 0.02,
  carpet: (x, y) => {
    if (near(x, 32, 0.8) || near(y, 32, 0.8)) return 0.84;
    return 0.86 + (near(x, 64, 32) !== near(y, 64, 32) ? 0.025 : 0) + fine(x, y) * 0.05 + grit(x, y) * 0.09;
  },
  wood: (x, y) => {
    const plank = Math.floor(y / 16);
    if (near(y, 16, 1)) return 0.66;
    return 0.84 + ((plank * 7) % 4) * 0.03 + Math.sin((y + coarse(x, y) * 14) * 1.9) * 0.05 + fine(x * 0.25, y) * 0.06;
  },
  weave: (x, y) => 0.9 + (near(x, 4, 2) !== near(y, 4, 2) ? 0.06 : -0.02) + middling(x, y) * 0.04,
  fur: (x, y) => 0.88 + middling(x, y * 0.6) * 0.08 + fine(x, y * 0.4) * 0.07,
  stripes: (x, y) => (near(y, 16, 7) ? 0.7 : 1) + grit(x, y) * 0.03,
  dots: (x, y) => {
    const row = Math.floor(y / 16);
    const [u, v] = [((x + (row % 2) * 8) % 16) - 8, (y % 16) - 8];
    return u * u + v * v < 15 ? 1.05 : 0.76;
  },
  check: (x, y) => 1.02 - (near(x, 16, 8) ? 0.16 : 0) - (near(y, 16, 8) ? 0.16 : 0),
  gores: (x, y) => 0.98 - Math.max(0, 1 - Math.abs(((x + 4) % 8) - 4) * 1.1) * 0.12 + coarse(x, y) * 0.03,
  leaves: (x, y) => 0.62 + middling(x, y) * 0.3 + (fine(x, y) > 0.6 ? 0.16 : 0),
} satisfies Record<string, (x: number, y: number) => number>;

export type Layer = keyof typeof LAYERS;
const LAYER_NAMES = Object.keys(LAYERS) as Layer[];

function atlas() {
  const data = new Uint8Array(SIZE * SIZE * 4 * LAYER_NAMES.length);
  LAYER_NAMES.forEach((name, layer) => {
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      // Stored at 80% so a texel can brighten its vertex colour as well as darken it.
      const value = Math.round(THREE.MathUtils.clamp((LAYERS[name] as (x: number, y: number) => number)(x, y) * 0.8, 0, 1) * 255);
      data.set([value, value, value, 255], ((layer * SIZE + y) * SIZE + x) * 4);
    }
  });
  const map = new THREE.DataArrayTexture(data, SIZE, SIZE, LAYER_NAMES.length);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.anisotropy = 4;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

/** Distance fades to white, so the areas you are not at step back. */
export const HAZE = new THREE.Color("#e9edec");

const light = {
  sun: { value: new THREE.Vector3(0.16, 0.95, 0.24).normalize() },
  sunlight: { value: new THREE.Color("#383a38") },
  above: { value: new THREE.Color("#d9dedd") },
  below: { value: new THREE.Color("#c9d0ce") },
  haze: { value: HAZE },
  /** Off, none of the rest is even looked at: that's how the office is until you touch a switch. */
  moody: { value: false },
  /** The ceiling lights of the front half of the office and of the back half, from 0 to 1, and where one half ends. */
  lamps: { value: new THREE.Vector2(1, 1) },
  middle: { value: 0 },
  /** How much of a party it is, and how far the colours have got. */
  party: { value: 0 },
  beat: { value: 0 },
};
/** The switches by the elevator, and the one with tape over it. */
export const switches = { moody: light.moody, lamps: light.lamps.value, middle: light.middle, party: light.party, beat: light.beat };

export type Light = { haze: string; sunlight: string; above: string; below: string };
export const DAYLIGHT: Light = { haze: "#e9edec", sunlight: "#383a38", above: "#d9dedd", below: "#c9d0ce" };
let shining = DAYLIGHT;
/** Another floor has other light. Returns what it was. */
export function illuminate(next: Light): Light {
  const before = shining;
  shining = next;
  for (const key of ["haze", "sunlight", "above", "below"] as const) light[key].value.set(next[key]);
  return before;
}

const VERTEX = /* glsl */ `
  #include <batching_pars_vertex>
  uniform vec3 sun, sunlight, above, below;
  #ifdef PICTURE
    uniform vec2 frame, frames;
  #else
    attribute vec4 tint;
    attribute vec2 finish; // texture layer, gloss
    varying vec2 vFinish;
    varying vec4 vTint;
    varying float vShine;
  #endif
  varying vec2 vUv;
  varying vec3 vLight;
  varying vec3 vWorld;
  void main() {
    #include <batching_vertex>
    mat4 model = modelMatrix;
    #ifdef USE_BATCHING
      model = modelMatrix * batchingMatrix;
    #endif
    vec4 world = model * vec4(position, 1.0);
    vec3 n = normalize(mat3(model) * normal);
    vLight = mix(below, above, n.y * 0.5 + 0.5) + sunlight * max(dot(n, sun) * 0.85 + 0.15, 0.0) * 1.25;
    vWorld = world.xyz;
    #ifdef PICTURE
      vUv = (uv + frame) / frames;
    #else
      vec3 eye = normalize(cameraPosition - world.xyz);
      vShine = finish.y * (pow(max(dot(n, normalize(sun + eye)), 0.0), 26.0) * 0.75 + pow(1.0 - max(dot(n, eye), 0.0), 3.0) * 0.22);
      vUv = uv;
      vTint = tint;
      vFinish = finish;
    #endif
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;

/** What's left of the light at a point, and of the lamps themselves. The elevator has a light of its own. */
const ROOM = /* glsl */ `
  uniform bool moody;
  uniform vec2 lamps;
  uniform float middle, party, beat;
  vec4 room(vec3 at) {
    float car = step(${(11.7).toFixed(1)}, at.z);
    float on = max(car, mix(lamps.y, lamps.x, smoothstep(middle - 2.0, middle + 2.0, at.z)));
    float fun = party * (1.0 - car);
    vec3 wash = 0.62 + 0.26 * cos(beat * 0.5 + vec3(0.0, 2.1, 4.2) + at.x * 0.09 + at.z * 0.07);
    // What the mirror ball throws around.
    vec3 ray = normalize(at - vec3(0.0, 2.63, 4.6));
    vec2 facet = fract(vec2(atan(ray.x, ray.z) * 4.4563 + beat * 0.35, asin(ray.y) * 5.5)) - 0.5;
    wash += 0.55 * (1.0 - smoothstep(0.13, 0.2, length(facet))) * (1.0 - abs(ray.y));
    return vec4(mix(mix(vec3(0.27, 0.32, 0.45), vec3(1.0), on), wash, fun), at.y > 3.3 ? on * (1.0 - fun) : 1.0);
  }`;

const SOLID = /* glsl */ `
  ${ROOM}
  uniform sampler2DArray layers;
  uniform vec3 haze;
  varying vec2 vUv, vFinish;
  varying vec4 vTint;
  varying vec3 vLight;
  varying vec3 vWorld;
  varying float vShine;
  void main() {
    float haziness = smoothstep(9.0, 55.0, distance(vWorld, cameraPosition)) * 0.8;
    float grain = texture(layers, vec3(vUv, floor(vFinish.x + 0.5))).r * 1.25;
    vec3 light = min(vLight, vec3(1.18)), air = haze, shine = vec3(vShine);
    float glow = vTint.a;
    if (moody) {
      vec4 left = room(vWorld);
      light *= left.rgb;
      air *= left.rgb;
      shine *= left.rgb;
      glow *= left.a;
    }
    vec3 lit = vTint.rgb * grain * mix(light, vec3(1.0), glow) + shine;
    gl_FragColor = vec4(mix(lit, air, haziness), 1.0);
  }`;

const PICTURE = /* glsl */ `
  ${ROOM}
  uniform sampler2D map;
  uniform vec3 haze;
  uniform float glow;
  varying vec2 vUv;
  varying vec3 vLight, vWorld;
  void main() {
    float haziness = smoothstep(9.0, 55.0, distance(vWorld, cameraPosition)) * 0.8;
    vec4 texel = texture2D(map, vUv);
    if (texel.a < 0.02) discard;
    vec3 light = min(vLight, vec3(1.18)), air = haze;
    if (moody) {
      vec3 left = room(vWorld).rgb;
      light *= left;
      air *= left;
    }
    gl_FragColor = vec4(mix(texel.rgb * mix(light, vec3(1.0), glow), air * texel.a, haziness), texel.a);
  }`;

export const solid = new THREE.ShaderMaterial({
  uniforms: { ...light, layers: { value: atlas() } },
  vertexShader: VERTEX,
  fragmentShader: SOLID,
});

/** A canvas picture on a surface: faces, screens, lettering. `frames` splits it into a grid of cells. */
export function picture(canvas: HTMLCanvasElement, { frames = [1, 1], glow = 0 }: { frames?: [number, number]; glow?: number } = {}) {
  const map = new THREE.CanvasTexture(canvas);
  map.premultiplyAlpha = true;
  map.anisotropy = 4;
  return new THREE.ShaderMaterial({
    defines: { PICTURE: "" },
    uniforms: { ...light, map: { value: map }, frame: { value: new THREE.Vector2() }, frames: { value: new THREE.Vector2(...frames) }, glow: { value: glow } },
    vertexShader: VERTEX,
    fragmentShader: PICTURE,
    transparent: true,
    premultipliedAlpha: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
}

export type Vec = [x: number, y: number, z: number];
export type Paint = {
  /** One colour, or a bottom-to-top gradient. */
  color: string | [string, string];
  on?: Layer;
  /** Texture repeats across the shape. */
  tile?: number | [number, number];
  /** 0 is lit by the room, 1 lights itself. */
  glow?: number;
  gloss?: number;
};

/** One coloured, placed shape, ready to be merged into a model. */
export function piece(
  shape: THREE.BufferGeometry,
  { color, on = "plain", tile = 1, glow = 0, gloss = 0 }: Paint,
  { at = [0, 0, 0], size = [1, 1, 1], turn = [0, 0, 0] }: { at?: Vec; size?: Vec | number; turn?: Vec } = {},
) {
  const g = shape.clone();
  const count = g.attributes.position!.count;
  if (!g.index) g.setIndex(Array.from({ length: count }, (_, i) => i));
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  const [bottom, top] = (Array.isArray(color) ? color : [color, color]).map((c) => new THREE.Color(c)) as [THREE.Color, THREE.Color];
  const [across, up] = Array.isArray(tile) ? tile : [tile, tile];
  const tint = new Uint8Array(count * 4);
  const finish = new Float32Array(count * 2);
  const mixed = new THREE.Color();
  const { position, uv } = g.attributes as Record<string, THREE.BufferAttribute>;
  for (let i = 0; i < count; i++) {
    mixed.lerpColors(bottom, top, max.y > min.y ? (position!.getY(i) - min.y) / (max.y - min.y) : 1);
    tint.set([mixed.r * 255, mixed.g * 255, mixed.b * 255, glow * 255], i * 4);
    finish.set([LAYER_NAMES.indexOf(on), gloss], i * 2);
    uv!.setXY(i, uv!.getX(i) * across, uv!.getY(i) * up);
  }
  g.setAttribute("tint", new THREE.BufferAttribute(tint, 4, true));
  g.setAttribute("finish", new THREE.BufferAttribute(finish, 2));
  const scale = typeof size === "number" ? new THREE.Vector3(size, size, size) : new THREE.Vector3(...size);
  return g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn, "YXZ")), scale));
}

/** A square picture of a model with nothing behind it, for signs, cards and the map. Drawn once, by the scene's own renderer. */
export function snap(renderer: THREE.WebGLRenderer, model: THREE.Object3D, { at, from, reach, px = 96 }: { at: Vec; from: Vec; reach: number; px?: number }): HTMLCanvasElement {
  const target = new THREE.WebGLRenderTarget(px, px, { samples: 4 });
  const scene = new THREE.Scene();
  scene.add(model);
  const camera = new THREE.OrthographicCamera(-reach, reach, reach, -reach, 0.1, 20);
  camera.position.set(at[0] + from[0], at[1] + from[1], at[2] + from[2]);
  camera.lookAt(...at);
  const clear = renderer.getClearAlpha();
  const outside = illuminate(DAYLIGHT); // it's kept, wherever you happen to be now
  renderer.setClearAlpha(0);
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.render(scene, camera);
  const pixels = new Uint8Array(px * px * 4);
  renderer.readRenderTargetPixels(target, 0, 0, px, px, pixels);
  renderer.setRenderTarget(null);
  renderer.setClearAlpha(clear);
  illuminate(outside);
  target.dispose();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = px;
  const g = canvas.getContext("2d")!;
  const image = g.createImageData(px, px);
  for (let y = 0; y < px; y++) image.data.set(pixels.subarray((px - 1 - y) * px * 4, (px - y) * px * 4), y * px * 4);
  g.putImageData(image, 0, 0);
  return canvas;
}

export type Piece = ReturnType<typeof piece>;

export function merge(pieces: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(pieces);
  if (!merged) throw new Error("These shapes don't share the same attributes");
  return merged;
}

/** Moves a finished model as a whole. */
export const placed = (model: THREE.BufferGeometry, at: Vec, turnY = 0, scale = 1) =>
  model.clone().applyMatrix4(new THREE.Matrix4().makeRotationY(turnY).scale(new THREE.Vector3(scale, scale, scale)).setPosition(...at));

/** Both sides of something symmetrical. */
export const both = <T>(make: (side: 1 | -1) => T | T[]): T[] => [make(1), make(-1)].flat() as T[];

const lathe = (points: [number, number][], around = 14) =>
  new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y)), around);

/** A box with its edges knocked off, so it catches the light. */
function chamfered(bevel = 0.06) {
  const shape = new THREE.Shape();
  const h = 0.5 - bevel;
  shape.moveTo(-h, -h).lineTo(h, -h).lineTo(h, h).lineTo(-h, h);
  const g = new THREE.ExtrudeGeometry(shape, { depth: 1 - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1 });
  return g.translate(0, 0, bevel - 0.5);
}

export const shapes = {
  ball: new THREE.SphereGeometry(1, 14, 9),
  bead: new THREE.SphereGeometry(1, 8, 6),
  box: new THREE.BoxGeometry(1, 1, 1),
  block: chamfered(),
  rod: new THREE.CylinderGeometry(1, 1, 1, 10),
  cone: new THREE.ConeGeometry(1, 1, 10),
  capsule: new THREE.CapsuleGeometry(1, 1, 4, 10),
  ring: new THREE.TorusGeometry(1, 0.2, 7, 16),
  clump: new THREE.IcosahedronGeometry(1, 1),
  plane: new THREE.PlaneGeometry(1, 1),
  lathe,
};

/**
 * Every moving part in one draw call. Parts hang off plain Object3D nodes, which are posed as usual;
 * their matrices are copied into a single batched mesh each frame.
 */
export class Cast {
  readonly mesh = new THREE.BatchedMesh(2600, 260_000, 900_000, solid);
  private readonly shapes = new Map<string, number>();
  private readonly parts = new Map<number, THREE.Object3D>();

  constructor() {
    this.mesh.sortObjects = false;
    this.mesh.frustumCulled = false; // its bounds are measured once, so people hired later would fall outside them
  }

  /** `key` names the shape, so villagers who share a look share its geometry. */
  add(key: string, make: () => THREE.BufferGeometry, parent: THREE.Object3D): Part {
    let shape = this.shapes.get(key);
    if (shape === undefined) {
      const made = make();
      this.makeRoom(made.attributes.position!.count, made.index!.count);
      shape = this.mesh.addGeometry(made);
      this.shapes.set(key, shape);
    }
    const node = new THREE.Object3D();
    parent.add(node);
    if (this.parts.size === this.mesh.maxInstanceCount) this.mesh.setInstanceCount(this.parts.size * 2);
    const id = this.mesh.addInstance(shape);
    this.parts.set(id, node);
    let shown = true;
    return {
      node,
      show: (visible) => {
        if (visible !== shown) this.mesh.setVisibleAt(id, (shown = visible));
      },
      remove: () => {
        node.removeFromParent();
        this.parts.delete(id);
        this.mesh.deleteInstance(id);
      },
    };
  }

  /** Everyone who ever sat here is kept in case they're back, so in time there are more shapes than at first. */
  private makeRoom(points: number, corners: number) {
    const { unusedVertexCount, unusedIndexCount } = this.mesh;
    if (points <= unusedVertexCount && corners <= unusedIndexCount) return;
    const { position } = this.mesh.geometry.attributes, { index } = this.mesh.geometry;
    this.mesh.setGeometrySize(position!.count * 2, index!.count * 2);
  }

  sync() {
    for (const [id, node] of this.parts) this.mesh.setMatrixAt(id, node.matrixWorld);
  }
}

export type Part = { node: THREE.Object3D; show(visible: boolean): void; remove(): void };
