// ink: 3D models drawn as line drawings with three.js. Built for the Gaggia espresso machine and the cars on
// michaelboyd.works, and for any model drawn the same way.
//
// How it's drawn: every part is a fill the colour of the page, which hides whatever is behind it, plus its edges as
// lines. A crease is always drawn; an edge across a curved surface only when it's on the silhouette, so a cylinder
// shows its outline from any angle (each edge knows the two faces it joins and the shader checks which way they face).
// The lines are quads widened on screen, so they stay the same width at any size.
//
// What it does: it sways slowly; drag to turn it (a finger turns it sideways and still scrolls the page); the figure's
// button takes it apart, and parts get labels with leaders. Words in the post marked as parts
// (<span class="post-part" data-part="id">) light their part when pointed at, and the reverse. It draws only while
// it's on screen and the tab is showing; reduced motion keeps it still and draws only when something changes.
//
// three.js is passed in, never imported here, so a page loads it only once its figure is near the screen:
//
//   import { boot, createStage } from './ink.js';
//   const figure = document.querySelector('.post-scene[data-scene]');
//   boot(figure, (THREE) => {
//     const stage = createStage(THREE, figure, { autoClip: true });
//     const { box, cylinder } = stage.shapes;
//     new stage.Part('body').add(box(-5, 0, -5, 5, 4, 5)).finish();
//     new stage.Part('lamp', { explode: [0, 4, 0] }).add(cylinder(1, 2, { at: [0, 4, 0] })).finish();
//     stage.link('lamp', { label: 'the lamp' }); // labelled when apart; lights with .post-part[data-part="lamp"]
//     new stage.Part('road', { color: 0xd83a2e, lights: false }).line([[-6, 0, 6], [6, 0, 6]], { kind: 0 }).finish();
//     stage.fit();
//   });
//
// The figure: figure.post-scene[data-scene] holding canvas.scene-canvas, svg.scene-leaders, div.scene-labels and,
// if it comes apart, button.scene-toggle (any of the first three that's missing is made). ink.css styles them.
//
// API
//
// boot(figure, start, { rootMargin = '600px 0px', url = THREE_URL, phrases }) -> stop()
//   Once the figure is within rootMargin of the screen: imports three, checks for WebGL2 and calls start(THREE) (which
//   may be async). Any failure calls off(). stop() cancels it if it hasn't fired.
// off(figure, phrases = all .post-part) adds is-off to the figure (ink.css hides it) and is-plain to the words.
// createStage(THREE, figure, options) -> stage. Options, with the Gaggia's values as defaults:
//   ink 0xcfcdc7, lit 0xffffff (a lit part's lines), background 0x0c0c0d (clear colour and fills)
//   lineWidth 1.15, litWidth 1.7 (CSS px, times the device pixel ratio, itself capped at maxDpr 2)
//   crease 32 (degrees: sharper edges are always drawn, gentler ones only on the silhouette), merge 0 (cm: creases
//     running side by side closer than this are drawn as one, the sharper), bridge 0 (cm: a crease
//     that stops short and picks up again further on, its fold easing for a moment, is joined up across a gap up to
//     this long)
//   contours true (a curved surface's outline is a smooth contour that slides over it as the model turns, drawn only
//     where the surface meets the background or another piece of the model: a surface folding over itself, like a
//     bonnet's crown, shows no line that comes and goes with the angle; false: drawn on its mesh's edges, which jumps
//     from edge to edge)
//   fov 18, near 20, far 2000 (model units: the Gaggia is in cm), autoClip false (true: near/far follow the framing)
//   offset [0, 0, 0] (root's place on the turntable, to balance the model over its axis)
//   fillOffset null (how far fills sit back from their lines, as the polygon offset's factor; null: by the widest line,
//     see fillOffset below. A model with walls close behind one another, seen near edge-on, wants a small fixed one: the
//     wider offset lets lines just behind a wall show through it, in wedges along its edge)
//   frame { halfW: 21, halfH: 23, y: 20, apart: { halfW: 4, halfH: 3.5, y: 3 } } (until fit() is called)
//   restYaw -0.55, restPitch 0.2, pitchMin -0.08, pitchMax 0.85 (radians; pitch is dragged by mouse and pen only,
//     and by a finger too with touchPitch true, which wants the figure's touch-action none: the page won't scroll)
//   dragYaw 0.0085, dragPitch 0.006 (radians per px), keyStep 0.2 (arrow keys), spinMax 4, spinDecay 3.4 (inertia)
//   idle 4 (s before it settles), settle 1.8 (rate back to restPitch), swayPeriod 26 (s), swayAmplitude 0.065
//   explodeTime 0.8 (s), stagger 0.25 (the largest part delay), pinExplodes true (clicking a word takes it apart)
//   toggleText ['explode', 'assemble'], turn true (false: no dragging), units 1 (a centimetre in model units, for
//   the sight-line tolerances), phrases (default every .post-part[data-part]), reduced (default the media query),
//   powerPreference 'low-power'
//
// The stage:
//   THREE, figure, canvas, renderer, scene, camera, options, reduced
//   pivot (turns about y), root (in it, holds the model: everything built goes here unless told otherwise)
//   parts, byId (id -> [Part]), hitMeshes (fills that can be pointed at and that hide labels' anchors)
//   new stage.Part(id, opts) or stage.part(id, opts): a group in root with its own ink. opts: explode [x, y, z] (its
//     offset when apart), delay (0 to stagger: when it leaves), anchor [x, y, z] (where its label points), at [x, y, z]
//     (its group's place), parent (default root), and its ink: color, opacity, dash, width (× lineWidth), depthTest,
//     lights (false: stays its colour when lit).
//     part.add(geometry, { into, fill = true, ink = true | material, skip, crease, merge, bridge, material = stage.fill, hit = true })
//     part.line(points, { into, closed, kind = 2, ink })  part.sub(name, at) -> Group  part.finish() (call last)
//     part.group, part.ink, part.fills, part.lines, part.opacity (multiplies its inks'), part.move = (t) => {}
//     (replaces the explode offset with your own motion, t from 0 to 1)
//   stage.ink: material({ color, opacity, dash, width, depthTest, lights }), set(material, { same }), segments(),
//     pushSeg(), edgesInto(out, geometry, skip, crease, contours, merge, bridge), polylineInto(out, points, { closed, kind }),
//     geometry(out) -> InstancedBufferGeometry, mesh(out, material, parent = root) -> Mesh
//     Line kinds: 0 always drawn, 1 only on the silhouette, 2 fine detail at 0.8× width. dash is in model units, and
//     dashes a mesh's edges as well as polylines (edges chain along the straightest way, so a dash runs on).
//     Change an ink through set() (or part.opacity): its uniforms are rewritten every frame.
//   stage.fill, stage.fillBoth (double-sided, for open shells), fillMaterial(color, { side, transparent })
//   stage.shapes: prismY, prismZ, prismX, inset, holeY, roundRect, arc, lathe, cylinder, box, tube
//   stage.lettering(part, text, cx, y, z, h, gap, glyphs = GLYPHS): stroked text on the plane z, facing +z (GLYPHS
//     has only G A I C L S m a x; pass your own for more)
//   stage.glow(color, { size = 2.4, opacity = 1 }) -> an additive Sprite (lamps); glowTexture()
//   stage.link(key, { parts = [key], label }): parts lit together and by the words with data-part="key"; its label
//     shows when apart and when lit. stage.name(id, text): a label shown on pointing at the part when apart.
//   stage.label(key, text, { parts, at, object, show = 'manual' | 'apart' | 'always', priority = 0, keep = false })
//     and showLabel(key, 0..1). With options.labelCull, a shown label that would overlap a higher-priority one (or the
//     one lit, or the one focused) is hidden instead of moved off it, unless it's one to keep (a key place's); stage.focusLabel(key | null) shows one above all
//     (the one pointed at, or whose card is open).
//   stage.setLit(key | null) forces what's lit (null hands it back to pointing and the words); stage.lit
//   stage.explode { value, target }, setExplode(on)
//   stage.view { yaw, pitch, spin, lastInput }, stage.clock
//   stage.fit() frames what's in root (and it taken apart) at the rest pitch; fit(box3, { margin = 1.1, apart })
//     frames a Box3 in the pivot's space; fit({ halfW, halfH, y, apart: { halfW, halfH, y } }) or fit({ radius, y })
//     sets the framing outright.
//   stage.pick(clientX, clientY) -> { part, control, object, point } | null (control: the fill's userData.control)
//   stage.on(event, fn) -> off(). Events: 'frame' (dt, clock; return true to keep drawing under reduced motion),
//     'tap' (hit, event; return true if handled), 'press' (pointerdown event; return true to take that pointer for a
//     drag of the page's own, which the stage then ignores), 'explode' (on), 'lit' (key), 'view' (inView), 'resize' (w, h).
//     stage.onFrame(fn) is on('frame', fn).
//   stage.wake() draws a frame (and keeps going while anything moves); stage.resize(); stage.pause(on) stops drawing
//     (a scene covered by another) until unpaused
//   stage.clear() drops the model, its labels, links and hooks, and resets explode and lit, keeping the renderer for
//     the next model. stage.dispose() also releases the WebGL context and puts a fresh canvas in the figure, so
//     createStage can run on it again. Things added straight to pivot or scene are yours to dispose.
//
// Also exported, needing no stage: THREE_URL, segments, contourSet, shellsOf, pushSeg, edgesInto, polylineInto, lettering,
// GLYPHS, and shapes(THREE).

export const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.min.js';
const SVG = 'http://www.w3.org/2000/svg';

const DEFAULTS = Object.freeze({
  ink: 0xcfcdc7,
  lit: 0xffffff,
  background: 0x0c0c0d,
  lineWidth: 1.15,
  litWidth: 1.7,
  crease: 32,
  merge: 0,
  bridge: 0,
  contours: true,
  fov: 18,
  near: 20,
  far: 2000,
  autoClip: false,
  maxDpr: 2,
  offset: Object.freeze([0, 0, 0]),
  fillOffset: null,
  frame: Object.freeze({ halfW: 21, halfH: 23, y: 20, apart: Object.freeze({ halfW: 4, halfH: 3.5, y: 3 }) }),
  restYaw: -0.55,
  restPitch: 0.2,
  pitchMin: -0.08,
  pitchMax: 0.85,
  dragYaw: 0.0085,
  dragPitch: 0.006,
  keyStep: 0.2,
  spinMax: 4,
  spinDecay: 3.4,
  idle: 4,
  settle: 1.8,
  swayPeriod: 26,
  swayAmplitude: 0.065,
  explodeTime: 0.8,
  stagger: 0.25,
  pinExplodes: true,
  toggleText: Object.freeze(['explode', 'assemble']),
  turn: true,
  touchPitch: false,
  units: 1,
  powerPreference: 'low-power',
});

// MARK: Boot

export function boot(figure, start, { rootMargin = '600px 0px', url = THREE_URL, phrases } = {}) {
  if (!figure) return () => {};
  const io = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    io.disconnect();
    load();
  }, { rootMargin });
  io.observe(figure);
  async function load() {
    let THREE;
    try {
      THREE = await import(url);
    } catch (error) {
      console.error(error);
      return off(figure, phrases);
    }
    if (typeof WebGL2RenderingContext === 'undefined') return off(figure, phrases);
    try {
      await start(THREE);
    } catch (error) {
      console.error(error);
      off(figure, phrases);
    }
  }
  return () => io.disconnect();
}

export function off(figure, phrases = document.querySelectorAll('.post-part')) {
  figure.classList.add('is-off');
  phrases.forEach((el) => el.classList.add('is-plain'));
}

// MARK: Ink

