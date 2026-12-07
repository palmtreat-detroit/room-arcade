import * as THREE from "three";
import { psxTexture } from "./psx.js";

// Chunky, mid-90s arcade style people: big shoulders, fists and boots, tiny low-res textures.
// Origin at the feet, ~2 units tall, facing +z (the player).

const KINDS = {
    gunner: { // leather jacket, tee, jeans, shades, flat-top
        jacket: "#7a1410", jacketHi: "#a8281e", shirt: "#8a8a86", pants: "#24324a", boots: "#1a1410",
        skin: "#c98a5e", hair: "#1a120c", face: "shades",
    },
    grenadier: { // tracksuit with stripes, beanie, bandana
        jacket: "#4a2a78", jacketHi: "#6a42a0", shirt: "#4a2a78", pants: "#4a2a78", boots: "#d8d8d0",
        skin: "#a8704a", hair: "#202020", face: "bandana", stripes: "#f0f0f0",
    },
    ranger: { // stranded park ranger
        jacket: "#b8a070", jacketHi: "#d0b888", shirt: "#b8a070", pants: "#4a5a30", boots: "#3a2a1a",
        skin: "#d8a07a", hair: "#3a2a18", face: "glasses", tie: "#4a5a30",
    },
    hostage: { // office worker
        jacket: "#a8c8e8", jacketHi: "#c8e0f8", shirt: "#a8c8e8", pants: "#b89a6a", boots: "#3a2a1a",
        skin: "#e2b08c", hair: "#6a4420", face: "glasses", tie: "#b02828",
    },
};

const texCache = {};
function tex(key, w, h, draw) {
    if (texCache[key]) return texCache[key];
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d");
    draw(g, w, h);
    const t = psxTexture(new THREE.CanvasTexture(c), w);
    t.colorSpace = THREE.SRGBColorSpace;
    return (texCache[key] = t);
}
function grain(g, w, h, n = 60, a = 0.18) {
    for (let i = 0; i < n; i++) {
        g.fillStyle = Math.random() < 0.5 ? `rgba(0,0,0,${Math.random() * a})` : `rgba(255,255,255,${Math.random() * a * 0.6})`;
        g.fillRect((Math.random() * w) | 0, (Math.random() * h) | 0, 1 + (Math.random() * 2 | 0), 1);
    }
}

function faceTex(kind, k) {
    return tex(kind + "-face", 32, 32, (g) => {
        g.fillStyle = k.skin; g.fillRect(0, 0, 32, 32);
        g.fillStyle = k.hair; g.fillRect(0, 0, 32, kind === "grenadier" ? 11 : 7);
        g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(14, 15, 4, 6); // nose shadow
        if (k.face === "shades") {
            g.fillStyle = "#0a0a0a"; g.fillRect(4, 11, 24, 5);
            g.fillStyle = "#6a7a8a"; g.fillRect(6, 12, 4, 1); g.fillRect(19, 12, 4, 1);
            g.fillStyle = "#5a2a1a"; g.fillRect(10, 24, 12, 2);
        } else if (k.face === "bandana") {
            g.fillStyle = "#111"; g.fillRect(8, 13, 4, 3); g.fillRect(20, 13, 4, 3);
            g.fillStyle = "#c02020"; g.fillRect(0, 19, 32, 13);
            g.fillStyle = "#f0e0e0"; for (let i = 0; i < 6; i++) g.fillRect(3 + i * 5, 23 + (i % 2) * 4, 2, 2);
        } else {
            g.strokeStyle = "#222"; g.lineWidth = 1.5; g.strokeRect(6, 12, 8, 5); g.strokeRect(18, 12, 8, 5);
            g.fillStyle = "#222"; g.fillRect(9, 14, 2, 2); g.fillRect(21, 14, 2, 2);
            g.fillStyle = "#7a2a2a"; g.beginPath(); g.ellipse(16, 25, 4, 3, 0, 0, 7); g.fill(); // scared "O" mouth
        }
        grain(g, 32, 32, 30, 0.1);
    });
}
function jacketTex(kind, k) {
    return tex(kind + "-jacket", 32, 32, (g) => {
        g.fillStyle = k.jacket; g.fillRect(0, 0, 32, 32);
        if (kind === "gunner") { g.fillStyle = k.shirt; g.fillRect(11, 0, 10, 32); g.fillStyle = k.jacketHi; g.fillRect(8, 0, 3, 32); g.fillRect(21, 0, 3, 32); }
        if (kind === "ranger") { g.fillStyle = "#e0c040"; g.fillRect(4, 6, 6, 6); g.fillStyle = "#6a5030"; g.fillRect(15, 0, 2, 32); }
        if (kind === "hostage") { g.fillStyle = k.tie; g.fillRect(14, 2, 4, 24); g.fillStyle = "#fff"; g.fillRect(10, 0, 12, 3); }
        if (k.stripes) { g.fillStyle = k.stripes; g.fillRect(0, 0, 2, 32); g.fillRect(30, 0, 2, 32); g.fillRect(15, 0, 2, 32); }
        g.fillStyle = "rgba(0,0,0,.3)"; g.fillRect(0, 28, 32, 4);
        grain(g, 32, 32);
    });
}
function pantsTex(kind, k) {
    return tex(kind + "-pants", 16, 32, (g) => {
        g.fillStyle = k.pants; g.fillRect(0, 0, 16, 32);
        if (k.stripes) { g.fillStyle = k.stripes; g.fillRect(0, 0, 2, 32); }
        g.fillStyle = "rgba(255,255,255,.12)"; g.fillRect(6, 0, 1, 32);
        grain(g, 16, 32, 40, 0.2);
    });
}

