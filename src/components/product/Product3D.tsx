"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { Area, MockupKind, Side } from "@/lib/mockups";

export type Face3D = {
  photo: string;
  area?: Area; // print area, % of the square photo
  art?: { url: string; x: number; y: number; size: number; ratio: number };
  text?: { label: string; x: number; y: number; size: number };
  top: "art" | "text";
  /** Fixed text such as jersey names and numbers, placed in its own area (% of the square photo). */
  extras?: { area: Area; lines: { label: string; y: number; size: number }[]; font: string };
};

type Props = {
  kind: MockupKind;
  color: string; // garment hex
  white: boolean;
  dark: boolean;
  faces: Record<Side, Face3D>;
  ink: string; // text hex
  font: string; // css font-family
  bold: boolean;
  angle: number; // degrees, controlled by the parent
  /** Matching shorts shown under the jersey (complete uniform). */
  shorts?: Record<Side, Face3D>;
};

const TEX = 1024; // texture size
const GRID = 200; // geometry resolution
const HMAP = 256; // heightmap resolution

/** How much each product "puffs out": depth of the body and how far in from the edge it reaches full depth. */
const SHAPE: Record<MockupKind, { depth: number; reach: number }> = {
  tee: { depth: 0.075, reach: 0.11 },
  jersey: { depth: 0.075, reach: 0.11 },
  "jersey-long": { depth: 0.075, reach: 0.11 },
  polo: { depth: 0.075, reach: 0.11 },
  shorts: { depth: 0.05, reach: 0.12 },
  phonecase: { depth: 0.03, reach: 0.06 },
  sweatshirt: { depth: 0.085, reach: 0.12 },
  hoodie: { depth: 0.09, reach: 0.12 },
  tote: { depth: 0.035, reach: 0.12 },
  cup: { depth: 0.2, reach: 0.3 },
  cap: { depth: 0.16, reach: 0.25 },
};

export function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    const gl = (c.getContext("webgl2") || c.getContext("webgl")) as WebGLRenderingContext | null;
    if (!gl) return false;
    // Skip software renderers (very slow): PrintBlob hides 3D there too.
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
    return !/swiftshader|llvmpipe|software/i.test(name);
  } catch {
    return false;
  }
}

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.decoding = "async";
    i.onload = () => resolve(i);
    i.onerror = reject;
    i.src = src;
  });

