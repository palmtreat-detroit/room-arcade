import * as THREE from "three";
import { psxTexture } from "./psx.js";

// 3D cover props for the demo look. Each traced cover zone is cut into columns; every column gets
// real geometry (crate stacks, drums, sandbag walls, boulders, bamboo, fern bushes, round hay bales)
// sized to that column's top/bottom so the props follow the zone outline. The exact polygon stays
// behind them as a dark "shadow" backing, so gaps between props read as shade and gameplay occlusion
// is unchanged. Group origin = the cover plane (COVER_DEPTH); props sit roughly z -0.6..+0.6 around it.

const R = (a, b) => a + Math.random() * (b - a);

function tex(w, h, draw, { rx = 1, ry = 1, alpha = false } = {}) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d");
    draw(g, w, h);
    const t = psxTexture(new THREE.CanvasTexture(c), Math.max(w, h));
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
    if (alpha) t.premultiplyAlpha = false;
    return t;
}
function specks(g, w, h, n, col) { for (let i = 0; i < n; i++) { g.fillStyle = col(); g.fillRect((Math.random() * w) | 0, (Math.random() * h) | 0, 1 + (Math.random() * 2 | 0), 1 + (Math.random() * 2 | 0)); } }

const TEX = {
    crate: () => tex(64, 64, (g, w, h) => {
        for (let i = 0; i < 4; i++) { // planks
            g.fillStyle = `hsl(${30 + R(-3, 4)},${42 + R(0, 12)}%,${40 + R(-5, 6)}%)`; g.fillRect(0, i * 16, w, 16);
            g.fillStyle = "rgba(40,20,5,.5)"; g.fillRect(0, i * 16 + 15, w, 1);
            for (let k = 0; k < 6; k++) { g.fillStyle = `rgba(70,35,10,${R(0.1, 0.25)})`; g.fillRect(0, i * 16 + R(1, 14), w, 1); }
        }
        g.strokeStyle = "#5a3412"; g.lineWidth = 7; g.strokeRect(3.5, 3.5, w - 7, h - 7); // frame
        g.strokeStyle = "rgba(255,210,150,.25)"; g.lineWidth = 1; g.strokeRect(1, 1, w - 2, h - 2);
        g.strokeStyle = "#62391a"; g.lineWidth = 6; g.beginPath(); g.moveTo(7, h - 7); g.lineTo(w - 7, 7); g.stroke(); // brace
        g.fillStyle = "#1a1a1a"; for (const [x, y] of [[4, 4], [w - 5, 4], [4, h - 5], [w - 5, h - 5]]) g.fillRect(x, y, 2, 2);
        g.fillStyle = "rgba(20,20,20,.55)"; g.font = "bold 8px monospace"; g.fillText("No.7", 38, 54);
    }),
    drum: (hue) => tex(64, 32, (g, w, h) => {
        g.fillStyle = `hsl(${hue},55%,36%)`; g.fillRect(0, 0, w, h);
        g.fillStyle = `hsl(${hue},50%,24%)`; for (const y of [1, 10, 21, 30]) g.fillRect(0, y, w, 2); // rolling hoops
        g.fillStyle = "rgba(255,240,220,.18)"; g.fillRect(4, 0, 6, h);
        g.fillStyle = "#e8d040"; g.fillRect(30, 13, 16, 6); g.fillStyle = "#111"; g.fillRect(32, 15, 12, 2); // hazard label
        specks(g, w, h, 120, () => `rgba(${90 + R(0, 60)},45,15,${R(0.1, 0.6)})`); // rust
    }),
    drumTop: () => tex(32, 32, (g, w) => {
        g.fillStyle = "#4a4e52"; g.fillRect(0, 0, w, w);
        g.strokeStyle = "#2a2c30"; g.lineWidth = 2; g.beginPath(); g.arc(16, 16, 13, 0, 7); g.stroke();
        g.fillStyle = "#222"; g.beginPath(); g.arc(22, 10, 2.5, 0, 7); g.fill();
        specks(g, w, w, 50, () => `rgba(120,60,20,${R(0.1, 0.5)})`);
    }),
    sack: () => tex(32, 32, (g, w, h) => {
        g.fillStyle = "#a89468"; g.fillRect(0, 0, w, h);
        for (let i = 0; i < w; i += 2) { g.fillStyle = "rgba(60,45,20,.18)"; g.fillRect(i, 0, 1, h); g.fillRect(0, i, w, 1); }
        specks(g, w, h, 60, () => `rgba(${Math.random() < 0.5 ? "50,40,20" : "220,210,170"},${R(0.1, 0.35)})`);
        g.fillStyle = "rgba(40,30,15,.4)"; g.fillRect(0, 14, w, 2); // seam
    }),
    rock: () => tex(64, 64, (g, w, h) => {
        g.fillStyle = "#6a6c66"; g.fillRect(0, 0, w, h);
        specks(g, w, h, 500, () => `rgba(${Math.random() < 0.5 ? "25,25,25" : "210,210,200"},${R(0, 0.28)})`);
        g.strokeStyle = "rgba(25,25,25,.55)"; g.lineWidth = 1.5;
        for (let i = 0; i < 5; i++) { g.beginPath(); let x = R(0, w), y = R(0, h); g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += R(-9, 9); y += R(2, 12); g.lineTo(x, y); } g.stroke(); }
        specks(g, w, 26, 220, () => `rgba(50,${100 + R(0, 60)},35,${R(0.35, 0.9)})`); // moss on the upper part
    }),
    bamboo: () => tex(16, 64, (g, w, h) => {
        g.fillStyle = "#8a8a3a"; g.fillRect(0, 0, w, h);
        g.fillStyle = "rgba(255,255,200,.3)"; g.fillRect(3, 0, 3, h);
        g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(11, 0, 5, h);
        g.fillStyle = "#4a4418"; for (const y of [5, 27, 49]) { g.fillRect(0, y, w, 3); }
        specks(g, w, h, 30, () => `rgba(60,50,20,${R(0.2, 0.5)})`);
    }, { ry: 1 }),
    frond: () => tex(64, 64, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        g.strokeStyle = "#2a4a1a"; g.lineWidth = 2; g.beginPath(); g.moveTo(32, 64); g.quadraticCurveTo(30, 30, 33, 2); g.stroke();
        for (let y = 6; y < 62; y += 4) {
            const len = 4 + Math.sin(y / 64 * Math.PI) * 22;
            g.strokeStyle = `hsl(${100 + R(0, 25)},${45 + R(0, 20)}%,${24 + R(0, 18)}%)`; g.lineWidth = 3;
            g.beginPath(); g.moveTo(32, y); g.lineTo(32 - len, y - 5); g.moveTo(32, y); g.lineTo(32 + len, y - 5); g.stroke();
        }
    }, { alpha: true }),
    leafBlob: () => tex(64, 64, (g, w, h) => {
        g.fillStyle = "#1d3a18"; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 70; i++) {
            g.fillStyle = `hsl(${95 + R(0, 30)},${40 + R(0, 25)}%,${16 + R(0, 22)}%)`;
            g.beginPath(); g.ellipse(R(0, w), R(0, h), R(3, 7), R(1.5, 3), R(0, 3), 0, 7); g.fill();
        }
    }, { rx: 2, ry: 2 }),
    hayFace: () => tex(64, 64, (g, w) => {
        g.fillStyle = "#b08a38"; g.fillRect(0, 0, w, w);
        for (let r = 30; r > 2; r -= 3) { g.strokeStyle = `hsl(${42 + R(-4, 6)},${55 + R(0, 15)}%,${40 + R(0, 24)}%)`; g.lineWidth = 2; g.beginPath(); g.arc(32 + R(-1, 1), 32 + R(-1, 1), r, 0, 7); g.stroke(); }
        specks(g, w, w, 120, () => `rgba(${Math.random() < 0.5 ? "90,60,20" : "240,220,140"},${R(0.2, 0.5)})`);
    }),
    haySide: () => tex(64, 32, (g, w, h) => {
        g.fillStyle = "#c09a42"; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 180; i++) { g.strokeStyle = `hsl(${42 + R(0, 10)},60%,${42 + R(0, 26)}%)`; g.lineWidth = 1; const x = R(0, w), y = R(0, h); g.beginPath(); g.moveTo(x, y); g.lineTo(x + R(-6, 6), y + R(-1, 1)); g.stroke(); }
        g.fillStyle = "#e8e0c0"; g.fillRect(0, 9, w, 1); g.fillRect(0, 22, w, 1); // net wrap twine
    }),
};