export function buildPerson(kind) {
    const k = KINDS[kind];
    const mats = [];
    const M = (opts) => { const m = new THREE.MeshStandardMaterial({ roughness: 0.75, ...opts }); mats.push(m); return m; };
    const jacket = M({ map: jacketTex(kind, k) });
    const sleeve = M({ color: k.jacket });
    const pants = M({ map: pantsTex(kind, k) });
    const boots = M({ color: k.boots, roughness: 0.4 });
    const skin = M({ color: k.skin });
    const hair = M({ color: k.hair });
    const face = M({ map: faceTex(kind, k) });
    const g = new THREE.Group();
    const box = (w, h, d, m, x, y, z = 0, parent = g) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); parent.add(o); return o; };

    // legs + boots
    for (const s of [-1, 1]) {
        box(0.25, 0.8, 0.28, pants, s * 0.15, 0.62);
        box(0.28, 0.24, 0.42, boots, s * 0.15, 0.12, 0.05);
    }
    box(0.58, 0.16, 0.34, M({ color: 0x1a1a1a, metalness: 0.5, roughness: 0.4 }), 0, 1.06); // belt
    // tapered torso: 4-sided cylinder = box with wide shoulders
    const torsoGeo = new THREE.CylinderGeometry(0.5, 0.34, 0.66, 4, 1);
    torsoGeo.rotateY(Math.PI / 4); torsoGeo.scale(1, 1, 0.62);
    const torso = new THREE.Mesh(torsoGeo, jacket); torso.position.y = 1.46; g.add(torso);
    // neck + head (box head with a face texture on the front only)
    box(0.16, 0.12, 0.16, skin, 0, 1.83);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.3), [skin, skin, hair, skin, face, hair]);
    head.position.set(0, 2.0, 0); g.add(head);
    if (kind === "grenadier") box(0.36, 0.14, 0.34, M({ color: 0x202020 }), 0, 2.2); // beanie
    else if (kind === "ranger") { const hat = M({ color: 0x8a6a3a }); box(0.62, 0.04, 0.58, hat, 0, 2.18); box(0.34, 0.16, 0.32, hat, 0, 2.27); }
    else box(0.33, 0.07, 0.31, hair, 0, 2.2);                                          // flat top

    const arm = (side) => {
        const pivot = new THREE.Group(); pivot.position.set(side * 0.5, 1.7, 0);
        box(0.24, 0.24, 0.26, sleeve, 0, 0, 0, pivot);        // shoulder
        box(0.2, 0.6, 0.2, sleeve, 0, -0.34, 0, pivot);       // arm
        box(0.2, 0.2, 0.22, skin, 0, -0.72, 0, pivot);        // fist
        g.add(pivot);
        return pivot;
    };
    const armL = arm(-1), armR = arm(1);
    let gunTip = null, grenadeHand = null;

    if (kind === "gunner") {
        armR.rotation.x = -Math.PI / 2 + 0.1; armR.rotation.z = 0.15;
        armL.rotation.x = -Math.PI / 2 + 0.15; armL.rotation.z = -0.45;
        const gun = box(0.1, 0.16, 0.42, M({ color: 0x18181c, metalness: 0.7, roughness: 0.3 }), 0, -0.82, 0.12, armR);
        gun.rotation.x = Math.PI / 2;
        gunTip = new THREE.Object3D(); gunTip.position.set(0, -1.05, 0.12); armR.add(gunTip);
    } else if (kind === "grenadier") {
        armR.rotation.x = 0.3; armL.rotation.z = -0.25;
        grenadeHand = new THREE.Object3D(); grenadeHand.position.set(0, -0.75, 0); armR.add(grenadeHand);
    } else {
        armL.rotation.z = -(Math.PI - 0.3); armR.rotation.z = Math.PI - 0.3; // hands up
    }

    const hitSpheres = [
        { tag: "head", p: new THREE.Vector3(0, 2.0, 0), r: 0.21 },
        { tag: "body", p: new THREE.Vector3(0, 1.55, 0), r: 0.4 },
        { tag: "body", p: new THREE.Vector3(0, 1.15, 0), r: 0.34 },
        { tag: "body", p: new THREE.Vector3(0, 0.55, 0), r: 0.3 },
    ];
    return { group: g, mats, armL, armR, head, gunTip, grenadeHand, hitSpheres };
}

export function setFlash(person, amount) {
    for (const m of person.mats) m.emissive?.setRGB(amount, amount, amount);
}

export function disposePerson(person) {
    person.group.traverse(o => o.geometry?.dispose());
    person.mats.forEach(m => m.dispose()); // textures are shared/cached
}