/** Paints one side as it would look printed: photo, color tint, then the design in the print area. */
async function paintFace(face: Face3D, p: Pick<Props, "color" | "white" | "dark" | "ink" | "font" | "bold">, base?: string) {
  const c = document.createElement("canvas");
  c.width = c.height = TEX;
  const g = c.getContext("2d")!;
  const photo = await loadImage(face.photo);
  let outline: HTMLImageElement | null = null;
  if (base) {
    // Back side: start from the front outline seen from behind, then lay the back photo, fitted to it.
    outline = await loadImage(base);
    g.save(); g.translate(TEX, 0); g.scale(-1, 1); g.drawImage(outline, 0, 0, TEX, TEX); g.restore();
  }
  g.drawImage(photo, 0, 0, TEX, TEX);
  if (!p.white) {
    g.globalCompositeOperation = "multiply";
    g.fillStyle = p.color;
    g.fillRect(0, 0, TEX, TEX);
    if (p.dark) {
      g.globalCompositeOperation = "soft-light";
      g.globalAlpha = 0.3;
      g.drawImage(photo, 0, 0, TEX, TEX);
      g.globalAlpha = 1;
    }
    g.globalCompositeOperation = "destination-in";
    if (outline) { g.save(); g.translate(TEX, 0); g.scale(-1, 1); g.drawImage(outline, 0, 0, TEX, TEX); g.restore(); }
    else g.drawImage(photo, 0, 0, TEX, TEX);
  }

  if (face.area) {
    const a = face.area;
    const ax = (a.x / 100) * TEX, ay = (a.y / 100) * TEX, aw = (a.w / 100) * TEX, ah = (a.h / 100) * TEX;
    g.save();
    g.globalCompositeOperation = "source-over";
    g.beginPath(); g.rect(ax, ay, aw, ah); g.clip();
    const drawArt = async () => {
      if (!face.art?.url) return;
      try {
        const img = await loadImage(face.art.url);
        const w = (face.art.size / 100) * aw;
        const h = w / (img.naturalWidth / img.naturalHeight || face.art.ratio || 1);
        g.globalCompositeOperation = p.dark ? "source-over" : "multiply";
        g.drawImage(img, ax + (face.art.x / 100) * aw - w / 2, ay + (face.art.y / 100) * ah - h / 2, w, h);
        g.globalCompositeOperation = "source-over";
      } catch { /* missing image: skip */ }
    };
    const drawText = () => {
      if (!face.text?.label) return;
      g.fillStyle = p.ink;
      g.font = `${p.bold ? 700 : 400} ${(face.text.size / 100) * aw}px ${p.font}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(face.text.label, ax + (face.text.x / 100) * aw, ay + (face.text.y / 100) * ah);
    };
    if (face.top === "text") { await drawArt(); drawText(); } else { drawText(); await drawArt(); }
    g.restore();
  }
  if (face.extras?.lines.length) {
    const a = face.extras.area;
    const ax = (a.x / 100) * TEX, ay = (a.y / 100) * TEX, aw = (a.w / 100) * TEX, ah = (a.h / 100) * TEX;
    g.save();
    g.globalCompositeOperation = "source-over";
    g.fillStyle = p.ink;
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (const l of face.extras.lines) {
      g.font = `700 ${(l.size / 100) * aw}px ${face.extras.font}`;
      g.fillText(l.label, ax + aw / 2, ay + (l.y / 100) * ah);
    }
    g.restore();
  }
  return c;
}

/** Heightmap from the photo's transparency: thin at the edges, rounded and full in the middle. */
async function heightmap(src: string, kind: MockupKind) {
  const img = await loadImage(src);
  const c = document.createElement("canvas");
  c.width = c.height = HMAP;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, HMAP, HMAP);
  const alpha = g.getImageData(0, 0, HMAP, HMAP).data;
  const N = HMAP, INF = 1e9;
  const d = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) d[i] = alpha[i * 4 + 3] > 40 ? INF : 0;
  // Two-pass chamfer distance to the nearest transparent pixel.
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x; if (!d[i]) continue;
    let v = d[i];
    if (x > 0) v = Math.min(v, d[i - 1] + 1);
    if (y > 0) v = Math.min(v, d[i - N] + 1);
    if (x > 0 && y > 0) v = Math.min(v, d[i - N - 1] + 1.414);
    if (x < N - 1 && y > 0) v = Math.min(v, d[i - N + 1] + 1.414);
    d[i] = x === 0 || y === 0 ? 1 : v;
  }
  for (let y = N - 1; y >= 0; y--) for (let x = N - 1; x >= 0; x--) {
    const i = y * N + x; if (!d[i]) continue;
    let v = d[i];
    if (x < N - 1) v = Math.min(v, d[i + 1] + 1);
    if (y < N - 1) v = Math.min(v, d[i + N] + 1);
    if (x < N - 1 && y < N - 1) v = Math.min(v, d[i + N + 1] + 1.414);
    if (x > 0 && y < N - 1) v = Math.min(v, d[i + N - 1] + 1.414);
    d[i] = v;
  }
  const { depth, reach } = SHAPE[kind];
  const R = reach * N;
  const h = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) {
    // Depth starts a few pixels inside the outline, so the front and back halves meet with no gap at the edge.
    const t = Math.min(1, Math.max(0, d[i] - 3) / R);
    h[i] = d[i] ? depth * Math.sqrt(1 - (1 - t) * (1 - t)) : 0; // rounded (elliptic) profile
  }
  // Light blur so the surface is smooth.
  const out = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let s = 0, n = 0;
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= N || yy >= N) continue;
      s += h[yy * N + xx]; n++;
    }
    out[y * N + x] = d[y * N + x] > 3 ? s / n : 0;
  }
  return out;
}

function buildGeometry(h: Float32Array, mirror = false) {
  const geo = new THREE.PlaneGeometry(1, 1, GRID, GRID);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    const fx = (mirror ? 1 - u : u) * (HMAP - 1), fy = (1 - v) * (HMAP - 1);
    const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(HMAP - 1, x0 + 1), y1 = Math.min(HMAP - 1, y0 + 1);
    const tx = fx - x0, ty = fy - y0;
    const z = (h[y0 * HMAP + x0] * (1 - tx) + h[y0 * HMAP + x1] * tx) * (1 - ty) + (h[y1 * HMAP + x0] * (1 - tx) + h[y1 * HMAP + x1] * tx) * ty;
    pos.setZ(i, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Wrap texture for the mug: the cup color with the front design laid around the side facing the camera. */
async function paintMugWrap(face: Face3D, p: Pick<Props, "color" | "ink" | "font" | "bold">) {
  const W = 2048, H = 1024;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = p.color;
  g.fillRect(0, 0, W, H);
  const a = face.area;
  if (a) {
    // The photo's print area becomes a band around the front of the mug (centre of the texture faces the camera).
    const span = Math.min(0.9, (a.w / 100) * 0.95);
    const aw = span * W, ah = H * 0.78, ax = W / 2 - aw / 2, ay = H * 0.11;
    g.save();
    g.beginPath(); g.rect(0, ay, W, ah); g.clip(); // whole band, so wide text is not cut at the edges
    const drawArt = async () => {
      if (!face.art?.url) return;
      try {
        const img = await loadImage(face.art.url);
        const w = (face.art.size / 100) * aw;
        const h = w / (img.naturalWidth / img.naturalHeight || face.art.ratio || 1);
        g.drawImage(img, ax + (face.art.x / 100) * aw - w / 2, ay + (face.art.y / 100) * ah - h / 2, w, h);
      } catch { /* missing image: skip */ }
    };
    const drawText = () => {
      if (!face.text?.label) return;
      g.fillStyle = p.ink;
      g.font = `${p.bold ? 700 : 400} ${(face.text.size / 100) * aw}px ${p.font}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(face.text.label, ax + (face.text.x / 100) * aw, ay + (face.text.y / 100) * ah);
    };
    if (face.top === "text") { await drawArt(); drawText(); } else { drawText(); await drawArt(); }
    g.restore();
  }
  return c;
}