const LINE_VERT = /* glsl */ `
  uniform vec2 uResolution;
  uniform float uWidth;
  attribute vec3 aStart;
  attribute vec3 aEnd;
  attribute vec3 aC0;
  attribute vec3 aC1;
  attribute float aKind;
  attribute vec2 aDist;
  varying float vDist;
  void main() {
    mat4 m = projectionMatrix * modelViewMatrix;
    vec4 s = m * vec4(aStart, 1.0);
    vec4 e = m * vec4(aEnd, 1.0);
    vec2 hres = uResolution * 0.5;
    vec2 ss = s.xy / s.w * hres;
    vec2 es = e.xy / e.w * hres;
    vec2 d = es - ss;
    if (aKind > 0.5 && aKind < 1.5) {
      // An edge across a curve is drawn only on the silhouette: where the surface folds out of sight, so the far
      // corners of its two faces land on the same side of it on screen.
      vec4 c0 = m * vec4(aC0, 1.0);
      vec4 c1 = m * vec4(aC1, 1.0);
      vec2 a = c0.xy / c0.w * hres - ss;
      vec2 b = c1.xy / c1.w * hres - ss;
      if ((d.x * a.y - d.y * a.x) * (d.x * b.y - d.y * b.x) < 0.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
    }
    float len = length(d);
    vec2 dir = len > 0.0001 ? d / len : vec2(1.0, 0.0);
    vec2 nrm = vec2(-dir.y, dir.x);
    float w = uWidth * (aKind > 1.5 ? 0.8 : 1.0);
    vec4 p = position.x < 0.5 ? s : e;
    vec2 off = (nrm * position.y + dir * (position.x * 2.0 - 1.0)) * w * 0.5;
    p.xy += off / hres * p.w;
    gl_Position = p;
    vDist = mix(aDist.x, aDist.y, position.x);
  }`;
// A smooth contour: where a curved surface turns from facing the eye to facing away, found inside each triangle
// from its corners' normals (smoothed across the gentle edges round them), so it slides across the surface as the
// model turns. A triangle the contour doesn't cross collapses to nothing.
const CONTOUR_VERT = /* glsl */ `
  uniform vec2 uResolution;
  uniform float uWidth;
  attribute vec3 aP0;
  attribute vec3 aP1;
  attribute vec3 aP2;
  attribute vec3 aN0;
  attribute vec3 aN1;
  attribute vec3 aN2;
  attribute float aShell;
  varying float vDist;
  varying float vShell;
  varying vec2 vSide;
  varying float vAcross;
  void main() {
    vec3 v0 = (modelViewMatrix * vec4(aP0, 1.0)).xyz;
    vec3 v1 = (modelViewMatrix * vec4(aP1, 1.0)).xyz;
    vec3 v2 = (modelViewMatrix * vec4(aP2, 1.0)).xyz;
    float g0 = dot(normalize(normalMatrix * aN0), -v0);
    float g1 = dot(normalize(normalMatrix * aN1), -v1);
    float g2 = dot(normalize(normalMatrix * aN2), -v2);
    bool f0 = g0 > 0.0, f1 = g1 > 0.0, f2 = g2 > 0.0;
    if (f0 == f1 && f1 == f2) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
    vec3 a, b;
    if (f0 == f1) { a = mix(v1, v2, g1 / (g1 - g2)); b = mix(v2, v0, g2 / (g2 - g0)); }
    else if (f1 == f2) { a = mix(v0, v1, g0 / (g0 - g1)); b = mix(v2, v0, g2 / (g2 - g0)); }
    else { a = mix(v0, v1, g0 / (g0 - g1)); b = mix(v1, v2, g1 / (g1 - g2)); }
    vec4 s = projectionMatrix * vec4(a, 1.0);
    vec4 e = projectionMatrix * vec4(b, 1.0);
    vec2 hres = uResolution * 0.5;
    vec2 d = e.xy / e.w * hres - s.xy / s.w * hres;
    float len = length(d);
    vec2 dir = len > 0.0001 ? d / len : vec2(1.0, 0.0);
    vec2 nrm = vec2(-dir.y, dir.x);
    vec4 p = position.x < 0.5 ? s : e;
    vec2 off = (nrm * position.y + dir * (position.x * 2.0 - 1.0)) * uWidth * 0.5;
    p.xy += off / hres * p.w;
    gl_Position = p;
    vDist = 0.0;
    vShell = aShell;
    vSide = nrm;
    vAcross = position.y * uWidth * 0.5;
  }`;
