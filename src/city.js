import * as THREE from "three";
import { psxTexture } from "./psx.js";

// Downtown buildings with some architecture instead of plain boxes: storefront ground floors,
// belt courses and cornices, parapets, set-back upper towers, fire escapes, rooftop water tanks and AC units.

const R = (a, b) => a + Math.random() * (b - a);
const pick = a => a[(Math.random() * a.length) | 0];

function canvasTex(w, h, draw) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = psxTexture(new THREE.CanvasTexture(c), Math.max(w, h)); t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
}

// one shop bay: sign band, big display window, door on alternate tiles (the texture is 2 bays wide)
const SIGNS = ["#b8242a", "#1f5aa8", "#2a8a4a", "#d8a020", "#6a2a8a", "#1a1a1a"];
const shopCache = [];
function storefrontTex() {
    if (shopCache.length >= 6) return pick(shopCache);
    const sign = SIGNS[shopCache.length % SIGNS.length];
    const t = canvasTex(128, 64, (g, w, h) => {
        g.fillStyle = "#3a3632"; g.fillRect(0, 0, w, h);                         // dark stone surround
        g.fillStyle = sign; g.fillRect(0, 4, w, 12);                              // sign band
        g.fillStyle = "rgba(255,255,255,.85)";
        for (let x = 10; x < w - 10; x += 7) if (Math.random() < 0.8) g.fillRect(x, 8, 5, 5); // "lettering"
        for (const bx of [0, 64]) {
            g.fillStyle = "#1c2a36"; g.fillRect(bx + 4, 20, bx ? 56 : 36, 40);     // display glass
            g.fillStyle = "rgba(180,210,230,.35)"; g.beginPath(); g.moveTo(bx + 8, 58); g.lineTo(bx + 22, 22); g.lineTo(bx + 30, 22); g.lineTo(bx + 16, 58); g.fill(); // reflection
            g.fillStyle = "rgba(255,220,150,.25)"; g.fillRect(bx + 6, 40, bx ? 52 : 32, 18); // lit interior
            g.fillStyle = "#8a8a84"; g.fillRect(bx + 4, 38, bx ? 56 : 36, 2);     // mullion
            if (!bx) { g.fillStyle = "#4a2a1a"; g.fillRect(44, 24, 16, 36); g.fillStyle = "#c8b060"; g.fillRect(56, 42, 2, 3); } // door
        }
        g.fillStyle = "rgba(0,0,0,.4)"; g.fillRect(0, 60, w, 4);
    });
    shopCache.push(t);
    return t;
}

const trimMats = {};
function trim(color) { return (trimMats[color] ||= new THREE.MeshStandardMaterial({ color, roughness: 0.9 })); }
const iron = new THREE.MeshStandardMaterial({ color: 0x1e2022, roughness: 0.7, metalness: 0.5 });
const tankWood = new THREE.MeshStandardMaterial({ color: 0x6a4a30, roughness: 1 });
const acMat = new THREE.MeshStandardMaterial({ color: 0x9a9ea2, roughness: 0.6, metalness: 0.3 });

function box(g, w, h, d, mat, x, y, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); g.add(m); return m;
}

function waterTower(g, x, y, z) {
    for (const [dx, dz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) box(g, 0.15, 3, 0.15, iron, x + dx, y + 1.5, z + dz);
    box(g, 2.2, 0.15, 2.2, iron, x, y + 3, z);
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.5, 2.8, 10), tankWood); tank.position.set(x, y + 4.5, z); g.add(tank);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.6, 1.2, 10), iron); cap.position.set(x, y + 6.5, z); g.add(cap);
}

function fireEscape(g, streetX, out, floors, len, zc) {
    const w = Math.min(6, len * 0.4);
    for (let i = 1; i < floors; i++) {
        const y = 4.4 + i * 4 - 0.3;
        box(g, 1.3, 0.12, w, iron, streetX + out * 0.65, y, zc);             // landing
        box(g, 0.06, 0.9, w, iron, streetX + out * 1.28, y + 0.45, zc);      // railing
        box(g, 1.3, 0.06, 0.06, iron, streetX + out * 0.65, y + 0.9, zc - w / 2);
        box(g, 1.3, 0.06, 0.06, iron, streetX + out * 0.65, y + 0.9, zc + w / 2);
        if (i < floors - 1) { // stair to the next landing
            const st = box(g, 0.5, 0.08, 4.6, iron, streetX + out * 0.9, y + 2, zc + (i % 2 ? 1 : -1) * 0.2);
            st.rotation.x = (i % 2 ? 1 : -1) * Math.atan2(4, w * 0.8);
        }
    }
}