/** A real ceramic mug: open cylinder with wall thickness, inner floor, rounded rim, base and handle. */
function makeMug(color: string) {
  const group = new THREE.Group();
  const R = 0.3, Hh = 0.7, wall = 0.018;
  const glaze = () => new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.15 });
  // Outer wall; thetaStart puts the texture centre (u = 0.5) facing the camera.
  const outer = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 0.97, Hh, 128, 1, true, Math.PI, Math.PI * 2), glaze());
  outer.name = "mug-outer";
  const innerMat = glaze();
  innerMat.color.set(color);
  innerMat.side = THREE.BackSide;
  const inner = new THREE.Mesh(new THREE.CylinderGeometry(R - wall, R * 0.97 - wall, Hh - 0.02, 96, 1, true), innerMat);
  inner.position.y = 0.01;
  inner.name = "mug-inner";
  const floor = new THREE.Mesh(new THREE.CircleGeometry(R * 0.97 - wall, 64), innerMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -Hh / 2 + 0.04;
  const base = new THREE.Mesh(new THREE.CircleGeometry(R * 0.97, 64), glaze());
  base.rotation.x = Math.PI / 2;
  base.position.y = -Hh / 2;
  (base.material as THREE.MeshPhysicalMaterial).color.set(color);
  base.name = "mug-tint";
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R - wall / 2, wall / 2, 12, 128), glaze());
  rim.rotation.x = Math.PI / 2;
  rim.position.y = Hh / 2;
  (rim.material as THREE.MeshPhysicalMaterial).color.set(color);
  rim.name = "mug-tint";
  // Handle: a C-shaped tube on the right side.
  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(R - 0.01, 0.2, 0), new THREE.Vector3(R + 0.12, 0.19, 0), new THREE.Vector3(R + 0.17, 0.06, 0),
    new THREE.Vector3(R + 0.16, -0.08, 0), new THREE.Vector3(R + 0.1, -0.17, 0), new THREE.Vector3(R - 0.01, -0.19, 0),
  ]);
  const handle = new THREE.Mesh(new THREE.TubeGeometry(handleCurve, 64, 0.034, 20, false), glaze());
  (handle.material as THREE.MeshPhysicalMaterial).color.set(color);
  handle.name = "mug-tint";
  group.add(outer, inner, floor, base, rim, handle);
  group.rotation.x = 0.12; // slight top-down view so the opening is visible
  group.scale.setScalar(1.05);
  return { group, outer };
}