// A contour is kept where, just to either side of it, the pieces pass (uIds) show something other than its own piece:
// the background, or another piece in front or behind. Where both sides are its own piece, the surface is folding
// over itself (a bonnet's crown, a wing's haunch), and that line would come and go with the angle. Every fragment
// across the line looks from the line's middle, so a line is kept or dropped whole across its width.
const CONTOUR_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uWidth;
  uniform vec2 uResolution;
  uniform sampler2D uIds;
  varying float vShell;
  varying vec2 vSide;
  varying float vAcross;
  float idAt(vec2 px) {
    vec3 c = floor(texture2D(uIds, px / uResolution).rgb * 255.0 + 0.5);
    return c.r + c.g * 256.0 + c.b * 65536.0;
  }
  void main() {
    vec2 mid = gl_FragCoord.xy - vSide * vAcross;
    float own = floor(vShell + 0.5);
    bool other = false;
    for (int i = 0; i < 3; i++) {
      float d = uWidth * (0.5 + (i == 0 ? 1.0 : i == 1 ? 2.5 : 5.0));
      if (idAt(mid + vSide * d) != own || idAt(mid - vSide * d) != own) other = true;
    }
    if (!other) discard;
    gl_FragColor = vec4(uColor, uOpacity);
  }`;
// The pieces pass: each fill in the colour of its piece's number (shellsOf), 0 for none.
const ID_VERT = /* glsl */ `
  attribute float aShell;
  varying float vShell;
  void main() {
    vShell = aShell;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const ID_FRAG = /* glsl */ `
  varying float vShell;
  void main() {
    float id = floor(vShell + 0.5);
    gl_FragColor = vec4(mod(id, 256.0), mod(floor(id / 256.0), 256.0), floor(id / 65536.0), 255.0) / 255.0;
  }`;
const LINE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uDash;
  varying float vDist;
  void main() {
    if (uDash > 0.0 && mod(vDist, uDash * 2.0) > uDash) discard;
    gl_FragColor = vec4(uColor, uOpacity);
  }`;

const LABEL_GAP = 30; // px from a label's point to the label
const CULL_HOLD = 0.45; // s a crowded label stays hidden or shown once it changes (labelCull)

// Each line geometry gets its own copy of the quad: three.js frees a shared attribute's buffer when any one geometry
// using it is disposed, which would break the rest.
const QUAD = [0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0];
const QUAD_INDEX = [0, 1, 2, 0, 2, 3];

// Segments collect as flat arrays: start, end, the two control points, kind (0 crease, 1 silhouette-only, 2 fine
// detail) and distance along a dashed line.
export function segments() {
  return { s: [], e: [], c0: [], c1: [], kind: [], dist: [] };
}
// Triangles for smooth contours: each one's corners, their smoothed normals and its piece (shellsOf).
export function contourSet() {
  return { p0: [], p1: [], p2: [], n0: [], n1: [], n2: [], s: [] };
}

// A geometry's pieces: the shells its triangles make, joined where they share a corner (by position), each numbered
// once for the page; one number a vertex. Kept on the geometry, so asking again gives the same numbers.
let shells = 0;
export function shellsOf(geometry) {
  if (geometry.userData.shells) return geometry.userData.shells;
  const pos = geometry.getAttribute('position'), index = geometry.index;
  const keys = new Map(), weld = new Int32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const k = Math.round(pos.getX(i) * 2000) + ',' + Math.round(pos.getY(i) * 2000) + ',' + Math.round(pos.getZ(i) * 2000);
    let id = keys.get(k);
    if (id === undefined) { id = keys.size; keys.set(k, id); }
    weld[i] = id;
  }
  const parent = new Int32Array(keys.size);
  for (let i = 0; i < parent.length; i++) parent[i] = i;
  const find = (i) => {
    while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
    return i;
  };
  const count = index ? index.count : pos.count;
  for (let t = 0; t < count; t += 3) {
    const a = find(weld[index ? index.getX(t) : t]);
    for (let k = 1; k < 3; k++) {
      const b = find(weld[index ? index.getX(t + k) : t + k]);
      if (a !== b) parent[b] = a;
    }
  }
  const number = new Map(), out = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const r = find(weld[i]);
    if (!number.has(r)) { shells = (shells % 16777000) + 1; number.set(r, shells); }
    out[i] = number.get(r);
  }
  geometry.userData.shells = out;
  return out;
}
export function pushSeg(out, a, b, c0, c1, kind, d0 = 0, d1 = 0) {
  out.s.push(a[0], a[1], a[2]);
  out.e.push(b[0], b[1], b[2]);
  out.c0.push(c0[0], c0[1], c0[2]);
  out.c1.push(c1[0], c1[1], c1[2]);
  out.kind.push(kind);
  out.dist.push(d0, d1);
}

// The edges worth drawing on a mesh: creases sharper than `crease` degrees, and every other non-flat edge as a
// silhouette candidate. A crease runs on, edge to edge, for as long as it stays sharper than CREASE_RUN of that
// (through corners where only it goes on): a line that's sharp in places is drawn whole, not as dashes. skip(a, b)
// can drop creases that are only seams between two pieces of one surface. Given contours (from contourSet()), the
// curved surfaces' outlines go there as smooth contours instead of as candidates. Creases running side by side closer
// than `merge` (model units: a tight fillet's facets, the two sides of a shut line) are drawn as one (mergeDoubles).
// A crease that stops short of another is joined up to it across a gap up to `bridge` long (model units: bridgeGaps).
const CREASE_RUN = 0.625;
export function edgesInto(out, geometry, skip, crease = 32, contours = null, merge = 0, bridge = 0) {
  const cosCrease = Math.cos((crease * Math.PI) / 180), cosRun = Math.cos((crease * CREASE_RUN * Math.PI) / 180);
  const pos = geometry.getAttribute('position');
  const index = geometry.index;
  const keys = new Map(), P = [], weld = new Int32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = Math.round(x * 2000) + ',' + Math.round(y * 2000) + ',' + Math.round(z * 2000);
    let id = keys.get(k);
    if (id === undefined) { id = P.length / 3; keys.set(k, id); P.push(x, y, z); }
    weld[i] = id;
  }
  const count = index ? index.count : pos.count;
  const tris = [], normals = [], areas = [], pieces = [];
  const shell = contours ? shellsOf(geometry) : null;
  for (let t = 0; t < count; t += 3) {
    const a = weld[index ? index.getX(t) : t], b = weld[index ? index.getX(t + 1) : t + 1], c = weld[index ? index.getX(t + 2) : t + 2];
    if (a === b || b === c || a === c) continue;
    const ux = P[3 * b] - P[3 * a], uy = P[3 * b + 1] - P[3 * a + 1], uz = P[3 * b + 2] - P[3 * a + 2];
    const vx = P[3 * c] - P[3 * a], vy = P[3 * c + 1] - P[3 * a + 1], vz = P[3 * c + 2] - P[3 * a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-9) continue;
    tris.push(a, b, c);
    normals.push(nx / len, ny / len, nz / len);
    areas.push(len / 2);
    if (shell) pieces.push(shell[index ? index.getX(t) : t]);
  }
  const edges = new Map();
  for (let t = 0; t < tris.length / 3; t++) {
    for (let k = 0; k < 3; k++) {
      const u = tris[3 * t + k], v = tris[3 * t + ((k + 1) % 3)], w = tris[3 * t + ((k + 2) % 3)];
      const key = u < v ? u * 4194304 + v : v * 4194304 + u;
      let rec = edges.get(key);
      if (!rec) edges.set(key, (rec = [Math.min(u, v), Math.max(u, v), [], []]));
      rec[2].push(t);
      rec[3].push(w);
    }
  }
  // Each edge between two faces: its faces' dot (rec[4]) and whether it's drawn as a crease (rec[5]). Runs: edges
  // sharper than cosRun, chained through corners where just two of them meet; a run with any crease in it is all
  // crease.
  const runs = new Map(); // corner -> its edges sharper than cosRun
  for (const rec of edges.values()) {
    const ts = rec[2];
    if (ts.length !== 2) { rec[5] = true; continue; }
    const [p, q] = ts;
    rec[4] = normals[3 * p] * normals[3 * q] + normals[3 * p + 1] * normals[3 * q + 1] + normals[3 * p + 2] * normals[3 * q + 2];
    rec[5] = rec[4] < cosCrease;
    if (rec[4] < cosRun) for (const c of [rec[0], rec[1]]) (runs.get(c) || runs.set(c, []).get(c)).push(rec);
  }
  const ran = new Set();
  for (const rec of edges.values()) {
    if (!rec[5] || rec[2].length !== 2 || ran.has(rec)) continue;
    ran.add(rec);
    for (let end of [rec[0], rec[1]]) {
      let prev = rec;
      for (;;) {
        const list = runs.get(end);
        if (!list || list.length !== 2) break;
        const next = list[0] === prev ? list[1] : list[0];
        if (ran.has(next)) break;
        ran.add(next);
        next[5] = true;
        end = next[0] === end ? next[1] : next[0];
        prev = next;
      }
    }
  }
  if (bridge > 0) bridgeGaps(edges, P, bridge, Math.cos((crease * BRIDGE_FOLD * Math.PI) / 180));
  const at = (i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
  let draw = []; // [u, v, kind, w0, w1, how sharp (degrees; an open edge 180)]
  for (const [u, v, ts, ws, dot, isCrease] of edges.values()) {
    let kind = 0;
    if (ts.length === 2) {
      if (dot > 0.99985) continue;
      kind = isCrease ? 0 : 1;
      if (kind === 1 && contours) continue;
    }
    if (kind === 0 && skip && skip(at(u), at(v))) continue;
    draw.push([u, v, kind, ws[0], ws[1], ts.length === 2 ? (Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI : 180]);
  }
  if (merge > 0) draw = mergeDoubles(draw, P, merge, tris, normals);
  const dist = chainDistances(draw, P);
  for (let i = 0; i < draw.length; i++) {
    const [u, v, kind, w0, w1] = draw[i];
    const a = at(u), b = at(v);
    if (kind === 1) pushSeg(out, a, b, at(w0), at(w1), 1, dist[2 * i], dist[2 * i + 1]);
    else pushSeg(out, a, b, a, a, 0, dist[2 * i], dist[2 * i + 1]);
  }
  if (contours) contoursInto(contours, tris, normals, areas, pieces, P, edges);
}

// A crease whose fold eases for a moment drops off and picks up again further on, so a body line shows a gap. From
// each loose end (a corner with just one line), the walk goes on along the edge that best carries on its way (one
// still folded at least BRIDGE_FOLD of the crease angle, and turned no more than about 45 degrees), for up to
// `reach`. If it meets another loose end, the edges walked are drawn and the two join up; if not, nothing changes.
const BRIDGE_FOLD = 0.2;
function bridgeGaps(edges, P, reach, cosFold) {
  const at = new Map(), lines = new Map();
  for (const rec of edges.values()) {
    for (const c of [rec[0], rec[1]]) {
      (at.get(c) || at.set(c, []).get(c)).push(rec);
      if (rec[5]) lines.set(c, (lines.get(c) || 0) + 1);
    }
  }
  const way = (a, b) => {
    const x = P[3 * b] - P[3 * a], y = P[3 * b + 1] - P[3 * a + 1], z = P[3 * b + 2] - P[3 * a + 2];
    const l = Math.hypot(x, y, z) || 1e-9;
    return [x / l, y / l, z / l, l];
  };
  const loose = [];
  for (const rec of edges.values()) {
    if (!rec[5]) continue;
    if (lines.get(rec[0]) === 1) loose.push([rec[1], rec[0], rec]);
    if (lines.get(rec[1]) === 1) loose.push([rec[0], rec[1], rec]);
  }
  for (const [from, end, rec] of loose) {
    if (lines.get(end) !== 1) continue;  // joined up already, from its other side
    let d = way(from, end), cur = end, prev = rec, len = 0;
    const walked = [];
    while (len < reach) {
      let best = null, bestCos = 0.7, next = null;
      for (const e of at.get(cur)) {
        if (e === prev || e[5] || e[2].length !== 2 || e[4] > cosFold) continue;
        const v = way(cur, e[0] === cur ? e[1] : e[0]), c = v[0] * d[0] + v[1] * d[1] + v[2] * d[2];
        if (c > bestCos) { best = e; bestCos = c; next = v; }
      }
      if (!best) break;
      walked.push(best);
      len += next[3];
      cur = best[0] === cur ? best[1] : best[0];
      if (lines.get(cur) > 1) break;  // the side of another line: joining it there would make a fork
      if (lines.get(cur) === 1) {
        for (const e of walked) {
          e[5] = true;
          for (const c of [e[0], e[1]]) lines.set(c, (lines.get(c) || 0) + 1);
        }
        break;
      }
      const m = Math.hypot(d[0] + next[0], d[1] + next[1], d[2] + next[2]) || 1e-9;  // the way so far, eased
      d = [(d[0] + next[0]) / m, (d[1] + next[1]) / m, (d[2] + next[2]) / m];
      prev = best;
    }
  }
}

// Creases side by side, closer than `near`, drawn as one. Creases chain into runs (through corners where just two
// meet); runs are taken sharpest first (by their length-weighted angle), and one goes when most of it (60%) lies within
// `near` of a run already kept, running alongside it. Deciding a run at a time keeps each line whole: it never steps
// from one facet's edge to the next. The run kept is moved to halfway between itself and the nearest it stands for, and
// lifted off the surface by half their distance apart: drawn on one side of a shut line, or down in the gap, it would
// hide behind an edge seen across the gap from low down, and come and go in dashes.
function mergeDoubles(draw, P, near, tris, normals) {
  const idx = [];
  draw.forEach((d, i) => { if (d[2] === 0) idx.push(i); });
  const ends = new Map();
  for (const i of idx) for (const p of [draw[i][0], draw[i][1]]) (ends.get(p) || ends.set(p, []).get(p)).push(i);
  const runOf = new Map(), runs = [];
  for (const i of idx) {
    if (runOf.has(i)) continue;
    const list = [i];
    runOf.set(i, runs.length);
    for (let k = 0; k < list.length; k++) {
      for (const p of [draw[list[k]][0], draw[list[k]][1]]) {
        const at = ends.get(p);
        if (at.length === 2) for (const j of at) if (!runOf.has(j)) { runOf.set(j, runs.length); list.push(j); }
      }
    }
    runs.push(list);
  }
  const seg = (i) => {
    const a = 3 * draw[i][0], b = 3 * draw[i][1];
    const d = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]];
    return { a, d, len: Math.hypot(d[0], d[1], d[2]) || 1e-9 };
  };
  const score = runs.map((list) => {
    let w = 0, l = 0;
    for (const i of list) { const { len } = seg(i); w += len * draw[i][5]; l += len; }
    return [w / l, l];
  });
  const order = runs.map((_, r) => r).sort((x, y) => score[y][0] - score[x][0] || score[y][1] - score[x][1]);
  const cell = near * 1.5, step = near / 2;
  const grid = new Map();
  const key = (x, y, z) => Math.floor(x / cell) * 73856093 ^ Math.floor(y / cell) * 19349663 ^ Math.floor(z / cell) * 83492791;
  const samples = (i, fn) => {
    const { a, d, len } = seg(i);
    const n = Math.min(512, Math.max(1, Math.ceil(len / step)));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      fn(P[a] + d[0] * t, P[a + 1] + d[1] * t, P[a + 2] + d[2] * t);
    }
  };
  const near2 = near * near;
  const alongside = (x, y, z, i) => {  // a kept crease within near of (x, y, z), running the way crease i does
    const s = seg(i);
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const list = grid.get(((cx + dx) * 73856093) ^ ((cy + dy) * 19349663) ^ ((cz + dz) * 83492791));
      if (!list) continue;
      for (const j of list) {
        const o = seg(j);
        const cos = (s.d[0] * o.d[0] + s.d[1] * o.d[1] + s.d[2] * o.d[2]) / (s.len * o.len);
        if (Math.abs(cos) < 0.9) continue;
        const px = x - P[o.a], py = y - P[o.a + 1], pz = z - P[o.a + 2];
        const t = Math.max(0, Math.min(1, (px * o.d[0] + py * o.d[1] + pz * o.d[2]) / (o.len * o.len)));
        const ex = px - o.d[0] * t, ey = py - o.d[1] * t, ez = pz - o.d[2] * t;
        if (ex * ex + ey * ey + ez * ez < near2) return true;
      }
    }
    return false;
  };
  const gone = new Set();
  for (const r of order) {
    let all = 0, beside = 0;
    for (const i of runs[r]) samples(i, (x, y, z) => { all++; if (alongside(x, y, z, i)) beside++; });
    if (beside >= 0.6 * all) { for (const i of runs[r]) gone.add(i); continue; }
    for (const i of runs[r]) {
      const cells = new Set();
      samples(i, (x, y, z) => cells.add(key(x, y, z)));
      for (const c of cells) (grid.get(c) || grid.set(c, []).get(c)).push(i);
    }
  }
  // Each kept crease's corners: to halfway to the nearest dropped crease running alongside, then lifted by half the gap.
  const dropped = new Map();
  for (const i of gone) {
    const cells = new Set();
    samples(i, (x, y, z) => cells.add(key(x, y, z)));
    for (const c of cells) (dropped.get(c) || dropped.set(c, []).get(c)).push(i);
  }
  if (dropped.size) {
    const vn = new Float64Array(P.length);
    for (let t = 0; t < tris.length / 3; t++) {
      for (let k = 0; k < 3; k++) {
        const v = 3 * tris[3 * t + k];
        vn[v] += normals[3 * t]; vn[v + 1] += normals[3 * t + 1]; vn[v + 2] += normals[3 * t + 2];
      }
    }
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const found = new Map();  // corner -> offsets to the nearest point of each dropped crease alongside
    for (let i = 0; i < draw.length; i++) {
      if (gone.has(i) || draw[i][2] !== 0) continue;
      const s = seg(i);
      for (const v of [draw[i][0], draw[i][1]]) {
        if (found.has(v)) continue;
        const x = P[3 * v], y = P[3 * v + 1], z = P[3 * v + 2];
        const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
        const pts = [[0, 0, 0]];  // offsets to the nearest point of each dropped crease alongside
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
          const list = dropped.get(((cx + dx) * 73856093) ^ ((cy + dy) * 19349663) ^ ((cz + dz) * 83492791));
          if (!list) continue;
          for (const j of list) {
            const o = seg(j);
            const cos = (s.d[0] * o.d[0] + s.d[1] * o.d[1] + s.d[2] * o.d[2]) / (s.len * o.len);
            if (Math.abs(cos) < 0.9) continue;
            const px = x - P[o.a], py = y - P[o.a + 1], pz = z - P[o.a + 2];
            const t = Math.max(0, Math.min(1, (px * o.d[0] + py * o.d[1] + pz * o.d[2]) / (o.len * o.len)));
            const ex = px - o.d[0] * t, ey = py - o.d[1] * t, ez = pz - o.d[2] * t, e2 = ex * ex + ey * ey + ez * ez;
            if (e2 < near2) pts.push([-ex, -ey, -ez]);
          }
        }
        if (pts.length > 1) found.set(v, pts);
      }
    }
    const nb = new Map();  // kept corner -> the kept corners it's joined to
    for (let i = 0; i < draw.length; i++) {
      if (gone.has(i) || draw[i][2] !== 0) continue;
      const [a, b] = draw[i];
      (nb.get(a) || nb.set(a, []).get(a)).push(b);
      (nb.get(b) || nb.set(b, []).get(b)).push(a);
    }
    // The nearest of those on the side the corner before it went (walking along the line), else the nearest: a line
    // with dropped ones both sides of it (down in a shut line's gap) keeps to one, not stepping from side to side.
    const to = new Map(), way = new Map();  // corner -> where it goes; corner -> the offset it took
    const take = (v, prev) => {
      const pts = found.get(v);
      let mb = null;
      for (const q of pts) {
        if (q === pts[0] || (prev && dot(q, prev) <= 0)) continue;
        if (!mb || dot(q, q) < dot(mb, mb)) mb = q;
      }
      if (!mb) for (const q of pts) if (q !== pts[0] && (!mb || dot(q, q) < dot(mb, mb))) mb = q;
      const l = Math.hypot(vn[3 * v], vn[3 * v + 1], vn[3 * v + 2]) || 1, lift = Math.sqrt(dot(mb, mb)) / 2;
      to.set(v, [0, 1, 2].map((c) => P[3 * v + c] + mb[c] / 2 + (vn[3 * v + c] / l) * lift));
      way.set(v, mb);
    };
    for (const v0 of found.keys()) {
      if (to.has(v0)) continue;
      take(v0, null);
      for (const queue = [v0]; queue.length;) {
        const u = queue.shift();
        for (const v of nb.get(u) || []) if (found.has(v) && !to.has(v)) { take(v, way.get(u)); queue.push(v); }
      }
    }
    // A kept corner with none alongside, between corners moved (a sliver's corner, down in the gap, on a step in the
    // line): to the middle of them, or the line would dip back into the gap there and break.
    for (const [v, list] of nb) {
      if (to.has(v) || list.length < 2 || !list.every((u) => to.has(u))) continue;
      const m = [0, 0, 0];
      for (const u of list) for (let c = 0; c < 3; c++) m[c] += to.get(u)[c] / list.length;
      to.set(v, m);
    }
    for (const [v, p] of to) { P[3 * v] = p[0]; P[3 * v + 1] = p[1]; P[3 * v + 2] = p[2]; }
  }
  return draw.filter((_, i) => !gone.has(i));
}

// Each triangle's corners get the normal of the surface round them: the faces meeting there that join it across
// edges not drawn as creases (so a crease keeps two normals, one for each side), weighted by area. Corners joined
// across a gentle edge share theirs, so a contour runs on from one triangle into the next without a break. Flat
// triangles (all three corners alike) are left out: a contour crosses them only edge on.
function contoursInto(out, tris, normals, areas, pieces, P, edges) {
  const T = tris.length / 3;
  const parent = new Int32Array(3 * T);
  for (let i = 0; i < parent.length; i++) parent[i] = i;
  const find = (i) => {
    while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
    return i;
  };
  const corner = (t, v) => 3 * t + (tris[3 * t] === v ? 0 : tris[3 * t + 1] === v ? 1 : 2);
  const join = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[a] = b; };
  for (const [u, v, ts, , , isCrease] of edges.values()) {
    if (ts.length !== 2 || isCrease) continue;
    const [p, q] = ts;
    join(corner(p, u), corner(q, u));
    join(corner(p, v), corner(q, v));
  }
  const sum = new Float64Array(9 * T);
  for (let c = 0; c < 3 * T; c++) {
    const r = find(c), t = (c / 3) | 0, w = areas[t];
    sum[3 * r] += normals[3 * t] * w;
    sum[3 * r + 1] += normals[3 * t + 1] * w;
    sum[3 * r + 2] += normals[3 * t + 2] * w;
  }
  const n = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let t = 0; t < T; t++) {
    let flat = true;
    for (let k = 0; k < 3; k++) {
      const r = find(3 * t + k);
      const x = sum[3 * r], y = sum[3 * r + 1], z = sum[3 * r + 2], l = Math.hypot(x, y, z) || 1;
      n[3 * k] = x / l; n[3 * k + 1] = y / l; n[3 * k + 2] = z / l;
      if (n[3 * k] * normals[3 * t] + n[3 * k + 1] * normals[3 * t + 1] + n[3 * k + 2] * normals[3 * t + 2] < 0.99985) flat = false;
    }
    if (flat) continue;
    const keys = [['p0', 'n0'], ['p1', 'n1'], ['p2', 'n2']];
    for (let k = 0; k < 3; k++) {
      const v = tris[3 * t + k];
      out[keys[k][0]].push(P[3 * v], P[3 * v + 1], P[3 * v + 2]);
      out[keys[k][1]].push(n[3 * k], n[3 * k + 1], n[3 * k + 2]);
    }
    out.s.push(pieces[t]);
  }
}

// Distances along a mesh's edges, so a dashed ink dashes them too (a dash needs a distance that runs on from one
// segment to the next). Edges of one kind are chained end to end, each chain going on the straightest way (never
// turning more than 60°), and the distance runs along each chain. Returns [at u, at v] for each edge.
function chainDistances(draw, P) {
  const dist = new Float32Array(draw.length * 2);
  const ends = new Map();
  draw.forEach(([u, v], i) => {
    for (const p of [u, v]) {
      const list = ends.get(p);
      if (list) list.push(i); else ends.set(p, [i]);
    }
  });
  const used = new Uint8Array(draw.length);
  const dir = (from, to) => {
    const x = P[3 * to] - P[3 * from], y = P[3 * to + 1] - P[3 * from + 1], z = P[3 * to + 2] - P[3 * from + 2];
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l, l];
  };
  // From vertex p, arrived at heading d: the straightest unused edge of this kind, or -1.
  const onward = (p, d, kind) => {
    let best = -1, bestDot = 0.5;
    for (const j of ends.get(p)) {
      if (used[j] || draw[j][2] !== kind) continue;
      const q = draw[j][0] === p ? draw[j][1] : draw[j][0];
      const e = dir(p, q);
      const dot = e[0] * d[0] + e[1] * d[1] + e[2] * d[2];
      if (dot > bestDot) { bestDot = dot; best = j; }
    }
    return best;
  };
  // Walk on from vertex `from` along edge-chain links, collecting [edge, start vertex] in order.
  const walk = (from, d, kind) => {
    const steps = [];
    let p = from, j;
    while ((j = onward(p, d, kind)) >= 0) {
      used[j] = 1;
      const q = draw[j][0] === p ? draw[j][1] : draw[j][0];
      steps.push([j, p]);
      d = dir(p, q);
      p = q;
    }
    return steps;
  };
  for (let i = 0; i < draw.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const [u, v, kind] = draw[i];
    const d = dir(u, v);
    const ahead = walk(v, d, kind);
    const behind = walk(u, [-d[0], -d[1], -d[2]], kind).reverse().map(([j, p]) => [j, draw[j][0] === p ? draw[j][1] : draw[j][0]]);
    let s = 0;
    for (const [j, p] of [...behind, [i, u], ...ahead]) {
      const len = dir(draw[j][0], draw[j][1])[3];
      const forward = draw[j][0] === p;
      dist[2 * j + (forward ? 0 : 1)] = s;
      dist[2 * j + (forward ? 1 : 0)] = s + len;
      s += len;
    }
  }
  return dist;
}

// A polyline drawn as is (decals, the floor), kind 2 for fine detail. Distances run along it for dashes.
export function polylineInto(out, pts, { closed = false, kind = 2 } = {}) {
  let d = 0;
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    pushSeg(out, a, b, a, a, kind, d, d + len);
    d += len;
  }
}

// MARK: Lettering

// Stroked lettering: [width, strokes] per glyph, in a 1-unit cap height.
export const GLYPHS = Object.freeze({
  G: [0.62, [[[0.62, 0.8], [0.52, 0.95], [0.34, 1], [0.16, 0.96], [0.04, 0.82], [0, 0.6], [0, 0.4], [0.04, 0.18], [0.16, 0.04], [0.34, 0], [0.52, 0.04], [0.62, 0.18], [0.62, 0.45], [0.36, 0.45]]]],
  A: [0.62, [[[0, 0], [0.31, 1], [0.62, 0]], [[0.12, 0.36], [0.5, 0.36]]]],
  I: [0, [[[0, 0], [0, 1]]]],
  C: [0.6, [[[0.6, 0.8], [0.5, 0.95], [0.32, 1], [0.15, 0.96], [0.04, 0.82], [0, 0.6], [0, 0.4], [0.04, 0.18], [0.15, 0.04], [0.32, 0], [0.5, 0.04], [0.6, 0.2]]]],
  L: [0.5, [[[0, 1], [0, 0], [0.5, 0]]]],
  S: [0.56, [[[0.56, 0.84], [0.44, 0.97], [0.24, 1], [0.07, 0.92], [0.02, 0.76], [0.1, 0.6], [0.28, 0.52], [0.46, 0.44], [0.56, 0.28], [0.52, 0.1], [0.36, 0], [0.14, 0], [0, 0.14]]]],
  m: [0.62, [[[0, 0], [0, 0.62]], [[0, 0.46], [0.1, 0.6], [0.22, 0.62], [0.31, 0.5], [0.31, 0]], [[0.31, 0.5], [0.4, 0.6], [0.52, 0.62], [0.62, 0.48], [0.62, 0]]]],
  a: [0.46, [[[0.46, 0.62], [0.46, 0]], [[0.46, 0.48], [0.34, 0.61], [0.16, 0.62], [0.03, 0.5], [0, 0.31], [0.03, 0.12], [0.16, 0], [0.34, 0.01], [0.46, 0.14]]]],
  x: [0.46, [[[0, 0], [0.46, 0.62]], [[0, 0.62], [0.46, 0]]]],
});
// Lettering centred on cx, baseline y, on the plane z (facing +z), drawn as the part's lines; returns its width.
// Characters without a glyph are left out.
export function lettering(part, text, cx, y, z, h, gap, glyphs = GLYPHS) {
  const chars = [...text].filter((ch) => glyphs[ch]);
  const width = chars.reduce((w, ch, i) => w + glyphs[ch][0] * h + (i ? gap * h : 0), 0);
  let x = cx - width / 2;
  for (const ch of chars) {
    const [w, strokes] = glyphs[ch];
    for (const stroke of strokes) part.line(stroke.map(([u, v]) => [x + u * h, y + v * h, z]));
    x += w * h + gap * h;
  }
  return width;
}

// MARK: Shapes

export function shapes(THREE) {
  const { Vector2, Vector3 } = THREE;
  const v2 = (u, v) => new Vector2(u, v);
  const pointAlong = (g, dir) => {
    if (dir) g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(...dir).normalize()));
  };
  // A prism standing up from y0 to y1; its outline in plan, as [x, z] points.
  function prismY(pts, y0, y1, holes = [], curveSegments = 10) {
    const shape = new THREE.Shape(pts.map(([x, z]) => v2(x, -z)));
    holes.forEach((h) => shape.holes.push(h instanceof THREE.Path ? h : new THREE.Path(h.map(([x, z]) => v2(x, -z)))));
    const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false, curveSegments });
    g.rotateX(-Math.PI / 2);
    g.translate(0, y0, 0);
    return g;
  }
  // A prism along z from z0 to z1; its outline as [x, y] points.
  function prismZ(pts, z0, z1, holes = [], curveSegments = 10) {
    const shape = new THREE.Shape(pts.map(([x, y]) => v2(x, y)));
    holes.forEach((h) => shape.holes.push(h instanceof THREE.Path ? h : new THREE.Path(h.map(([x, y]) => v2(x, y)))));
    const g = new THREE.ExtrudeGeometry(shape, { depth: z1 - z0, bevelEnabled: false, curveSegments });
    g.translate(0, 0, z0);
    return g;
  }
  // A prism across, from x0 to x1; its outline in side view, as [z, y] points.
  function prismX(pts, x0, x1, curveSegments = 10) {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([z, y]) => v2(z, y))), { depth: x1 - x0, bevelEnabled: false, curveSegments });
    g.rotateY(-Math.PI / 2);
    g.translate(x1, 0, 0);
    return g;
  }
  // A convex outline in plan, moved in by d.
  function inset(pts, d) {
    let area = 0;
    pts.forEach(([x0, z0], i) => { const [x1, z1] = pts[(i + 1) % pts.length]; area += x0 * z1 - x1 * z0; });
    const s = Math.sign(area);
    const lines = pts.map(([x0, z0], i) => {
      const [x1, z1] = pts[(i + 1) % pts.length];
      const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
      return [x0 - (dz / len) * s * d, z0 + (dx / len) * s * d, dx, dz];
    });
    return lines.map(([px, pz, dx, dz], i) => {
      const [qx, qz, ex, ez] = lines[(i + lines.length - 1) % lines.length];
      const cross = ex * dz - ez * dx;
      if (Math.abs(cross) < 1e-9) return [px, pz];
      const t = ((px - qx) * dz - (pz - qz) * dx) / cross;
      return [qx + ex * t, qz + ez * t];
    });
  }
  // A circle as a hole, in prismY's plan coordinates.
  const holeY = (x, z, r) => new THREE.Path().absarc(x, -z, r, 0, Math.PI * 2, true);
  // A rectangle with rounded corners, as points.
  function roundRect(x0, z0, x1, z1, r, seg = 4) {
    const pts = [];
    const corner = (cx, cz, a0) => {
      for (let i = 0; i <= seg; i++) {
        const a = a0 + (i / seg) * (Math.PI / 2);
        pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
      }
    };
    corner(x1 - r, z1 - r, 0);
    corner(x0 + r, z1 - r, Math.PI / 2);
    corner(x0 + r, z0 + r, Math.PI);
    corner(x1 - r, z0 + r, (3 * Math.PI) / 2);
    return pts;
  }
  // An arc of radius r around [cx, cz] from angle a0 to a1, as n + 1 points.
  const arc = (r, a0, a1, n = 16, cx = 0, cz = 0) => Array.from({ length: n + 1 }, (_, k) => {
    const a = a0 + ((a1 - a0) * k) / n;
    return [cx + r * Math.cos(a), cz + r * Math.sin(a)];
  });
  // Turned parts: a profile of [radius, height] points spun around y, then moved and pointed along `dir`.
  function lathe(profile, { at = [0, 0, 0], dir = null, segments = 40 } = {}) {
    const g = new THREE.LatheGeometry(profile.map(([r, y]) => v2(Math.max(r, 0), y)), segments);
    pointAlong(g, dir);
    g.translate(...at);
    return g;
  }
  function cylinder(r, h, { at = [0, 0, 0], dir = null, segments = 32, r2 = r } = {}) {
    const g = new THREE.CylinderGeometry(r2, r, h, segments);
    g.translate(0, h / 2, 0);
    pointAlong(g, dir);
    g.translate(...at);
    return g;
  }
  function box(x0, y0, z0, x1, y1, z1) {
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return g;
  }
  function tube(points, r, { segments = 48, radial = 12 } = {}) {
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new Vector3(...p))), segments, r, radial, false);
  }
  return { prismY, prismZ, prismX, inset, holeY, roundRect, arc, lathe, cylinder, box, tube };
}

// MARK: Stage

export function createStage(THREE, figure, opts = {}) {
  const { Vector2, Vector3 } = THREE;
  const options = { ...DEFAULTS, ...opts };
  const reduced = options.reduced ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
  const phrases = [...(options.phrases ?? document.querySelectorAll('.post-part[data-part]'))];
  const abort = new AbortController();
  const signal = abort.signal;

  // The figure's layers, made if the markup leaves one out.
  const made = [];
  const layer = (selector, make, first = false) => {
    let el = figure.querySelector(selector);
    if (!el) {
      el = make();
      if (first) figure.prepend(el); else figure.append(el);
      made.push(el);
    }
    return el;
  };
  const canvas = layer('.scene-canvas', () => {
    const c = document.createElement('canvas');
    c.className = 'scene-canvas';
    return c;
  }, true);
  const leaderLayer = layer('.scene-leaders', () => {
    const s = document.createElementNS(SVG, 'svg');
    s.setAttribute('class', 'scene-leaders');
    s.setAttribute('aria-hidden', 'true');
    return s;
  });
  const labelLayer = layer('.scene-labels', () => {
    const d = document.createElement('div');
    d.className = 'scene-labels';
    d.setAttribute('aria-hidden', 'true');
    return d;
  });
  const toggle = figure.querySelector('.scene-toggle');

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: options.powerPreference });
  renderer.setClearColor(options.background, 1);
  let lost = false, disposed = false;
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    lost = true;
    cancelAnimationFrame(raf);
    raf = 0;
    off(figure, phrases);
  }, { signal });

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(options.fov, 1, options.near, options.far);
  const pivot = new THREE.Group(); // turns
  const root = new THREE.Group(); // the model, moved on the pivot to balance it
  root.position.set(...options.offset);
  scene.add(pivot);
  pivot.add(root);

  // Events: hooks run in the order added; emit says whether any returned true.
  const hooks = new Map();
  function on(name, fn) {
    if (!hooks.has(name)) hooks.set(name, new Set());
    hooks.get(name).add(fn);
    return () => { hooks.get(name)?.delete(fn); };
  }
  function emit(name, ...args) {
    let any = false;
    const set = hooks.get(name);
    if (set) for (const fn of set) if (fn(...args)) any = true;
    return any;
  }

  // MARK: Ink

  const resolution = new Vector2(1, 1);
  const rgb = (hex) => new Vector3(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
  const inks = new Set();
  let dpr = 1;

  // An ink's look lives in its userData.ink and is written to its uniforms every frame (lit or not, its part's
  // opacity), so change it through set().
  function material({ color = options.ink, opacity = 1, dash = 0, width = 1, depthTest = true, lights = true } = {}) {
    const m = new THREE.ShaderMaterial({
      uniforms: {
        uResolution: { value: resolution },
        uWidth: { value: options.lineWidth * dpr * width },
        uColor: { value: rgb(color) },
        uOpacity: { value: opacity },
        uDash: { value: dash },
      },
      vertexShader: LINE_VERT,
      fragmentShader: LINE_FRAG,
      transparent: true,
      depthTest,
      depthWrite: false,
    });
    m.userData.ink = { color: rgb(color), opacity, dash, width, lights, owner: null };
    inks.add(m);
    m.addEventListener('dispose', () => inks.delete(m)); // a model taken out piece by piece doesn't leave its inks
    return m;
  }
  function setInk(m, { color, opacity, dash, width, lights } = {}) {
    const s = m.userData.ink;
    if (color !== undefined) s.color = rgb(color);
    if (opacity !== undefined) s.opacity = opacity;
    if (dash !== undefined) s.dash = dash;
    if (width !== undefined) s.width = width;
    if (lights !== undefined) s.lights = lights;
    wake();
  }

  function lineGeometry(out) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(QUAD, 3));
    g.setIndex(new THREE.Uint16BufferAttribute(QUAD_INDEX, 1));
    const attr = (name, arr, size) => g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(arr), size));
    attr('aStart', out.s, 3);
    attr('aEnd', out.e, 3);
    attr('aC0', out.c0, 3);
    attr('aC1', out.c1, 3);
    attr('aKind', out.kind, 1);
    attr('aDist', out.dist, 2);
    g.instanceCount = out.kind.length;
    return g;
  }
  // The contours of an ink's lines: the same look (its uniforms, shared), their own shaders, and the pieces pass.
  function contourMaterial(m) {
    if (!m.userData.contour) {
      const c = new THREE.ShaderMaterial({
        uniforms: { ...m.uniforms, uIds: { value: ids.texture } }, vertexShader: CONTOUR_VERT, fragmentShader: CONTOUR_FRAG,
        transparent: true, depthTest: m.depthTest, depthWrite: false,
      });
      m.userData.contour = c;
      m.addEventListener('dispose', () => c.dispose());
    }
    return m.userData.contour;
  }
  function contourMesh(out, m, parent) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(QUAD, 3));
    g.setIndex(new THREE.Uint16BufferAttribute(QUAD_INDEX, 1));
    for (const [name, key] of [['aP0', 'p0'], ['aP1', 'p1'], ['aP2', 'p2'], ['aN0', 'n0'], ['aN1', 'n1'], ['aN2', 'n2']]) {
      g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(out[key]), 3));
    }
    g.setAttribute('aShell', new THREE.InstancedBufferAttribute(new Float32Array(out.s), 1));
    g.instanceCount = out.p0.length / 3;
    const mesh = new THREE.Mesh(g, contourMaterial(m));
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    parent.add(mesh);
    contourMeshes.add(mesh);
    g.addEventListener('dispose', () => contourMeshes.delete(mesh));
    return mesh;
  }

  // The pieces pass, drawn before each frame while there are contours: what piece of the model each pixel shows,
  // for the contours to look either side of themselves (CONTOUR_FRAG). Fills are on layer 1 for it as well as 0.
  const contourMeshes = new Set();
  const ids = new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    generateMipmaps: false, depthBuffer: true });
  const idMaterial = new THREE.ShaderMaterial({ vertexShader: ID_VERT, fragmentShader: ID_FRAG, side: THREE.DoubleSide });
  const IDS_LAYER = 1, clearColor = new THREE.Color();
  function drawPieces() {
    if (!contourMeshes.size) return;
    for (const p of parts) {
      for (const mesh of p.fills) {
        if (!mesh.geometry.getAttribute('aShell')) mesh.geometry.setAttribute('aShell', new THREE.BufferAttribute(shellsOf(mesh.geometry), 1));
      }
    }
    const mask = camera.layers.mask, alpha = renderer.getClearAlpha();
    renderer.getClearColor(clearColor);
    renderer.setRenderTarget(ids);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    scene.overrideMaterial = idMaterial;
    camera.layers.set(IDS_LAYER);
    renderer.render(scene, camera);
    camera.layers.mask = mask;
    scene.overrideMaterial = null;
    renderer.setRenderTarget(null);
    renderer.setClearColor(clearColor, alpha);
  }
  function lineMesh(out, m, parent = root) {
    const mesh = new THREE.Mesh(lineGeometry(out), m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    parent.add(mesh);
    return mesh;
  }

  // MARK: Parts

  // Fills sit back from their lines by more than half the widest line, in pixels of the fill's own depth slope (the
  // polygon offset's factor): a line is a flat strip across its edge, and anything less lets the faces beside the
  // edge cover the strip's outer part, sample by sample, so lines come out grainy and flicker as the model turns.
  const fillMats = new Set();
  const fillOffset = () => options.fillOffset ?? 0.5 + dpr * Math.max(options.lineWidth, options.litWidth) * 0.6;
  const fillMaterial = (color = options.background, { side = THREE.FrontSide, transparent = false } = {}) => {
    const m = new THREE.MeshBasicMaterial({ color, side, transparent, polygonOffset: true,
      polygonOffsetFactor: fillOffset(), polygonOffsetUnits: 1 });
    fillMats.add(m);
    m.addEventListener('dispose', () => fillMats.delete(m));
    return m;
  };
  const fill = fillMaterial();
  const fillBoth = fillMaterial(options.background, { side: THREE.DoubleSide }); // for open shells, seen from inside as well as out
  const parts = [], byId = new Map(), hitMeshes = [];

  class Part {
    constructor(id, { explode = [0, 0, 0], delay = 0, anchor = null, at = [0, 0, 0], parent = root,
      color, opacity, dash, width, depthTest, lights } = {}) {
      this.id = id;
      this.explode = new Vector3(...explode);
      this.delay = delay;
      this.anchor = anchor && new Vector3(...anchor);
      this.home = new Vector3(...at);
      this.group = new THREE.Group();
      this.group.position.copy(this.home);
      this.subs = new Map();
      this.fills = [];
      this.lines = [];
      this.opacity = 1;
      this.move = null;
      this.ink = material({ color, opacity, dash, width, depthTest, lights });
      this.ink.userData.ink.owner = this;
      this.pending = new Map(); // container -> material -> segments
      this.pendingContours = new Map(); // container -> material -> contour triangles
      parent.add(this.group);
      parts.push(this);
      if (!byId.has(id)) byId.set(id, []);
      byId.get(id).push(this);
    }
    // A child group to animate, placed at `at`; geometry added to it is in its own space.
    sub(name, at = [0, 0, 0]) {
      if (!this.subs.has(name)) {
        const g = new THREE.Group();
        g.position.set(...at);
        this.group.add(g);
        this.subs.set(name, g);
      }
      return this.subs.get(name);
    }
    segs(container, m = this.ink) {
      if (!this.pending.has(container)) this.pending.set(container, new Map());
      const byMat = this.pending.get(container);
      if (!byMat.has(m)) {
        byMat.set(m, segments());
        if (m.userData.ink && !m.userData.ink.owner) m.userData.ink.owner = this;
      }
      return byMat.get(m);
    }
    contourSet(container, m = this.ink) {
      if (!this.pendingContours.has(container)) this.pendingContours.set(container, new Map());
      const byMat = this.pendingContours.get(container);
      if (!byMat.has(m)) byMat.set(m, contourSet());
      return byMat.get(m);
    }
    add(geometry, { into = this.group, fill: filled = true, ink = true, skip = null, crease = options.crease, merge = options.merge, bridge = options.bridge, material: mat = fill, hit = true } = {}) {
      if (ink) {
        const m = ink === true ? this.ink : ink;
        edgesInto(this.segs(into, m), geometry, skip, crease, options.contours ? this.contourSet(into, m) : null,
          merge * options.units, bridge * options.units);
      }
      if (filled) {
        const mesh = new THREE.Mesh(geometry, mat);
        mesh.layers.enable(IDS_LAYER);
        mesh.userData.part = this;
        into.add(mesh);
        this.fills.push(mesh);
        if (hit) hitMeshes.push(mesh);
      }
      return this;
    }
    line(pts, opts = {}) {
      polylineInto(this.segs(opts.into || this.group, opts.ink || this.ink), pts, opts);
      return this;
    }
    finish() {
      for (const [container, byMat] of this.pending) {
        for (const [m, out] of byMat) {
          if (!out.kind.length) continue;
          const mesh = lineMesh(out, m, container);
          mesh.userData.part = this;
          this.lines.push(mesh);
        }
      }
      this.pending.clear();
      for (const [container, byMat] of this.pendingContours) {
        for (const [m, out] of byMat) {
          if (!out.p0.length) continue;
          const mesh = contourMesh(out, m, container);
          mesh.userData.part = this;
          this.lines.push(mesh);
        }
      }
      this.pendingContours.clear();
      return this;
    }
  }

  // MARK: Glow

  let glowTex = null;
  function glowTexture() {
    if (glowTex) return glowTex;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.35)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    glowTex = new THREE.CanvasTexture(c);
    glowTex.colorSpace = THREE.SRGBColorSpace;
    return glowTex;
  }
  function glow(color, { size = 2.4, opacity = 1 } = {}) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity }));
    sprite.scale.set(size, size, 1);
    sprite.renderOrder = 3;
    return sprite;
  }

  // MARK: Layout and camera

  let width = 1, height = 1;
  function resize() {
    if (disposed) return;
    const rect = figure.getBoundingClientRect();
    width = Math.max(1, Math.round(rect.width));
    height = Math.max(1, Math.round(rect.height));
    dpr = Math.min(window.devicePixelRatio || 1, options.maxDpr);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    renderer.getDrawingBufferSize(resolution);
    for (const m of inks) m.uniforms.uWidth.value = options.lineWidth * dpr * m.userData.ink.width;
    for (const m of fillMats) m.polygonOffsetFactor = fillOffset();
    ids.setSize(resolution.x, resolution.y);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    leaderLayer.setAttribute('viewBox', `0 0 ${width} ${height}`);
    labels.forEach((rec) => { rec.w = 0; });
    emit('resize', width, height);
  }

  // The framing: half the width and height to keep in view around a point `y` up the axis, and how much each grows
  // (and the point rises) taken apart.
  const framingOf = (f) => {
    const a = f.apart || {};
    return {
      halfW: f.halfW ?? f.radius, halfH: f.halfH ?? f.radius, y: f.y ?? 0,
      apart: { halfW: a.halfW ?? a.radius ?? 0, halfH: a.halfH ?? a.radius ?? 0, y: a.y ?? 0 },
    };
  };
  let framing = framingOf(options.frame);
  const view = { yaw: options.restYaw, pitch: options.restPitch, spin: 0, lastInput: -Infinity };

  function place(e) {
    const f = framing;
    const halfH = f.halfH + e * f.apart.halfH, halfW = f.halfW + e * f.apart.halfW, targetY = f.y + e * f.apart.y;
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const d = Math.max(halfH / t, halfW / (t * camera.aspect));
    camera.position.set(0, targetY + Math.sin(view.pitch) * d, Math.cos(view.pitch) * d);
    camera.lookAt(0, targetY, 0);
    pivot.rotation.y = view.yaw;
    if (options.autoClip) {
      const r = 1.5 * Math.hypot(halfW, halfH);
      const near = Math.max(d - r, d * 0.05), far = d + r;
      if (Math.abs(camera.near - near) > near * 0.01 || Math.abs(camera.far - far) > far * 0.01) {
        camera.near = near;
        camera.far = far;
        camera.updateProjectionMatrix();
      }
    }
  }

  // What's in root (only what's showing) as a Box3 in the pivot's space, with the parts moved to `t` apart.
  function measure(t) {
    const yaw = pivot.rotation.y;
    pivot.rotation.y = 0;
    explodeTo(t);
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3(), part = new THREE.Box3(), p = new Vector3();
    root.traverseVisible((obj) => {
      const g = obj.geometry;
      if (!g || obj.isSprite) return;
      const s = g.attributes.aStart;
      if (s) {
        const e = g.attributes.aEnd;
        for (let i = 0; i < s.count; i++) {
          box.expandByPoint(p.fromBufferAttribute(s, i).applyMatrix4(obj.matrixWorld));
          box.expandByPoint(p.fromBufferAttribute(e, i).applyMatrix4(obj.matrixWorld));
        }
      } else if (g.attributes.position) {
        if (!g.boundingBox) g.computeBoundingBox();
        box.union(part.copy(g.boundingBox).applyMatrix4(obj.matrixWorld));
      }
    });
    pivot.rotation.y = yaw;
    explodeTo(explode.value);
    scene.updateMatrixWorld(true);
    return box;
  }

  // Frames a box as it turns: its widest reach from the axis across, and its height seen at the resting tilt.
  function fit(target, { margin = 1.1, apart } = {}) {
    if (target && !target.isBox3) {
      framing = framingOf(target);
      wake();
      return framing;
    }
    const p = options.restPitch;
    const frameOf = (box) => {
      const r = Math.max(...[box.min.x, box.max.x].flatMap((x) => [box.min.z, box.max.z].map((z) => Math.hypot(x, z))));
      const h = (box.max.y - box.min.y) / 2;
      return { halfW: r * margin, halfH: (h * Math.cos(p) + r * Math.sin(Math.abs(p))) * margin, y: (box.max.y + box.min.y) / 2 };
    };
    const box = target || measure(0);
    if (box.isEmpty()) return framing;
    const f0 = frameOf(box);
    let a = apart || { halfW: 0, halfH: 0, y: 0 };
    if (apart === undefined && !target && parts.some((q) => q.move || q.explode.lengthSq() > 0)) {
      const box1 = measure(1);
      if (!box1.isEmpty()) {
        const f1 = frameOf(box1);
        a = { halfW: Math.max(0, f1.halfW - f0.halfW), halfH: Math.max(0, f1.halfH - f0.halfH), y: f1.y - f0.y };
      }
    }
    framing = framingOf({ ...f0, apart: a });
    wake();
    return framing;
  }

  // MARK: State

  let visible = true, inView = true, last = 0, raf = 0, clock = 0, inFrame = false, again = false, paused = false;
  const explode = { value: 0, target: 0, from: 0, at: 0 }; // value runs from `from` towards target, from time `at`
  let lit = null, forced = null, pinned = null, textLink = null, hoverLink = null, hoverName = null;
  const links = new Map(); // key -> { parts: [ids] }
  const names = new Map(); // part id -> text

  const clamp01 = (t) => Math.max(0, Math.min(1, t));
  const smooth = (a, b, t) => { const x = clamp01((t - a) / (b - a)); return x * x * (3 - 2 * x); };
  const canExplode = () => parts.some((q) => q.move || q.explode.lengthSq() > 0);

  const partsOfIds = (ids) => (ids || []).flatMap((id) => byId.get(id) || []);
  const partsOf = (key) => (key && links.has(key) ? partsOfIds(links.get(key).parts) : []);
  function linkOfPart(part) {
    for (const [key, link] of links) if (link.parts.includes(part.id)) return key;
    return null;
  }

  // MARK: Labels

  const labels = new Map(); // key -> record
  function label(key, text, { parts: ids = null, at = null, object = null, show = 'manual', priority = 0, keep = false } = {}) {
    if (labels.has(key)) return labels.get(key);
    const el = document.createElement('span');
    el.className = 'scene-label';
    el.textContent = text;
    labelLayer.append(el);
    const leader = document.createElementNS(SVG, 'path');
    const dotEl = document.createElementNS(SVG, 'circle');
    dotEl.setAttribute('r', '2');
    leaderLayer.append(leader, dotEl);
    const rec = { key, el, leader, dot: dotEl, parts: ids, point: at && new Vector3(...at), object, show, want: 0, priority, keep,
      hoverId: null, holder: null, samples: null, sight: null, opacity: 0, w: 0, shown: false, last: null };
    labels.set(key, rec);
    return rec;
  }
  let focusKey = null;
  function focusLabel(key) {
    if (key === focusKey) return;
    focusKey = key;
    wake();
  }
  function showLabel(key, value = 1) {
    const rec = labels.get(key);
    if (rec) rec.want = typeof value === 'number' ? value : value ? 1 : 0;
    wake();
  }
  function link(key, { parts: ids = [key], label: text = null } = {}) {
    links.set(key, { parts: ids });
    if (text) label(key, text, { parts: ids, show: 'apart' });
    refreshLit();
  }
  function name(id, text) {
    names.set(id, text);
    label('name:' + id, text, { parts: [id], show: 'hover' }).hoverId = id;
  }

  const tmp = new Vector3(), onScreen = new Vector3(), box3 = new THREE.Box3();
  // Where a label points from: its point, its part's anchor, or the middle of its parts.
  function holderOf(rec) {
    if (rec.holder) return rec.holder;
    if (rec.point) return (rec.holder = { obj: rec.object || root, p: rec.point });
    const own = partsOfIds(rec.parts);
    const part = own.find((q) => q.anchor);
    if (part) return (rec.holder = { obj: part.group, p: part.anchor });
    const first = own.find((q) => q.fills.length);
    if (!first) return null;
    box3.makeEmpty();
    first.fills.forEach((m) => box3.expandByObject(m));
    return (rec.holder = { obj: first.group, p: first.group.worldToLocal(box3.getCenter(new Vector3())) });
  }
  function anchorOf(rec) {
    if (rec.show === 'hover') {
      const part = (byId.get(rec.hoverId) || [])[0];
      if (!part) return null;
      box3.makeEmpty();
      part.fills.forEach((m) => box3.expandByObject(m));
      return box3.isEmpty() ? null : box3.getCenter(tmp);
    }
    const holder = holderOf(rec);
    if (!holder) return null;
    if (rec.key === lit) return holder.obj.localToWorld(tmp.copy(holder.p)); // asked for: where it always is
    const seen = sightOf(rec, holder);
    return seen ? seen.obj.localToWorld(tmp.copy(seen.p)) : null;
  }

  // Where a label's leader should point from where the camera is, as model viewers move or drop a hotspot that has
  // gone round the back: its usual anchor if that's in sight; else the nearest of a couple of dozen points spread over
  // its parts' surfaces that is; or nothing, when they're wholly hidden behind the rest of the model, and the label
  // goes. Sight lines are checked a few times a second, not every frame.
  const eye = new Vector3(), toPoint = new Vector3(), sight = new THREE.Raycaster();
  function samplesOf(rec) {
    if (rec.samples) return rec.samples;
    const all = [];
    for (const part of partsOfIds(rec.parts)) {
      for (const mesh of part.fills) {
        const pos = mesh.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) all.push({ obj: mesh, i });
      }
    }
    const stride = Math.max(1, Math.floor(all.length / 24));
    const list = [];
    for (let k = 0; k < all.length; k += stride) list.push({ obj: all[k].obj, p: new Vector3().fromBufferAttribute(all[k].obj.geometry.attributes.position, all[k].i) });
    return (rec.samples = list);
  }
  function inSight(world, own, meshes) {
    toPoint.copy(world).sub(eye);
    const dist = toPoint.length();
    sight.set(eye, toPoint.divideScalar(dist));
    sight.far = dist + 0.05 * options.units;
    const hit = sight.intersectObjects(meshes, false)[0];
    return !hit || own.has(hit.object.userData.part) || hit.distance > dist - 0.15 * options.units;
  }
  function sightOf(rec, holder) {
    const now = performance.now() / 1000; // real time: the clock stands still under reduced motion
    if (rec.sight && now - rec.sight.at < 0.15) return rec.sight.seen;
    const own = new Set(partsOfIds(rec.parts));
    const meshes = pickable();
    camera.getWorldPosition(eye);
    const anchor = holder.obj.localToWorld(new Vector3().copy(holder.p));
    let best = null;
    if (inSight(anchor, own, meshes)) best = holder;
    else {
      const near = samplesOf(rec).map((s) => { const w = s.obj.localToWorld(new Vector3().copy(s.p)); return { s, w, d: w.distanceToSquared(anchor) }; }).sort((x, y) => x.d - y.d);
      for (const { s, w } of near) if (inSight(w, own, meshes)) { best = s; break; }
    }
    rec.sight = { at: now, seen: best };
    return best;
  }

  // Out to the side of the figure its point is on, unless only the other side has room (then there, so a label near an
  // edge isn't pushed back over its own point); with room on neither, just above its point (side 0).
  function sideOf(rec, ax) {
    const fits = (s) => (s < 0 ? ax - LABEL_GAP - rec.w >= 2 : ax + LABEL_GAP + rec.w <= width - 2);
    // With labelCull (a scene that's turned a lot), one keeps its side until its point is well past the middle.
    const band = options.labelCull ? width * 0.1 : 0;
    let side = ax < width / 2 - band ? -1 : ax > width / 2 + band ? 1 : rec.side || (ax < width / 2 ? -1 : 1);
    if (!fits(side)) side = fits(-side) ? -side : 0;
    const x = side < 0 ? ax - LABEL_GAP - rec.w : side > 0 ? ax + LABEL_GAP : ax - rec.w / 2;
    return { side, x: Math.max(2, Math.min(width - rec.w - 2, x)) };
  }
  // options.labelCull: the labels that would overlap one ranked above them, where each would sit unmoved. The focused
  // label ranks first, then the lit one, then those to keep (never hidden: they stack as before), then by priority (ties:
  // the order they were made). One already showing keeps
  // its place until the overlap is real; one hidden comes back only with room to spare, so they don't flicker as the
  // scene sways.
  function culledLabels() {
    const cand = [];
    for (const rec of labels.values()) {
      if (rec.show !== 'manual' && rec.show !== 'always') continue;
      if (!(rec.key === focusKey || rec.key === lit || rec.show === 'always' || rec.want > 0)) continue;
      const at = anchorOf(rec);
      if (!at) continue;
      const q = onScreen.copy(at).project(camera);
      if (Math.abs(q.x) > 1 || Math.abs(q.y) > 1 || q.z > 1) continue;
      const ax = ((q.x + 1) / 2) * width, ay = ((1 - q.y) / 2) * height;
      if (!rec.w) rec.w = rec.el.offsetWidth;
      const { side, x } = sideOf(rec, ax);
      const rank = rec.key === focusKey ? Infinity : rec.key === lit ? 1e9 : rec.keep ? 1e6 + rec.priority : rec.priority;
      cand.push({ rec, x, y: side ? ay : ay - 24, rank, pad: rec.opacity > 0.5 ? 4 : 20 });
    }
    cand.sort((a, b) => b.rank - a.rank);
    const kept = [], out = new Set();
    for (const c of cand) {
      if (!c.rec.keep && kept.some((k) => Math.abs(c.y - k.y) < 20 + c.pad && c.x < k.x + k.rec.w + c.pad && k.x < c.x + c.rec.w + c.pad)) out.add(c.rec);
      else kept.push(c);
    }
    // A label stays hidden (or shown) for CULL_HOLD seconds at least once it changes, so a quick turn doesn't flick it.
    const now = performance.now() / 1000;
    for (const rec of labels.values()) {
      const hide = out.has(rec);
      if (hide !== !!rec.culled && (rec.key === focusKey || now - (rec.culledAt || 0) > CULL_HOLD)) {
        rec.culled = hide;
        rec.culledAt = now;
      }
    }
    return new Set([...labels.values()].filter((rec) => rec.culled && rec.key !== focusKey));
  }

  function layoutLabels(dt) {
    const e = smooth(0.55, 1, explode.value);
    const items = [];
    const culled = options.labelCull ? culledLabels() : null;
    for (const rec of labels.values()) {
      const { key } = rec;
      let goal;
      if (key === lit || key === focusKey) goal = 1;
      else if (rec.show === 'apart') goal = e;
      else if (rec.show === 'hover') goal = hoverName === rec.hoverId && explode.value > 0.9 ? 1 : 0;
      else if (rec.show === 'always') goal = 1;
      else goal = rec.want;
      if (culled?.has(rec)) goal = 0;
      let at = goal > 0 || rec.opacity > 0.001 ? anchorOf(rec) : null;
      // An anchor outside the frame (a road's close-up crops its landscape) is out of sight too.
      // (onScreen, not tmp: anchorOf returns tmp itself, and projecting it would move the anchor.)
      if (at) { const q = onScreen.copy(at).project(camera); if (Math.abs(q.x) > 1 || Math.abs(q.y) > 1 || q.z > 1) at = null; }
      if (!at && rec.show !== 'hover') goal = 0; // wholly out of sight (one asked for stays)
      // Under reduced motion frames come one at a time with no time passing, so labels go straight to where they're going.
      // (Crowded labels, labelCull, fade a little more slowly: they come and go as the scene turns.)
      rec.opacity = reduced ? goal : rec.opacity + (goal - rec.opacity) * Math.min(1, dt * (options.labelCull ? 16 : 30));
      if (Math.abs(goal - rec.opacity) < 0.01) rec.opacity = goal;
      if (rec.opacity <= 0.001) {
        if (rec.shown) { rec.el.style.opacity = '0'; rec.leader.style.opacity = '0'; rec.dot.style.opacity = '0'; rec.shown = false; }
        rec.wasShown = false; // back in sight, it starts where it belongs
        continue;
      }
      // Going out of sight, it fades where it last was; its leader glides when the point it's on moves
      // (in the model's own space, so turning it moves the label with it at once).
      if (at) {
        root.worldToLocal(at);
        if (rec.last && rec.shown) rec.last.lerp(at, !reduced && rec.last.distanceTo(at) > 0.4 * options.units ? Math.min(1, dt * 16) : 1);
        else rec.last = at.clone();
      }
      if (!rec.last) continue;
      const pt = root.localToWorld(tmp.copy(rec.last)).project(camera);
      const ax = ((pt.x + 1) / 2) * width, ay = ((1 - pt.y) / 2) * height;
      if (!Number.isFinite(ax) || !Number.isFinite(ay)) continue; // on the camera's plane: nowhere to point
      if (!rec.w) rec.w = rec.el.offsetWidth;
      items.push({ rec, key, ax, ay, ...sideOf(rec, ax) });
    }
    // Rows 20px apart: in order of their points' height, each label moves off any earlier one it would overlap,
    // whichever side either is on (a label flipped across can meet one on the other side): down, or for one above its
    // point, up, away from the point.
    items.sort((a, b) => a.ay - b.ay);
    const placed = [];
    for (const it of items) {
      it.y = it.side ? it.ay : it.ay - 24;
      // Each pass moves it past at least one label, so it needs no more passes than there are labels (and a point
      // projected far off screen, where adding 20 changes nothing, can't keep it going).
      for (let moved = true, pass = 0; moved && pass <= placed.length; pass++) {
        moved = false;
        for (const p of placed) {
          if (Math.abs(it.y - p.y) < 20 && it.x < p.x + p.rec.w + 8 && p.x < it.x + it.rec.w + 8) {
            it.y = it.side ? p.y + 20 : p.y - 20;
            moved = true;
          }
        }
      }
      placed.push(it);
    }
    const over = items.length ? Math.max(...items.map((i) => i.y)) - (height - 14) : 0;
    for (const it of items) it.y = Math.max(10, it.y - Math.max(0, over));
    for (const it of items) {
      const { rec, ax, ay, side, x } = it;
      // With labelCull, one that changes side doesn't slide across its point: it blinks out and fades in on the other.
      if (options.labelCull && !reduced && rec.wasShown && rec.side && side && side !== rec.side) rec.opacity = 0;
      rec.side = side;
      rec.wasShown = true;
      const lx = x, ly = it.y;
      const toRight = lx + rec.w / 2 < ax;
      const edge = side ? (toRight ? lx + rec.w + 3 : lx - 3) : 0;
      const dir = toRight ? -1 : 1; // the tick points from the label towards its point
      rec.el.style.transform = `translate(${lx.toFixed(1)}px, ${(ly - 8).toFixed(1)}px)`;
      rec.el.style.opacity = rec.opacity.toFixed(3);
      rec.el.classList.toggle('is-lit', it.key === lit);
      rec.leader.setAttribute('d', side
        ? `M${edge.toFixed(1)} ${it.y.toFixed(1)}L${(edge - dir * 8).toFixed(1)} ${it.y.toFixed(1)}L${ax.toFixed(1)} ${ay.toFixed(1)}` // a tick out from the label, towards its point, then to it
        : `M${ax.toFixed(1)} ${(it.y + 10).toFixed(1)}L${ax.toFixed(1)} ${ay.toFixed(1)}`); // from under the label down
      rec.leader.style.opacity = rec.opacity.toFixed(3);
      rec.dot.setAttribute('cx', ax.toFixed(1));
      rec.dot.setAttribute('cy', ay.toFixed(1));
      rec.dot.style.opacity = rec.opacity.toFixed(3);
      rec.leader.classList.toggle('is-lit', it.key === lit);
      rec.shown = true;
    }
  }
  function labelsMoving() {
    for (const rec of labels.values()) if (rec.opacity > 0.001 && rec.opacity < 0.999) return true;
    return false;
  }

  // MARK: Highlight

  function refreshLit() {
    const next = forced ?? (pinned || textLink || hoverLink);
    if (next === lit) return;
    lit = next;
    phrases.forEach((el) => el.classList.toggle('is-lit', !!lit && el.dataset.part.split(/\s+/).includes(lit)));
    emit('lit', lit);
  }
  function setLit(key = null) {
    forced = key;
    refreshLit();
    wake();
  }

  const LIT_RGB = new Vector3();
  function applyLook() {
    const litParts = new Set(partsOf(lit));
    const unit = resolution.x / width;
    LIT_RGB.copy(rgb(options.lit));
    for (const m of inks) {
      const s = m.userData.ink, u = m.uniforms;
      const isLit = s.lights && s.owner && litParts.has(s.owner);
      u.uColor.value.copy(isLit ? LIT_RGB : s.color);
      u.uWidth.value = unit * (isLit ? options.litWidth : options.lineWidth) * s.width;
      u.uOpacity.value = s.opacity * (s.owner ? s.owner.opacity : 1);
      u.uDash.value = s.dash;
    }
  }

  // MARK: Explode

  function setExplode(on) {
    on = !!on;
    if (explode.target !== (on ? 1 : 0)) { explode.from = explode.value; explode.at = clock; }
    explode.target = on ? 1 : 0;
    if (toggle) {
      toggle.setAttribute('aria-pressed', String(on));
      toggle.textContent = options.toggleText[on ? 1 : 0];
    }
    figure.classList.toggle('is-apart', on);
    emit('explode', on);
    if (!on) pinned = null;
    refreshLit();
    wake();
  }
  if (toggle) toggle.addEventListener('click', () => setExplode(explode.target === 0), { signal });

  // Apart and back: quick off the mark and settling fast (an ease-out over at most explodeTime, less for a part-way
  // change), each part a moment after the last; turned back halfway, it goes from where it is.
  function liveExplode() {
    if (reduced) explode.value = explode.target;
    else if (explode.value !== explode.target) {
      const span = Math.abs(explode.target - explode.from), x = clamp01((clock - explode.at) / (options.explodeTime * Math.max(0.4, span)));
      explode.value = x >= 1 ? explode.target : explode.from + (explode.target - explode.from) * (1 - Math.pow(1 - x, 3));
    }
    explodeTo(explode.value);
  }
  function explodeTo(value) {
    for (const part of parts) {
      const t = clamp01((value - part.delay) / (1 - options.stagger));
      if (part.move) part.move(t);
      else part.group.position.copy(part.home).addScaledVector(part.explode, t);
    }
  }

  // MARK: Input

  const pointer = { id: null, x: 0, y: 0, moved: 0, down: 0, vx: 0, type: '', t: 0, lastMove: 0 };
  const ndc = new Vector2();
  const raycaster = new THREE.Raycaster();
  const pickable = () => hitMeshes.filter((m) => m.visible && m.parent.visible && m.userData.part.group.visible);
  function pick(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects(pickable(), false)[0];
    if (!hit) return null;
    return { part: hit.object.userData.part, control: hit.object.userData.control, object: hit.object, point: hit.point };
  }
  // Under a fingertip a control is only a few pixels across: a tap that misses one by a little still finds it.
  function pickNear(x, y) {
    const hit = pick(x, y);
    if (hit && hit.control) return hit;
    for (const r of [8, 16]) for (let k = 0; k < 8; k++) {
      const near = pick(x + r * Math.cos((k * Math.PI) / 4), y + r * Math.sin((k * Math.PI) / 4));
      if (near && near.control) return near;
    }
    return hit;
  }
  canvas.addEventListener('pointerdown', (event) => {
    if (emit('press', event)) return; // a page's own drag took this pointer
    pointer.id = event.pointerId;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.moved = 0;
    pointer.down = event.timeStamp; // the events' own times: a long frame between them doesn't spoil a tap
    pointer.type = event.pointerType;
    pointer.vx = 0;
    pointer.t = event.timeStamp;
    view.spin = 0;
    canvas.setPointerCapture(event.pointerId);
  }, { signal });
  canvas.addEventListener('pointermove', (event) => {
    if (pointer.id === event.pointerId) {
      const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.moved += Math.abs(dx) + Math.abs(dy);
      if (!options.turn) return;
      if (pointer.moved > 4) figure.classList.add('is-dragging');
      view.yaw += dx * options.dragYaw;
      if (pointer.type !== 'touch' || options.touchPitch) view.pitch = Math.max(options.pitchMin, Math.min(options.pitchMax, view.pitch + dy * options.dragPitch));
      const dts = Math.max(0.004, (event.timeStamp - pointer.t) / 1000);
      pointer.t = event.timeStamp;
      pointer.vx = pointer.vx * 0.6 + ((dx * options.dragYaw) / dts) * 0.4;
      view.lastInput = clock;
      pointer.lastMove = performance.now();
      wake();
    } else if (event.pointerType !== 'touch') {
      hoverAt = [event.clientX, event.clientY];
      wake();
    }
  }, { signal });
  const release = (event) => {
    if (pointer.id !== event.pointerId) return;
    pointer.id = null;
    figure.classList.remove('is-dragging');
    const quick = event.timeStamp - pointer.down < 450;
    if (pointer.moved < (pointer.type === 'touch' ? 10 : 5) && quick && event.type === 'pointerup') {
      const hit = pointer.type === 'touch' ? pickNear(event.clientX, event.clientY) : pick(event.clientX, event.clientY);
      if (emit('tap', hit, event)) wake();
      // A finger can't point without pressing: a tap names (or lights) the part under it, as pointing does.
      else if (pointer.type === 'touch') { hoverAt = [event.clientX, event.clientY]; wake(); }
    } else if (options.turn) {
      view.spin = performance.now() - pointer.lastMove < 80 ? Math.max(-options.spinMax, Math.min(options.spinMax, pointer.vx)) : 0;
    }
    view.lastInput = clock;
  };
  canvas.addEventListener('pointerup', release, { signal });
  canvas.addEventListener('pointercancel', release, { signal });
  let hoverAt = null;
  canvas.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'touch') return; // a finger lifting leaves too; what it tapped stays named
    hoverAt = null; hoverLink = null; hoverName = null; refreshLit(); canvas.style.cursor = ''; wake();
  }, { signal });

  figure.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: -options.keyStep, ArrowRight: options.keyStep }[event.key];
    if (step === undefined || !options.turn) return;
    event.preventDefault();
    view.yaw += step;
    view.lastInput = clock;
    wake();
  }, { signal });

  phrases.forEach((el) => {
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    const key = el.dataset.part.split(/\s+/)[0];
    const show = () => { textLink = key; refreshLit(); wake(); };
    const hide = () => { if (textLink === key) textLink = null; refreshLit(); wake(); };
    el.addEventListener('mouseenter', show, { signal });
    el.addEventListener('mouseleave', hide, { signal });
    el.addEventListener('focus', show, { signal });
    el.addEventListener('blur', hide, { signal });
    const choose = () => {
      pinned = pinned === key ? null : key;
      if (pinned && explode.target === 0 && options.pinExplodes && canExplode()) setExplode(true);
      if (pinned) { const r = figure.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) figure.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' }); }
      refreshLit();
      wake();
    };
    el.addEventListener('click', choose, { signal });
    el.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(); } }, { signal });
  });

  // MARK: Loop

  function hover() {
    if (!hoverAt || pointer.id !== null) return;
    const hit = pick(hoverAt[0], hoverAt[1]);
    const part = hit && hit.part;
    hoverAt = null;
    const key = part ? linkOfPart(part) : null;
    hoverLink = key;
    hoverName = part && !key && names.has(part.id) ? part.id : null;
    canvas.style.cursor = hit && hit.control ? 'pointer' : '';
    refreshLit();
  }

  function frame(now) {
    raf = 0;
    inFrame = true;
    again = false;
    const t = now / 1000, dt = Math.min(last ? t - last : 0, 0.05);
    last = t;
    clock += dt;

    if (pointer.id === null) {
      if (Math.abs(view.spin) > 0.001) { view.yaw += view.spin * dt; view.spin *= Math.exp(-dt * options.spinDecay); }
      const idle = clock - view.lastInput > options.idle;
      if (idle && !reduced) {
        // Back to the resting tilt, and a slow sway around wherever it was left.
        view.pitch += (options.restPitch - view.pitch) * Math.min(1, dt * options.settle);
        view.yaw += Math.cos(clock * (Math.PI * 2) / options.swayPeriod) * options.swayAmplitude * dt;
      }
    }

    liveExplode();
    const busy = emit('frame', dt, clock);
    place(explode.value);
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    hover();
    applyLook();
    drawPieces();
    renderer.render(scene, camera);
    layoutLabels(dt);
    if (!figure.classList.contains('is-ready')) figure.classList.add('is-ready');
    inFrame = false;

    const animating = !reduced || busy || again || explode.value !== explode.target || Math.abs(view.spin) > 0.001 || labelsMoving();
    if (visible && animating && !lost && !disposed && !paused) raf = requestAnimationFrame(frame);
    else last = 0;
  }
  function wake() {
    if (lost || disposed || paused) return;
    if (inFrame) { again = true; return; }
    if (visible && !raf) raf = requestAnimationFrame(frame);
  }

  const resizer = new ResizeObserver(() => { resize(); wake(); });
  resizer.observe(figure);
  // It draws only while it's on screen and the tab is showing.
  const watcher = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    visible = inView && !document.hidden;
    emit('view', inView);
    if (visible) wake();
  }, { threshold: 0.25 });
  watcher.observe(figure);
  document.addEventListener('visibilitychange', () => { visible = inView && !document.hidden; if (visible) wake(); }, { signal });
  // Labels measure their text once; again when a font arrives.
  if (document.fonts) document.fonts.addEventListener('loadingdone', () => { labels.forEach((rec) => { rec.w = 0; }); wake(); }, { signal });

  // MARK: Clear and dispose

  function clear() {
    hooks.clear();
    for (const rec of labels.values()) { rec.el.remove(); rec.leader.remove(); rec.dot.remove(); }
    labels.clear();
    links.clear();
    names.clear();
    const keep = new Set([fill, fillBoth]);
    // Everything in root, and parts that were given another parent.
    for (const top of new Set([...root.children, ...parts.map((p) => p.group)])) {
      top.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
        for (const m of mats) {
          if (keep.has(m)) continue;
          if (m.map && m.map !== glowTex) m.map.dispose();
          m.dispose();
        }
      });
      top.removeFromParent();
    }
    for (const m of inks) m.dispose();
    inks.clear();
    parts.length = 0;
    hitMeshes.length = 0;
    byId.clear();
    explode.value = explode.target = explode.from = 0;
    if (toggle) {
      toggle.setAttribute('aria-pressed', 'false');
      toggle.textContent = options.toggleText[0];
    }
    figure.classList.remove('is-apart');
    forced = pinned = textLink = hoverLink = hoverName = null;
    hoverAt = null;
    refreshLit();
    canvas.style.cursor = '';
    wake();
  }

  // Paused, it draws nothing (another scene covers it); unpaused, it goes on from where it was.
  function pause(on) {
    paused = !!on;
    if (paused) { cancelAnimationFrame(raf); raf = 0; last = 0; } else wake();
  }

  function dispose() {
    if (disposed) return;
    clear();
    disposed = true;
    cancelAnimationFrame(raf);
    raf = 0;
    abort.abort();
    resizer.disconnect();
    watcher.disconnect();
    fill.dispose();
    fillBoth.dispose();
    ids.dispose();
    idMaterial.dispose();
    if (glowTex) glowTex.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    figure.classList.remove('is-ready', 'is-apart', 'is-dragging');
    phrases.forEach((el) => { el.classList.remove('is-lit'); el.removeAttribute('tabindex'); el.removeAttribute('role'); });
    made.forEach((el) => el.remove());
    // A canvas whose context was lost can't be given another, so the next stage gets a fresh one.
    if (!made.includes(canvas)) canvas.replaceWith(canvas.cloneNode(false));
  }

  resize();
  wake();

  return {
    THREE, figure, canvas, renderer, scene, camera, pivot, root, options, reduced,
    parts, byId, hitMeshes, links, names, labels,
    Part,
    part: (id, o) => new Part(id, o),
    ink: { material, set: setInk, segments, contourSet, shellsOf, pushSeg, edgesInto, polylineInto, geometry: lineGeometry, mesh: lineMesh },
    fill, fillBoth, fillMaterial,
    shapes: shapes(THREE),
    lettering,
    glow, glowTexture,
    link, name, label, showLabel, focusLabel,
    setLit,
    get lit() { return lit; },
    explode, setExplode,
    view,
    get clock() { return clock; },
    fit, pick,
    on,
    onFrame: (fn) => on('frame', fn),
    wake, resize, clear, dispose, pause,
    get paused() { return paused; },
  };
}
