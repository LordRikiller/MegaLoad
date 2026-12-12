/**
 * The avatar pack: the game's own player body, hair and beard meshes, exported once per game
 * version by tools/unitypy/avatar_export.py into public/avatar/. Every mesh is pre-skinned into
 * one rest space (the Player prefab's Armature: Z-up, ~0.02 units tall, front = -Y), so posing
 * is just `posedWorld[bone] * inverse(restWorld[bone])` blended by the stored skin weights.
 *
 * Binary layout per mesh (little-endian):
 *   positions f32x3 | normals f32x3 | uv f32x2 | weights f32x4 | joints u8x4 | indices u16
 */
import { Matrix4, Vector3 } from "three";

export interface AvatarMeshGroup {
  start: number;
  count: number;
  material: "skin" | "hair" | "armor";
  /** armour groups: their own texture (WebP), alpha cutout and _Color tint */
  texture?: string;
  cutout?: boolean;
  color?: [number, number, number];
}

export interface AvatarMeshInfo {
  file: string;
  vertices: number;
  indices: number;
  groups: AvatarMeshGroup[];
  /** body: skin + default chest / legs layers; hair: hair */
  texture: { skin?: string; chest?: string; legs?: string; hair?: string | null };
}

/** An equippable item's visuals (VisEquipment: attach_skin / attach_<Joint> / helmet attach). */
export interface AvatarArmor {
  slot: "helmet" | "chest" | "legs" | "shoulder" | "utility";
  meshes: string[];
  /** m_armorMaterial layers painted onto the body in place of the default chest / legs layer */
  chestTex?: string;
  legsTex?: string;
  /** HelmetHairType: 0 keep, 1 hide, 2..5 swap to the style's own variant for that type (or hide) */
  hideHair?: number;
  hideBeard?: number;
}

export interface AvatarManifest {
  bones: string[];
  parents: number[];
  rest: number[][]; // row-major 4x4 per bone
  pose: Record<string, { axis: [number, number, number]; deg: number }>;
  meshes: Record<string, AvatarMeshInfo>;
  armor: Record<string, AvatarArmor>;
  /** style -> { HelmetHairType: replacement style } */
  hairSettings: Record<string, Record<string, string>>;
}

/** VisEquipment.GetHairItem: what hair / beard shows under a helmet's HelmetHairType. */
export function styleUnderHelmet(man: AvatarManifest, style: string, type: number | undefined): string {
  if (!style || !type) return style;
  if (type === 1) return "";
  return man.hairSettings?.[style]?.[String(type)] ?? "";
}

export interface PosedMesh {
  key: string;
  info: AvatarMeshInfo;
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint16Array;
}

const BASE = "/avatar/";
let manifestPromise: Promise<AvatarManifest> | null = null;
const rawCache = new Map<string, Promise<ArrayBuffer>>();
let deltaCache: Float32Array[] | null = null;

export function loadManifest(): Promise<AvatarManifest> {
  if (!manifestPromise) {
    manifestPromise = fetch(BASE + "manifest.json").then((r) => {
      if (!r.ok) throw new Error(`avatar manifest ${r.status}`);
      return r.json();
    });
    manifestPromise.catch(() => { manifestPromise = null; });
  }
  return manifestPromise;
}

function loadRaw(file: string): Promise<ArrayBuffer> {
  let p = rawCache.get(file);
  if (!p) {
    p = fetch(BASE + file).then((r) => {
      if (!r.ok) throw new Error(`avatar mesh ${file} ${r.status}`);
      return r.arrayBuffer();
    });
    rawCache.set(file, p);
    p.catch(() => rawCache.delete(file));
  }
  return p;
}

export const textureUrl = (name: string) => BASE + name;

/** Per-bone skinning matrices (posed * inverse(rest)), as column-major Float32 arrays. */
function skinDeltas(man: AvatarManifest): Float32Array[] {
  if (deltaCache) return deltaCache;
  const n = man.bones.length;
  const rest = man.rest.map((r) => new Matrix4().set(...(r as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number])));
  const restInv = rest.map((m) => m.clone().invert());
  const posed: Matrix4[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const p = man.parents[i];
    // local = inverse(parentRest) * rest  (parents always precede children in the export)
    const local = p < 0 ? rest[i].clone() : restInv[p].clone().multiply(rest[i]);
    const pose = man.pose?.[man.bones[i]];
    if (pose) {
      const axis = new Vector3(...pose.axis).normalize();
      local.multiply(new Matrix4().makeRotationAxis(axis, (pose.deg * Math.PI) / 180));
    }
    posed[i] = p < 0 ? local : posed[p].clone().multiply(local);
  }
  deltaCache = posed.map((m, i) => new Float32Array(m.clone().multiply(restInv[i]).elements));
  return deltaCache;
}

/** Load a mesh and pose it (arms down, as the game's idle stance). Undefined when the key isn't in the pack. */
export async function loadPosedMesh(key: string): Promise<PosedMesh | undefined> {
  const man = await loadManifest();
  const info = man.meshes[key];
  if (!info) return undefined;
  const buf = await loadRaw(info.file);
  const n = info.vertices;
  let o = 0;
  const take = (bytes: number) => { const s = o; o += bytes; return s; };
  const pos = new Float32Array(buf, take(n * 12), n * 3);
  const nrm = new Float32Array(buf, take(n * 12), n * 3);
  const uv = new Float32Array(buf, take(n * 8), n * 2);
  const w = new Float32Array(buf, take(n * 16), n * 4);
  const j = new Uint8Array(buf, take(n * 4), n * 4);
  const idx = new Uint16Array(buf.slice(o, o + info.indices * 2));

  const D = skinDeltas(man);
  const outP = new Float32Array(n * 3);
  const outN = new Float32Array(n * 3);
  const m = new Float32Array(16);
  for (let v = 0; v < n; v++) {
    m.fill(0);
    for (let k = 0; k < 4; k++) {
      const wt = w[v * 4 + k];
      if (wt === 0) continue;
      const d = D[j[v * 4 + k]];
      for (let e = 0; e < 16; e++) m[e] += wt * d[e];
    }
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    // column-major: element (row r, col c) = m[c*4 + r]
    outP[v * 3] = m[0] * x + m[4] * y + m[8] * z + m[12];
    outP[v * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    outP[v * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    const nx = nrm[v * 3], ny = nrm[v * 3 + 1], nz = nrm[v * 3 + 2];
    const ax = m[0] * nx + m[4] * ny + m[8] * nz;
    const ay = m[1] * nx + m[5] * ny + m[9] * nz;
    const az = m[2] * nx + m[6] * ny + m[10] * nz;
    const len = Math.hypot(ax, ay, az) || 1;
    outN[v * 3] = ax / len; outN[v * 3 + 1] = ay / len; outN[v * 3 + 2] = az / len;
  }
  return { key, info, positions: outP, normals: outN, uvs: new Float32Array(uv), indices: idx };
}

/** Head-bone position in the posed rest space (for bust framing). */
export async function headPosition(): Promise<[number, number, number]> {
  const man = await loadManifest();
  const i = man.bones.indexOf("Head");
  const D = skinDeltas(man);
  const r = man.rest[i];
  // posed = D * rest  -> translation column of the product
  const rest = new Matrix4().set(...(r as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number]));
  const posed = new Matrix4().fromArray(D[i]).multiply(rest);
  const e = posed.elements;
  return [e[12], e[13], e[14]];
}