// shared materials (textures are cached for the session)
const MAT = {};
const std = (opts) => new THREE.MeshLambertMaterial({ fog: false, ...opts });
function mat(name) {
    if (MAT[name]) return MAT[name];
    switch (name) {
        case "crate": return (MAT[name] = std({ map: TEX.crate() }));
        case "crate2": return (MAT[name] = std({ map: TEX.crate(), color: 0xc8b8a0 }));
        case "drumRed": return (MAT[name] = std({ map: TEX.drum(8) }));
        case "drumBlue": return (MAT[name] = std({ map: TEX.drum(212) }));
        case "drumOlive": return (MAT[name] = std({ map: TEX.drum(70) }));
        case "drumTop": return (MAT[name] = std({ map: TEX.drumTop() }));
        case "sack": return (MAT[name] = std({ map: TEX.sack() }));
        case "sack2": return (MAT[name] = std({ map: TEX.sack(), color: 0xb8ab90 }));
        case "rock": return (MAT[name] = std({ map: TEX.rock(), flatShading: true }));
        case "bamboo": return (MAT[name] = std({ map: TEX.bamboo() }));
        case "lash": return (MAT[name] = std({ color: 0x5a4020 }));
        case "frond": return (MAT[name] = std({ map: TEX.frond(), alphaTest: 0.5, side: THREE.DoubleSide, transparent: false }));
        case "bush": return (MAT[name] = std({ map: TEX.leafBlob(), flatShading: true }));
        case "hayFace": return (MAT[name] = std({ map: TEX.hayFace() }));
        case "haySide": return (MAT[name] = std({ map: TEX.haySide() }));
    }
}