/** Products with their own 3D model instead of a shape built from the photo. */
export const MODELLED: MockupKind[] = ["cup", "phonecase", "tote", "cap"];

const texFrom = (canvas: HTMLCanvasElement, r: THREE.WebGLRenderer) => {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = r.capabilities.getMaxAnisotropy();
  return t;
};

/** Cuts a part of a painted square face (in % of the photo) into its own canvas. */
function crop(src: HTMLCanvasElement, x: number, y: number, w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.round((w / 100) * TEX); c.height = Math.round((h / 100) * TEX);
  c.getContext("2d")!.drawImage(src, (x / 100) * TEX, (y / 100) * TEX, c.width, c.height, 0, 0, c.width, c.height);
  return c;
}

function roundedRect(w: number, h: number, r: number) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + r, -h / 2);
  s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  s.lineTo(-w / 2 + r, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  return s;
}

/** Slim phone case: rounded shell with raised edges; the printed back (from the photo, camera cut-out included) faces the camera. */
function makePhoneCase(color: string, back: HTMLCanvasElement, r: THREE.WebGLRenderer) {
  const group = new THREE.Group();
  const W = 0.44, H = 0.84, D = 0.05;
  const shellMat = new THREE.MeshPhysicalMaterial({ color, roughness: 0.55, clearcoat: 0.3 });
  shellMat.name = "tint";
  const shell = new THREE.Mesh(new THREE.ExtrudeGeometry(roundedRect(W, H, 0.07), { depth: D, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 6, curveSegments: 24 }), shellMat);
  shell.position.z = -D / 2;
  // Screen side: dark glass set into the raised edge.
  const screen = new THREE.Mesh(new THREE.ShapeGeometry(roundedRect(W - 0.035, H - 0.035, 0.06), 24), new THREE.MeshPhysicalMaterial({ color: 0x0d0f14, roughness: 0.08, clearcoat: 1 }));
  screen.position.z = -D / 2 - 0.013;
  screen.rotation.y = Math.PI;
  // Printed back: the photo of the case back, cropped to the case.
  const art = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.02, H + 0.02), new THREE.MeshStandardMaterial({ map: texFrom(crop(back, 28.5, 9.5, 42, 80.5), r), transparent: true, alphaTest: 0.3, roughness: 0.45 }));
  art.position.z = D / 2 + 0.0135;
  group.add(shell, screen, art);
  group.scale.setScalar(1.1);
  return group;
}

/** Canvas tote: flat bag with some thickness; front and back are the real photos (handles included). */
function makeTote(color: string, front: HTMLCanvasElement, back: HTMLCanvasElement, r: THREE.WebGLRenderer) {
  const group = new THREE.Group();
  const D = 0.05;
  const face = (c: HTMLCanvasElement) => new THREE.MeshStandardMaterial({ map: texFrom(c, r), transparent: true, alphaTest: 0.35, roughness: 0.95, side: THREE.DoubleSide });
  const f = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), face(front));
  f.position.z = D / 2 + 0.001;
  const b = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), face(back));
  b.position.z = -D / 2 - 0.001;
  b.rotation.y = Math.PI;
  // Bag body between the two faces (photo body: x 16.5-82.5%, y 36-98%), so the sides show the canvas thickness.
  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.95 });
  bodyMat.name = "tint";
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.6, D), bodyMat);
  body.position.set(-0.005, 0.5 - 0.67, 0);
  group.add(body, f, b);
  return group;
}