// sx: -1 = left side of the street, 1 = right. Returns a group whose origin is the footprint centre at street level.
export function makeBuilding({ len, h, dep, facade, sx, trimColor = 0xcfc8b8 }) {
    const g = new THREE.Group();
    const out = -sx;                   // direction from the building toward the street
    const streetX = out * dep / 2;     // local x of the street face
    const streetIdx = out > 0 ? 0 : 1; // BoxGeometry face index facing the street (+x or -x)
    const G = 4.4;                     // shop floor height

    // ground floor: storefronts on the street face
    const shop = storefrontTex().clone(); shop.repeat.set(len / 8, 1); shop.needsUpdate = true;
    const base = new THREE.MeshStandardMaterial({ color: 0x3a3632, roughness: 0.9 });
    const shopMats = [base, base, base, base, base, base]; shopMats[streetIdx] = new THREE.MeshStandardMaterial({ map: shop, roughness: 0.6 });
    box(g, dep, G, len, shopMats, 0, G / 2, 0);

    // main body (maybe with a set-back tower above)
    const tower = h > 32 && Math.random() < 0.6;
    const h1 = tower ? Math.max(G + 12, Math.round(h * R(0.45, 0.65) / 4) * 4) : h;
    const tex = facade.clone(); tex.repeat.set(len / 4, (h1 - G) / 4); tex.needsUpdate = true;
    const wall = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 });
    box(g, dep, h1 - G, len, wall, 0, G + (h1 - G) / 2, 0);
    const tm = trim(trimColor);
    box(g, dep + 0.5, 0.4, len + 0.5, tm, 0, G, 0);                          // belt course over the shops
    box(g, dep + 1.0, 0.7, len + 1.0, tm, 0, h1 + 0.1, 0);                   // cornice
    box(g, dep + 1.3, 0.25, len + 1.3, tm, 0, h1 + 0.55, 0);
    box(g, dep, 0.9, len, wall, 0, h1 + 0.9, 0).material = trim(0x6a6660);   // parapet
    let roofY = h1 + 0.5, roofW = dep, roofL = len, roofX = 0;

    if (tower) {
        const tw = dep * R(0.55, 0.75), tl = len * R(0.55, 0.8), th = h - h1;
        const tx = -out * (dep - tw) / 2;                                    // pushed back from the street
        const t2 = facade.clone(); t2.repeat.set(tl / 4, th / 4); t2.needsUpdate = true;
        box(g, tw, th, tl, new THREE.MeshStandardMaterial({ map: t2, roughness: 0.95 }), tx, h1 + th / 2, 0);
        box(g, tw + 0.8, 0.6, tl + 0.8, tm, tx, h + 0.1, 0);
        roofY = h + 0.4; roofW = tw; roofL = tl; roofX = tx;
        if (Math.random() < 0.35) { // deco crown + mast
            box(g, tw * 0.6, 2.5, tl * 0.6, tm, tx, h + 1.6, 0);
            box(g, 0.2, 6, 0.2, iron, tx, h + 5.8, 0);
        }
    }
    // rooftop clutter
    if (Math.random() < 0.45 && roofW > 5 && roofL > 5) waterTower(g, roofX + R(-1, 1) * (roofW / 2 - 2), roofY, R(-1, 1) * (roofL / 2 - 2));
    for (let i = 0, n = (Math.random() * 3) | 0; i < n; i++) box(g, 1.4, 0.9, 1.8, acMat, roofX + R(-0.35, 0.35) * roofW, roofY + 0.45, R(-0.4, 0.4) * roofL);
    if (Math.random() < 0.5) box(g, 1.6, 1.6, 1.6, trim(0x8a8680), roofX + R(-0.3, 0.3) * roofW, roofY + 0.8, R(-0.3, 0.3) * roofL); // stair bulkhead
    // fire escape on brick walk-ups
    if (facade.userData.kind === "brick" && h1 < 40 && Math.random() < 0.7) fireEscape(g, streetX, out, Math.floor((h1 - G) / 4) + 1, len, R(-0.15, 0.15) * len);
    return g;
}

// distant skyline tower: stacked tiers that step in, with a crown or spire
export function makeTower({ w, h, facade }) {
    const g = new THREE.Group();
    let y = 0, tw = w, td = 14;
    const tiers = 1 + ((Math.random() * 3) | 0);
    for (let i = 0; i < tiers; i++) {
        const th = (h * (i === 0 ? R(0.5, 0.7) : R(0.2, 0.35)));
        const t = facade.clone(); t.repeat.set(tw / 5, th / 5); t.needsUpdate = true;
        box(g, tw, th, td, new THREE.MeshStandardMaterial({ map: t }), 0, y + th / 2, 0);
        box(g, tw + 0.8, 0.6, td + 0.8, trim(0x9a968e), 0, y + th, 0);
        y += th; tw *= R(0.6, 0.8); td *= R(0.6, 0.8);
    }
    if (Math.random() < 0.4) { const s = new THREE.Mesh(new THREE.ConeGeometry(tw * 0.35, 12, 4), iron); s.position.y = y + 6; s.rotation.y = Math.PI / 4; g.add(s); }
    return g;
}