// dark colour that shows through gaps between props
export const SHADOW = { crate: 0x1a1008, drums: 0x0c0c0e, sandbags: 0x1a160e, rock: 0x141614, bamboo: 0x1a1408, ferns: 0x0c1a0a, hay: 0x2a1e0a, container: 0x0c0c0e };

// target column width (world units at the cover plane) per prop kind
const COL = { crate: 1.5, drums: 1.05, sandbags: 0.95, rock: 2.2, bamboo: 0.2, ferns: 1.7, hay: 1.6, container: 1.5 };

// a jittery boulder: icosahedron with deterministic per-position displacement (shared verts stay welded)
function boulderGeo() {
    const geo = new THREE.IcosahedronGeometry(1, 1), p = geo.attributes.position, seen = new Map();
    for (let i = 0; i < p.count; i++) {
        const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
        if (!seen.has(k)) seen.set(k, R(0.78, 1.12));
        const s = seen.get(k);
        p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s);
    }
    geo.computeVertexNormals();
    return geo;
}

// sandbag: a superellipsoid "pillow" (flat top/bottom, rounded ends)
let pillow;
function pillowGeo() {
    if (pillow) return pillow;
    const geo = new THREE.SphereGeometry(0.5, 10, 6), p = geo.attributes.position;
    const sq = v => Math.sign(v) * Math.pow(Math.abs(v * 2), 0.45) / 2;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, sq(p.getX(i)), sq(p.getY(i)) * 0.9, sq(p.getZ(i)));
    geo.computeVertexNormals();
    return (pillow = geo);
}