/** Baseball cap: six-panel crown, top button and a curved brim; the design sits on the front panel. */
function makeCap(color: string, crown: HTMLCanvasElement, r: THREE.WebGLRenderer) {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ map: texFrom(crown, r), roughness: 0.9 });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.36, 96, 48, 0, Math.PI * 2, 0, Math.PI / 2), mat);
  dome.scale.set(1, 0.85, 1.08);
  const tint = () => { const m = new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide }); m.name = "tint"; return m; };
  const inner = new THREE.Mesh(new THREE.SphereGeometry(0.355, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), tint());
  inner.scale.copy(dome.scale);
  (inner.material as THREE.MeshStandardMaterial).side = THREE.BackSide;
  const button = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 12), tint());
  button.position.y = 0.36 * 0.85;
  // Brim: half-ellipse, gently curved and tilted down at the front.
  const brimShape = new THREE.Shape();
  brimShape.absellipse(0, 0, 0.34, 0.33, 0, Math.PI, false, 0);
  const brimGeo = new THREE.ExtrudeGeometry(brimShape, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: 48 });
  const pos = brimGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, pos.getZ(i) + 0.035 * (pos.getX(i) / 0.34) ** 2); // curve the sides down
  brimGeo.computeVertexNormals();
  const brim = new THREE.Mesh(brimGeo, tint());
  brim.rotation.x = Math.PI / 2 + 0.1; // lies flat, pointing forward and a little down
  brim.position.set(0, 0.035, 0.24); // back edge tucked under the crown
  group.add(dome, inner, button, brim);
  group.position.y = -0.12;
  group.rotation.x = 0.22; // a little from above, like the product photo
  group.scale.setScalar(1.25);
  return group;
}

/** Crown texture for the cap: color, panel seams and the front design (sphere u = 0.25 faces the camera). */
async function paintCapCrown(face: Face3D, p: Pick<Props, "color" | "ink" | "font" | "bold">) {
  const W = 2048, H = 1024;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = p.color; g.fillRect(0, 0, W, H);
  g.strokeStyle = "rgba(0,0,0,0.12)"; g.lineWidth = 4;
  for (let i = 0; i < 6; i++) { const x = ((0.25 + 1 / 12 + i / 6) % 1) * W; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
  const a = face.area;
  if (a) {
    const aw = W * 0.2, ah = H * 0.5, ax = 0.25 * W - aw / 2, ay = H * 0.48; // front panel, above the brim
    g.save();
    g.beginPath(); g.rect(ax - aw * 0.2, ay, aw * 1.4, ah); g.clip();
    const drawArt = async () => {
      if (!face.art?.url) return;
      try {
        const img = await loadImage(face.art.url);
        const w = (face.art.size / 100) * aw, h = w / (img.naturalWidth / img.naturalHeight || face.art.ratio || 1);
        g.drawImage(img, ax + (face.art.x / 100) * aw - w / 2, ay + (face.art.y / 100) * ah - h / 2, w, h);
      } catch { /* missing image: skip */ }
    };
    const drawText = () => {
      if (!face.text?.label) return;
      g.fillStyle = p.ink;
      g.font = `${p.bold ? 700 : 400} ${(face.text.size / 100) * aw}px ${p.font}`;
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(face.text.label, ax + (face.text.x / 100) * aw, ay + (face.text.y / 100) * ah);
    };
    if (face.top === "text") { await drawArt(); drawText(); } else { drawText(); await drawArt(); }
    g.restore();
  }
  return c;
}

/** Frees GPU memory of everything inside a group before it is rebuilt. */
function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    const mats = (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) as THREE.MeshStandardMaterial[];
    for (const mat of mats) { mat.map?.dispose(); mat.dispose(); }
  });
}

