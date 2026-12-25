// Draws the two Lottie animations of the app and writes them to assets/lottie.
//   npm run lottie
// Only shape layers, with the colours of globals.css and living-surface.css. Layers with the class "lottie-ink"
// follow the theme, because CSS can override the colours that lottie-web sets.
import { mkdirSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const COLORS = {
  pink: "#f2bfc8",
  folder: "#dd93a3",
  back: "#c4748a",
  ink: "#191a1e",
  paper: "#ffffff",
  line: "#d3d4d0",
  pen: "#ffe14a",
  done: "#1e6b3a",
};
const FPS = 30;

// --- The format, as far as it is needed -----------------------------------------------

const round = (value) => Math.round(value * 100) / 100;
const rgb = (hex) => [1, 3, 5].map((at) => round(parseInt(hex.slice(at, at + 2), 16) / 255));
const list = (value) => (Array.isArray(value) ? value : [value]);

/** A constant, or keyframes: [[frame, value], ...]. The curve is the one of the interface. */
function prop(value) {
  if (!Array.isArray(value) || !Array.isArray(value[0])) return { a: 0, k: value };
  const size = list(value[0][1]).length;
  const same = (number) => Array(size).fill(number);
  return {
    a: 1,
    k: value.map(([t, s], index) =>
      index === value.length - 1 ? { t, s: list(s) } : { t, s: list(s), o: { x: same(0.23), y: same(1) }, i: { x: same(0.32), y: same(1) } },
    ),
  };
}

const fill = (hex) => ({ ty: "fl", c: prop([...rgb(hex), 1]), o: prop(100), r: 1 });
/** From top to bottom, or from the middle outwards. Stops are [offset, colour, opacity]. */
const gradient = (stops, from, to, radial = false) => ({
  ty: "gf",
  o: prop(100),
  r: 1,
  t: radial ? 2 : 1,
  g: {
    p: stops.length,
    k: { a: 0, k: [...stops.flatMap(([at, hex]) => [at, ...rgb(hex)]), ...(stops.some(([, , opacity]) => opacity !== undefined) ? stops.flatMap(([at, , opacity = 1]) => [at, opacity]) : [])] },
  },
  s: prop(from),
  e: prop(to),
});
const stroke = (hex, width) => ({ ty: "st", c: prop([...rgb(hex), 1]), o: prop(100), w: prop(width), lc: 2, lj: 2 });
const trim = (end) => ({ ty: "tm", s: prop(0), e: prop(end), o: prop(0), m: 1 });
const ellipse = (x, y, width, height = width) => ({ ty: "el", d: 1, p: prop([x, y]), s: prop([width, height]) });
const rect = (x, y, width, height, radius = 0) => ({ ty: "rc", d: 1, p: prop([x + width / 2, y + height / 2]), s: prop([width, height]), r: prop(radius) });

/** Points as [x, y], or [x, y, inX, inY, outX, outY] with handles relative to the point. */
const path = (points, closed = true) => ({
  ty: "sh",
  ks: {
    a: 0,
    k: {
      v: points.map(([x, y]) => [x, y]),
      i: points.map(([, , x = 0, y = 0]) => [x, y]),
      o: points.map(([, , , , x = 0, y = 0]) => [x, y]),
      c: closed,
    },
  },
});
const group = (...items) => ({
  ty: "gr",
  it: [...items, { ty: "tr", p: prop([0, 0]), a: prop([0, 0]), s: prop([100, 100]), r: prop(0), o: prop(100) }],
});

/** A layer that turns and grows around `at`, together with the layer named `parent`. */
function layer(name, shapes, { at = [0, 0], move = [0, 0], rotate = 0, scale = [100, 100], opacity = 100, className, parent } = {}) {
  const position = Array.isArray(move[0]) ? move.map(([t, [x, y]]) => [t, [at[0] + x, at[1] + y]]) : [at[0] + move[0], at[1] + move[1]];
  return {
    ty: 4,
    nm: name,
    ...(className && { cl: className }),
    parent,
    sr: 1,
    ks: { o: prop(opacity), r: prop(rotate), p: prop(position), a: prop(at), s: prop(scale) },
    ao: 0,
    shapes,
    ip: 0,
    st: 0,
    bm: 0,
  };
}

/** The first layer is on top. */
function write(name, { width, height, frames, layers }) {
  const file = new URL(`../../assets/lottie/${name}.json`, import.meta.url);
  const animation = {
    v: "5.12.2",
    fr: FPS,
    ip: 0,
    op: frames,
    w: width,
    h: height,
    nm: name,
    ddd: 0,
    assets: [],
    layers: layers.map((item, index) => ({
      ddd: 0,
      ind: index + 1,
      ...item,
      parent: item.parent && layers.findIndex(({ nm }) => nm === item.parent) + 1,
      op: frames,
    })),
  };
  const json = JSON.stringify(animation);
  mkdirSync(new URL(".", file), { recursive: true });
  writeFileSync(file, `${json}\n`);
  if (json.length > 15 * 1024) throw new Error(`${name} is larger than 15 KB`);
  console.log(`${name}: ${(json.length / 1024).toFixed(1)} KB, ${(gzipSync(json).length / 1024).toFixed(1)} KB compressed, ${(frames / FPS).toFixed(1)} s`);
}

// --- No leads yet: an envelope looks out for mail, nothing comes, and it falls asleep ---

const SLEEP = 78;
const face = { at: [120, 112] };
// The body sinks a little when it falls asleep.
const sink = { at: [120, 158], scale: [[SLEEP, [100, 100]], [SLEEP + 24, [103, 94]]] };
const glance = [[14, [0, 0]], [22, [-7, 0]], [38, [-7, 0]], [46, [7, 0]], [60, [7, 0]], [68, [0, 0]]];
const lids = [[0, [100, 100]], [6, [100, 100]], [8, [100, 12]], [11, [100, 100]], [70, [100, 100]], [SLEEP, [100, 40]], [SLEEP + 8, [100, 8]]];
const asleep = [[SLEEP + 4, 0], [SLEEP + 10, 100]];
const awake = [[SLEEP + 4, 100], [SLEEP + 9, 0]];

/** The letter z as three strokes. */
const snore = (name, x, y, size, from) =>
  layer(name, [group(path([[x, y], [x + size, y], [x, y + size], [x + size, y + size]], false), stroke(COLORS.ink, size / 4.5))], {
    at: [x + size / 2, y + size / 2],
    move: [[from, [-10, 14]], [from + 22, [0, 0]]],
    scale: [[from, [40, 40]], [from + 22, [100, 100]]],
    opacity: [[from, 0], [from + 10, 100]],
    className: "lottie-ink",
  });

write("sleeping-envelope", {
  width: 240,
  height: 180,
  frames: 132,
  layers: [
    snore("z small", 176, 52, 10, SLEEP + 10),
    snore("z middle", 192, 32, 14, SLEEP + 18),
    snore("z large", 212, 6, 18, SLEEP + 26),
    layer("eyes asleep", [
      group(path([[94, 116, 0, 0, 3, 6], [108, 116, -3, 6, 0, 0]], false), stroke(COLORS.ink, 3)),
      group(path([[132, 116, 0, 0, 3, 6], [146, 116, -3, 6, 0, 0]], false), stroke(COLORS.ink, 3)),
    ], { ...face, move: [[SLEEP, [0, 0]], [SLEEP + 24, [0, 4]]], opacity: asleep }),
    layer("eyes awake", [group(ellipse(101, 116, 8, 10), ellipse(139, 116, 8, 10), fill(COLORS.ink))], { at: [120, 116], move: glance, scale: lids, opacity: awake }),
    layer("mouth", [group(path([[114, 130, 0, 0, 3, 4], [126, 130, -3, 4, 0, 0]], false), stroke(COLORS.ink, 2.5))], { ...face, move: [[SLEEP, [0, 0]], [SLEEP + 24, [0, 4]]] }),
    layer("flap", [group(path([[58, 76], [182, 76], [126, 103, 5, -3, -4, 3], [114, 103, 4, 3, -5, -3]]), fill(COLORS.folder))], sink),
    layer("body", [group(rect(58, 76, 124, 82, 4), fill(COLORS.pink))], sink),
    // A folder is its bed.
    layer("folder", [group(path([[34, 146], [92, 146], [101, 155], [206, 155], [206, 174], [34, 174]]), fill(COLORS.back))]),
  ],
});

// --- Message sent: the letter goes in, the envelope closes, and it is ticked off --------
// On the public page, so it has the materials of living-surface.css: light from above, a
// gloss on top, a darker underside and a soft coloured shadow.

const press = { at: [120, 160], scale: [[22, [100, 100]], [26, [103, 94]], [34, [100, 100]]] };
write("message-sent", {
  width: 240,
  height: 180,
  frames: 54,
  layers: [
    layer("check", [group(path([[171, 135], [179, 143], [194, 126]], false), trim([[36, 0], [50, 100]]), stroke(COLORS.paper, 5.5))], { at: [182, 135], opacity: [[35, 0], [36, 100]] }),
    layer("badge", [
      group(ellipse(177, 122, 26, 12), gradient([[0, "#ffffff", 0.85], [1, "#ffffff", 0]], [177, 116], [177, 128])),
      group(ellipse(182, 135, 48), gradient([[0, "#7fe0a4"], [0.45, "#2f9d5d"], [1, "#0f5a31"]], [182, 111], [182, 159])),
    ], { at: [182, 135], scale: [[28, [0, 0]], [36, [112, 112]], [42, [100, 100]]] }),
    layer("flap closed", [
      group(path([[60, 73], [180, 73]], false), stroke("#fff4ee", 2.5)),
      group(path([[56, 70.5, -2, 0, 0, 0], [184, 70.5, 0, 0, 5, 0], [186, 77, 2, -2, 0, 0], [127, 121, 6, -5, -4, 3], [113, 121, 4, 3, -6, -5], [54, 77, 0, 0, -2, -2]]), gradient([[0, "#ffd9b0"], [0.55, "#ffa09a"], [1, "#f0688c"]], [120, 72], [120, 123])),
    ], { at: [120, 72], scale: [[17, [100, 0]], [24, [100, 100]]], opacity: [[16, 0], [17, 100]], parent: "pocket" }),
    layer("pocket", [
      group(path([[62, 157], [178, 157]], false), stroke("#ffc9ea", 2)),
      group(path([[52, 80, 0, 0, 0, -8], [60, 74, -4, -2, 0, 0], [120, 116], [180, 74, 0, 0, 4, -2], [188, 80, 0, -8, 0, 0], [188, 150, 0, 0, 0, 6], [178, 160, 6, 0, 0, 0], [62, 160, 0, 0, -6, 0], [52, 150, 0, 6, 0, 0]]), gradient([[0, "#ffb0a6"], [0.5, "#ff86a1"], [1, "#d873cf"]], [90, 74], [150, 160])),
    ], press),
    layer("letter", [
      group(rect(82, 90, 40, 6, 3), gradient([[0, "#ff86a1"], [1, "#d873cf"]], [82, 90], [122, 90])),
      group(rect(82, 104, 76, 4, 2), rect(82, 114, 60, 4, 2), fill("#e6d5e2")),
      group(rect(72, 76, 96, 76, 6), gradient([[0, "#ffffff"], [1, "#fbeff8"]], [120, 76], [120, 152])),
    ], { move: [[0, [0, -62]], [15, [0, 0]]], parent: "pocket" }),
    layer("flap open", [group(path([[54, 78], [54, 72], [113, 31, -6, 4, 4, -3], [127, 31, -4, -3, 6, 4], [186, 72], [186, 78]]), gradient([[0, "#c65a8e"], [1, "#8d3a78"]], [120, 28], [120, 72]))], { at: [120, 72], scale: [[12, [100, 100]], [17, [100, 0]]] }),
    layer("inside", [group(rect(54, 74, 132, 84, 10), gradient([[0, "#8d3a78"], [1, "#b04f8c"]], [120, 72], [120, 160]))], press),
    layer("shadow", [group(ellipse(120, 162, 156), gradient([[0, "#68195a", 0.5], [0.6, "#c0508c", 0.25], [1, "#ff86a1", 0]], [120, 162], [198, 162], true))], { at: [120, 162], scale: [100, 17] }),
  ],
});