const BUILD = {
    crate(c, out) {
        const w = c.x1 - c.x0, h = c.top - c.bot, n = Math.max(1, Math.round(h / w));
        const ch = h / n;
        for (let i = 0; i < n; i++) {
            const m = new THREE.Mesh(new THREE.BoxGeometry(w * R(1.0, 1.06), ch * 1.02, Math.min(1.1, w * 0.8)), mat(Math.random() < 0.5 ? "crate" : "crate2"));
            m.position.set((c.x0 + c.x1) / 2 + R(-0.04, 0.04) * w, c.bot + ch * (i + 0.5), R(-0.1, 0.15));
            m.rotation.y = R(-0.12, 0.12); m.rotation.z = i === n - 1 ? R(-0.03, 0.03) : 0;
            out.push(m);
        }
    },
    drums(c, out) {
        const w = c.x1 - c.x0, h = c.top - c.bot, r = w / 2 * 1.05;
        const n = Math.max(1, Math.round(h / (w * 1.45))), dh = h / n;
        const sides = ["drumRed", "drumBlue", "drumOlive"];
        for (let i = 0; i < n; i++) {
            const side = mat(sides[(Math.random() * 3) | 0]);
            const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, dh * 1.01, 12, 1), [side, mat("drumTop"), mat("drumTop")]);
            m.position.set((c.x0 + c.x1) / 2, c.bot + dh * (i + 0.5), R(-0.15, 0.2));
            m.rotation.y = R(0, 6.28); m.rotation.z = R(-0.03, 0.03);
            out.push(m);
        }
    },
    sandbags(c, out) {
        const w = c.x1 - c.x0, h = c.top - c.bot, n = Math.max(1, Math.round(h / 0.45)), bh = h / n;
        for (let i = 0; i < n; i++) {
            const stag = i % 2 ? [-0.5, 0.5] : [0];
            for (const dx of stag) {
                const m = new THREE.Mesh(pillowGeo(), mat(Math.random() < 0.5 ? "sack" : "sack2"));
                m.scale.set(w * R(1.0, 1.08), bh * 1.12, 0.55);
                m.position.set((c.x0 + c.x1) / 2 + dx * w, c.bot + bh * (i + 0.5), R(-0.04, 0.06));
                m.rotation.z = R(-0.04, 0.04); m.rotation.y = R(-0.08, 0.08);
                out.push(m);
            }
        }
    },
    rock(c, out) {
        const w = c.x1 - c.x0, h = c.top - c.bot;
        const m = new THREE.Mesh(boulderGeo(), mat("rock"));
        m.scale.set(w * 0.62, h * 0.56, Math.min(1.2, w * 0.4));
        m.position.set((c.x0 + c.x1) / 2, c.bot + h * 0.48, 0);
        m.rotation.set(R(-0.3, 0.3), R(0, 6), R(-0.2, 0.2));
        out.push(m);
        if (Math.random() < 0.7) { // a smaller stone at its foot
            const s = new THREE.Mesh(boulderGeo(), mat("rock"));
            const sr = Math.min(w, h) * R(0.16, 0.24);
            s.scale.set(sr * 1.3, sr, sr); s.position.set(c.x0 + w * R(0.1, 0.9), c.bot + sr * 0.6, 0.5);
            out.push(s);
        }
    },
    bamboo(c, out) {
        const h = c.top - c.bot, r = 0.12;
        const top = c.top + R(0.05, 0.45);
        const len = top - c.bot;
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.05, len, 6, 1, true), mat("bamboo"));
        pole.material.map.repeat.set(1, 1);
        pole.position.set((c.x0 + c.x1) / 2 + R(-0.02, 0.02), c.bot + len / 2, R(-0.08, 0.08));
        pole.rotation.z = R(-0.03, 0.03);
        out.push(pole);
        const tip = new THREE.Mesh(new THREE.ConeGeometry(r, 0.35, 6), mat("bamboo"));
        tip.position.set(pole.position.x, top + 0.17, pole.position.z);
        out.push(tip);
        // lashing: short crossbars, they line up across the wall
        for (const k of [0.2, 0.78]) {
            if (h * k > h - 0.2) continue;
            const b = new THREE.Mesh(new THREE.BoxGeometry(c.x1 - c.x0 + 0.04, 0.08, 0.08), mat("lash"));
            b.position.set(pole.position.x, c.bot + h * k, 0.16);
            out.push(b);
        }
    },
    ferns(c, out) {
        const w = c.x1 - c.x0, h = c.top - c.bot, cx = (c.x0 + c.x1) / 2;
        for (let i = 0; i < 3; i++) { // leafy mass
            const b = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), mat("bush"));
            b.scale.set(w * R(0.42, 0.6), h * R(0.35, 0.5), 0.7);
            b.position.set(cx + R(-0.25, 0.25) * w, c.bot + h * (0.3 + i * 0.18), R(-0.2, 0.2));
            b.rotation.set(R(0, 3), R(0, 3), R(0, 3));
            out.push(b);
        }
        const frondGeo = new THREE.PlaneGeometry(1, 1); frondGeo.translate(0, 0.5, 0);
        const n = 9 + ((Math.random() * 5) | 0);
        for (let i = 0; i < n; i++) { // fronds arching out of the top and sides
            const f = new THREE.Mesh(frondGeo, mat("frond"));
            const len = h * R(0.55, 0.85);
            f.scale.set(len * 0.55, len, 1);
            f.position.set(cx + R(-0.3, 0.3) * w, c.bot + h * R(0.25, 0.5), R(0, 0.35));
            f.rotation.set(R(-0.5, 0.2), R(-0.6, 0.6), R(-1.1, 1.1));
            out.push(f);
        }
    },
    hay(c, out) {
        const w = c.x1 - c.x0, h = c.top - c.bot, n = Math.max(1, Math.round(h / w));
        const rr = Math.min(w, h / n) / 2 * 1.08;
        for (let i = 0; i < n; i++) {
            const m = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, 1.2, 14, 1), [mat("haySide"), mat("hayFace"), mat("hayFace")]);
            m.rotation.x = Math.PI / 2; m.rotation.y = R(-0.15, 0.15);
            m.position.set((c.x0 + c.x1) / 2 + R(-0.05, 0.05), c.bot + (h / n) * (i + 0.5) + R(0, 0.06), R(-0.1, 0.1));
            out.push(m);
        }
    },
};
BUILD.container = BUILD.crate;