function makeHanger() {
  const wood = new THREE.MeshStandardMaterial({ color: 0xb98552, roughness: 0.55 });
  const wire = new THREE.MeshStandardMaterial({ color: 0xbdbdbd, roughness: 0.3, metalness: 0.8 });
  const group = new THREE.Group();
  const arm = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.24, 0.415, 0.0), new THREE.Vector3(0, 0.53, 0), new THREE.Vector3(0.24, 0.415, 0.0));
  group.add(new THREE.Mesh(new THREE.TubeGeometry(arm, 48, 0.012, 12, false), wood));
  const hook = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.47, 0), new THREE.Vector3(0, 0.53, 0), new THREE.Vector3(0.022, 0.565, 0), new THREE.Vector3(0.042, 0.545, 0),
  ]);
  group.add(new THREE.Mesh(new THREE.TubeGeometry(hook, 24, 0.004, 8, false), wire));
  return group;
}

/** WebGL view: the product built in 3D from its front and back photos, with the design printed on it. */
export default function Product3D(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const three = useRef<{
    renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; body: THREE.Group;
    front?: THREE.Mesh; back?: THREE.Mesh; shortsFront?: THREE.Mesh; shortsBack?: THREE.Mesh; kind?: MockupKind; photo?: string;
  } | null>(null);
  const angle = useRef(props.angle);
  angle.current = props.angle;

  // Scene setup (once).
  useEffect(() => {
    const el = host.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    el.appendChild(renderer.domElement);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 20);
    camera.position.set(0, 0.02, 2.75);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d6cf, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 1.5);
    key.position.set(-1.2, 1.4, 2.2);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xffffff, 0.6);
    rim.position.set(1.5, 0.5, -2);
    scene.add(rim);

    const body = new THREE.Group();
    scene.add(body);
    three.current = { renderer, scene, camera, body };

    const resize = () => {
      const w = el.clientWidth || 1;
      renderer.setSize(w, w, false);
      camera.aspect = 1;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    let raf = 0, current = angle.current;
    const loop = () => {
      current += (angle.current - current) * 0.18; // smooth follow
      body.rotation.y = THREE.MathUtils.degToRad(current);
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.MeshStandardMaterial | undefined;
        mat?.map?.dispose();
        mat?.dispose?.();
      });
      renderer.dispose();
      el.removeChild(renderer.domElement);
      three.current = null;
    };
  }, []);

  // Rebuild geometry when the product changes; repaint textures when the design or color changes.
  const { kind, faces, color, white, dark, ink, font, bold, shorts } = props;
  const sig = JSON.stringify({ faces, color, ink, font, bold, shorts });
  useEffect(() => {
    let cancelled = false;
    const t = three.current;
    if (!t) return;
    (async () => {
      const photos = `${faces.front.photo}|${faces.back.photo}|${shorts ? shorts.front.photo : ""}`;
      if (kind === "cup") {
        if (t.kind !== kind) {
          disposeTree(t.body);
          t.body.clear();
          const mug = makeMug(color);
          t.body.add(mug.group);
          t.front = mug.outer;
          t.back = undefined;
          t.body.position.y = 0;
          t.body.scale.setScalar(1);
          t.kind = kind;
          t.photo = photos;
        }
        // Keep the glaze color in step with the chosen cup color.
        t.body.traverse((o) => { if (o.name === "mug-tint" || o.name === "mug-inner") ((o as THREE.Mesh).material as THREE.MeshPhysicalMaterial).color.set(color); });
        const wrap = await paintMugWrap(faces.front, { color, ink, font, bold });
        if (cancelled || !t.front) return;
        const tex = new THREE.CanvasTexture(wrap);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = t.renderer.capabilities.getMaxAnisotropy();
        const m = t.front.material as THREE.MeshPhysicalMaterial;
        m.map?.dispose();
        m.map = tex;
        m.needsUpdate = true;
        return;
      }
      if (kind === "phonecase" || kind === "tote" || kind === "cap") {
        // Rebuilt on every change: these models are small, and their printed faces are part of the build.
        const opts = { color, white, dark, ink, font, bold };
        let group: THREE.Group;
        if (kind === "phonecase") group = makePhoneCase(color, await paintFace(faces.front, opts), t.renderer);
        else if (kind === "tote") {
          const [f, b] = await Promise.all([paintFace(faces.front, opts), paintFace(faces.back, opts)]);
          group = makeTote(color, f, b, t.renderer);
        } else group = makeCap(color, await paintCapCrown(faces.front, { color, ink, font, bold }), t.renderer);
        if (cancelled) { disposeTree(group); return; }
        disposeTree(t.body);
        t.body.clear();
        t.body.add(group);
        t.body.position.y = 0;
        t.body.scale.setScalar(1);
        t.front = undefined; t.back = undefined;
        t.kind = kind;
        t.photo = photos;
        return;
      }
      if (t.kind !== kind || t.photo !== photos || !t.front) {
        const hf = await heightmap(faces.front.photo, kind);
        if (cancelled) return;
        disposeTree(t.body);
        t.body.clear();
        const mat = () => new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, alphaTest: 0.2 });
        t.front = new THREE.Mesh(buildGeometry(hf), mat());
        // The back uses the front's outline mirrored (what you see from behind), turned round so it bulges out behind.
        // Both shells then meet exactly at the edges.
        t.back = new THREE.Mesh(buildGeometry(hf, true), mat());
        t.back.rotation.y = Math.PI;
        t.body.add(t.front, t.back);
        const hanging = kind === "tee" || kind === "sweatshirt" || kind === "hoodie" || kind === "jersey" || kind === "jersey-long" || kind === "polo" || kind === "shorts";
        if (hanging) t.body.add(makeHanger());
        t.body.position.y = hanging ? -0.06 : 0;
        t.shortsFront = undefined; t.shortsBack = undefined;
        if (shorts) {
          // Complete uniform: matching shorts hang below the jersey, and the whole set is scaled to fit.
          const hs = await heightmap(shorts.front.photo, "shorts");
          if (cancelled) return;
          const set = new THREE.Group();
          t.shortsFront = new THREE.Mesh(buildGeometry(hs), mat());
          t.shortsBack = new THREE.Mesh(buildGeometry(hs, true), mat());
          t.shortsBack.rotation.y = Math.PI;
          set.add(t.shortsFront, t.shortsBack);
          set.scale.setScalar(0.78);
          set.position.y = -0.86;
          t.body.add(set);
          t.body.scale.setScalar(0.62);
          t.body.position.y = 0.24;
        } else {
          t.body.scale.setScalar(1);
        }
        t.kind = kind;
        t.photo = photos;
      }
      const opts = { color, white, dark, ink, font, bold };
      const [fc, bc, sf, sb] = await Promise.all([
        paintFace(faces.front, opts), paintFace(faces.back, opts, faces.front.photo),
        shorts ? paintFace(shorts.front, opts) : null, shorts ? paintFace(shorts.back, opts, shorts.front.photo) : null,
      ]);
      if (cancelled || !t.front || !t.back) return;
      const pairs: [THREE.Mesh, HTMLCanvasElement][] = [[t.front, fc], [t.back, bc]];
      if (t.shortsFront && sf) pairs.push([t.shortsFront, sf]);
      if (t.shortsBack && sb) pairs.push([t.shortsBack, sb]);
      for (const [mesh, canvas] of pairs) {
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = t.renderer.capabilities.getMaxAnisotropy();
        const m = mesh.material as THREE.MeshStandardMaterial;
        m.map?.dispose();
        m.map = tex;
        m.needsUpdate = true;
      }
    })().catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, sig]);

  return <div ref={host} className="absolute inset-0" />;
}
