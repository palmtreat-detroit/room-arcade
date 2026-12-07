import * as THREE from "three";
import { psxTexture } from "./psx.js";

// Low-poly raptor-type predators. Origin at the feet, ~2.1 units to the top of the head, facing +z.
// Their eyes are over-bright so they survive the darkness pass: in a blackout you see eyes first.

const KINDS = {
    raptor: { base: "#8a7a48", stripe: "#3a2c18", belly: "#c8b888", eye: [4, 3, 0.4], hp: 2 },
    spitter: { base: "#2a7a6a", stripe: "#e07a20", belly: "#a8d8b8", eye: [0.6, 4, 0.8], hp: 2 },
};

const texCache = {};
function skinTex(kind, k) {
    if (texCache[kind]) return texCache[kind];
    const c = document.createElement("canvas"); c.width = c.height = 32;
    const g = c.getContext("2d");
    g.fillStyle = k.base; g.fillRect(0, 0, 32, 32);
    g.fillStyle = k.belly; g.fillRect(0, 24, 32, 8);
    g.fillStyle = k.stripe;
    if (kind === "raptor") for (let x = -8; x < 40; x += 7) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 3, 0); g.lineTo(x - 2, 22); g.lineTo(x - 5, 22); g.fill(); }
    else for (let i = 0; i < 14; i++) { g.beginPath(); g.arc(Math.random() * 32, Math.random() * 22, 1.5 + Math.random() * 2, 0, 7); g.fill(); }
    for (let i = 0; i < 80; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.2})`; g.fillRect((Math.random() * 32) | 0, (Math.random() * 32) | 0, 1, 1); }
    const t = psxTexture(new THREE.CanvasTexture(c), 32); t.colorSpace = THREE.SRGBColorSpace;
    return (texCache[kind] = t);
}

export function buildDino(kind) {
    const k = KINDS[kind];
    const mats = [];
    const M = (opts) => { const m = new THREE.MeshStandardMaterial({ roughness: 0.7, ...opts }); mats.push(m); return m; };
    const skin = M({ map: skinTex(kind, k) });
    const plain = M({ color: k.base });
    const belly = M({ color: k.belly });
    const claw = M({ color: 0xe8e0c8, roughness: 0.4 });
    const mouth = M({ color: 0x5a1010 });
    const eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(...k.eye), toneMapped: false });
    const g = new THREE.Group();
    const box = (w, h, d, m, x, y, z, parent = g) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); parent.add(o); return o; };

    // legs (digitigrade): thigh, shin, foot with sickle claw
    const legs = [];
    for (const s of [-1, 1]) {
        const hip = new THREE.Group(); hip.position.set(s * 0.26, 1.0, -0.1); g.add(hip);
        box(0.26, 0.55, 0.36, skin, 0, -0.22, 0.05, hip).rotation.x = -0.35;
        box(0.16, 0.5, 0.16, plain, 0, -0.62, -0.12, hip).rotation.x = 0.3;
        box(0.22, 0.1, 0.42, plain, 0, -0.95, 0.06, hip);
        box(0.05, 0.16, 0.12, claw, 0, -0.86, 0.26, hip).rotation.x = -0.6;
        legs.push(hip);
    }
    // body + tail
    const body = box(0.72, 0.72, 1.45, skin, 0, 1.18, -0.1); body.rotation.x = -0.18;
    box(0.6, 0.2, 1.1, belly, 0, 0.86, 0.0).rotation.x = -0.18;
    const tail = new THREE.Group(); tail.position.set(0, 1.25, -0.8); g.add(tail);
    let w = 0.46;
    for (let i = 0; i < 3; i++) { box(w, w * 0.9, 0.7, skin, 0, i * 0.08, -0.35 - i * 0.65, tail); w *= 0.66; }
    // arms
    for (const s of [-1, 1]) {
        box(0.1, 0.36, 0.12, plain, s * 0.3, 1.2, 0.58).rotation.x = -0.6;
        box(0.04, 0.12, 0.1, claw, s * 0.3, 1.02, 0.72);
    }
    // neck + head with opening jaw
    box(0.34, 0.6, 0.34, skin, 0, 1.6, 0.55).rotation.x = 0.55;
    const head = new THREE.Group(); head.position.set(0, 1.88, 0.78); g.add(head);
    box(0.38, 0.32, 0.42, skin, 0, 0, 0, head);                 // skull
    box(0.3, 0.2, 0.42, skin, 0, -0.02, 0.38, head);            // snout
    box(0.26, 0.06, 0.36, mouth, 0, -0.13, 0.36, head);         // mouth interior
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) box(0.03, 0.06, 0.03, claw, s * 0.12, -0.14, 0.24 + i * 0.09, head);
    const jaw = new THREE.Group(); jaw.position.set(0, -0.15, 0.08); head.add(jaw);
    box(0.28, 0.08, 0.5, plain, 0, -0.03, 0.22, jaw);
    for (const s of [-1, 1]) box(0.07, 0.06, 0.06, eyeMat, s * 0.19, 0.07, 0.1, head);
    if (kind === "spitter") { // crest of spines
        const crest = M({ color: k.stripe });
        for (let i = 0; i < 4; i++) box(0.05, 0.22 - i * 0.03, 0.12, crest, 0, 0.24, -0.15 + i * 0.12, head);
    }
    mats.push(eyeMat);

    const hitSpheres = [
        { tag: "head", p: new THREE.Vector3(0, 1.88, 0.9), r: 0.3 },
        { tag: "body", p: new THREE.Vector3(0, 1.55, 0.5), r: 0.28 },
        { tag: "body", p: new THREE.Vector3(0, 1.15, 0), r: 0.55 },
        { tag: "body", p: new THREE.Vector3(0, 0.5, 0), r: 0.32 },
    ];
    return { group: g, mats, head, jaw, legs, tail, hitSpheres, hp: k.hp, isDino: true };
}