// columns of a polygon: [x0,x1] in world units, with the polygon's top/bottom at the column centre
function columns(poly, kind, game, depth, helpers) {
    const { bbox, verticalSpan } = helpers;
    const b = bbox(poly);
    const wx = (nx) => game.worldAt(nx, 0.5, depth).x, wy = (ny) => game.worldAt(0.5, ny, depth).y;
    const width = wx(b.maxX) - wx(b.minX);
    const n = Math.max(1, Math.round(width / COL[kind]));
    const cols = [];
    for (let i = 0; i < n; i++) {
        const nx0 = b.minX + (b.maxX - b.minX) * i / n, nx1 = b.minX + (b.maxX - b.minX) * (i + 1) / n;
        const span = verticalSpan(poly, (nx0 + nx1) / 2);
        if (!span) continue;
        cols.push({ x0: wx(nx0), x1: wx(nx1), top: wy(span[0]) + 0.03, bot: wy(span[1]) - 0.02 });
    }
    return cols;
}

export function buildProp(kind, poly, game, depth, helpers) {
    const group = new THREE.Group();
    const build = BUILD[kind] || BUILD.crate, out = [];
    for (const c of columns(poly, kind, game, depth, helpers)) build(c, out);
    out.forEach(m => { m.userData.prop = kind; group.add(m); });
    group.position.z = -depth;
    return group;
}
