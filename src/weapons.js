import * as THREE from "three";

// Weapon handling. Everything is in screen pixels so it behaves the same for a mouse or a light gun:
// the gun reports where you pointed, the weapon decides where the shot actually lands.
//   spread  : random scatter radius of each shot
//   bloom   : extra scatter added per shot (decays over time) - sustained fire gets inaccurate
//   climb   : recoil pushes the point of impact up/sideways per shot (decays back)
//   sway    : slow drift of the point of impact (breathing) - you have to time the shot
//   pellets : shotgun pattern radius (one shot covers an area)
//   range   : clays further than full break reliably only out to it; beyond, chance falls to minChance at max
export const WEAPONS = {
    shotgun: {
        key: "shotgun", name: "PUMP SHOTGUN", blurb: "WIDE SPREAD. WEAK AT RANGE.",
        mag: 2, perPull: true, reload: 0.55, cycle: 0.45, auto: false,
        spread: 0, bloom: 0, climb: 0, sway: 0, pellets: 48,
        range: { full: 19, max: 30, minChance: 0.2 }, kick: 0.24, sound: "shotgun",
        stats: { power: 5, range: 2, accuracy: 5, rate: 2 },
    },
    rifleAR: {
        key: "rifleAR", name: "ASSAULT RIFLE", blurb: "FAST BUT WILD. RECOIL CLIMBS.",
        mag: 30, perPull: false, reload: 1.5, cycle: 0.085, semiCycle: 0.13, auto: true,
        spread: 7, bloom: 5, bloomMax: 42, climb: 9, sway: 0, pellets: 0,
        range: { full: 24, max: 34, minChance: 0.55 }, kick: 0.06, sound: "rifleAR",
        stats: { power: 3, range: 3, accuracy: 2, rate: 5 },
    },
    rifle: {
        key: "rifle", name: "BOLT RIFLE", blurb: "PINPOINT. AIM SWAYS. SLOW.",
        mag: 5, perPull: false, reload: 1.6, cycle: 0.8, auto: false,
        spread: 0, bloom: 0, climb: 0, sway: 9, pellets: 0,
        range: { full: 99, max: 100, minChance: 1 }, kick: 0.3, sound: "rifle",
        stats: { power: 5, range: 5, accuracy: 5, rate: 1 },
    },
};

// Runtime handling state for the current weapon
export class Handling {
    constructor(w) { this.w = w; this.bloom = 0; this.climb = { x: 0, y: 0 }; this.t = 0; this.semi = false; }
    update(dt) {
        this.t += dt;
        this.bloom = Math.max(0, this.bloom - dt * 55);
        const k = Math.max(0, 1 - dt * 6);
        this.climb.x *= k; this.climb.y *= k;
    }
    swayOffset() {
        const s = this.w.sway; if (!s) return { x: 0, y: 0 };
        return { x: Math.sin(this.t * 1.3) * s + Math.sin(this.t * 3.1) * s * 0.3, y: Math.cos(this.t * 1.7) * s * 0.8 };
    }
    // where the shot really lands, then apply recoil for the next one
    fire(x, y) {
        const w = this.w, sw = this.swayOffset();
        const r = (w.spread + this.bloom) * Math.sqrt(Math.random()), a = Math.random() * Math.PI * 2;
        const hx = x + sw.x + this.climb.x + Math.cos(a) * r;
        const hy = y + sw.y + this.climb.y + Math.sin(a) * r;
        this.bloom = Math.min(w.bloomMax ?? 0, this.bloom + w.bloom);
        this.climb.y -= w.climb; this.climb.x += (Math.random() - 0.5) * w.climb * 0.9;
        return { x: hx, y: hy };
    }
    get spreadNow() { return this.w.spread + this.bloom; }
    get cycle() { return this.w.auto && this.semi ? this.w.semiCycle : this.w.cycle; }
    get autoFire() { return this.w.auto && !this.semi; }
}

// ---- first-person gun models (low-poly) ----
function mats() {
    return {
        steel: new THREE.MeshStandardMaterial({ color: 0x6a707a, metalness: 0.35, roughness: 0.4 }),
        dark: new THREE.MeshStandardMaterial({ color: 0x3a3e46, metalness: 0.2, roughness: 0.55 }),
        wood: new THREE.MeshStandardMaterial({ color: 0x9a5a28, roughness: 0.55 }),
        glass: new THREE.MeshStandardMaterial({ color: 0x3a5a8a, metalness: 0.5, roughness: 0.1 }),
    };
}
// Model space: barrel points down -z, muzzle returned as an Object3D.
export function buildGunModel(key) {
    const m = mats(), g = new THREE.Group();
    const box = (w, h, d, mat, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); o.position.set(x, y, z); g.add(o); return o; };
    const cyl = (r, len, mat, x, y, z, seg = 8) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat); o.rotation.x = Math.PI / 2; o.position.set(x, y, z); g.add(o); return o; };
    const muzzle = new THREE.Object3D();
    if (key === "shotgun") {
        cyl(0.028, 0.9, m.steel, 0, 0.03, -0.55);
        cyl(0.022, 0.75, m.steel, 0, -0.02, -0.5);           // magazine tube
        box(0.08, 0.07, 0.22, m.wood, 0, -0.02, -0.45);       // pump
        box(0.08, 0.11, 0.26, m.dark, 0, 0.0, -0.05);         // receiver
        box(0.07, 0.13, 0.42, m.wood, 0, -0.05, 0.28).rotation.x = 0.12;
        muzzle.position.set(0, 0.03, -1.0);
    } else if (key === "rifleAR") {
        box(0.07, 0.12, 0.38, m.dark, 0, 0, -0.05);           // receiver
        box(0.075, 0.09, 0.32, m.dark, 0, 0.0, -0.4);         // handguard
        cyl(0.016, 0.3, m.steel, 0, 0.01, -0.7);
        box(0.05, 0.2, 0.09, m.dark, 0, -0.15, -0.05).rotation.x = -0.25; // magazine
        box(0.04, 0.06, 0.18, m.dark, 0, 0.09, -0.05);        // carry rail / sight
        box(0.06, 0.1, 0.3, m.dark, 0, -0.03, 0.27);          // stock
        box(0.04, 0.12, 0.05, m.dark, 0, -0.1, 0.08).rotation.x = 0.3; // grip
        muzzle.position.set(0, 0.01, -0.86);
    } else {
        cyl(0.02, 0.95, m.steel, 0, 0.02, -0.6);
        box(0.07, 0.09, 0.3, m.steel, 0, 0.0, -0.05);         // action
        cyl(0.035, 0.32, m.dark, 0, 0.1, -0.08);              // scope
        cyl(0.045, 0.06, m.dark, 0, 0.1, -0.26); cyl(0.04, 0.06, m.dark, 0, 0.1, 0.09);
        box(0.02, 0.02, 0.06, m.steel, 0.06, 0.03, 0.06);     // bolt handle
        box(0.075, 0.12, 0.62, m.wood, 0, -0.04, 0.05).rotation.x = 0.05;
        muzzle.position.set(0, 0.02, -1.08);
    }
    g.add(muzzle);
    return { group: g, muzzle };
}

// First-person gun drawn in its own pass, bottom-right, aimed at the pointer, with recoil.
export class Viewmodel {
    constructor() {
        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(50, 1, 0.01, 10);
        this.scene.add(new THREE.HemisphereLight(0xffffff, 0x404040, 1.6));
        const d = new THREE.DirectionalLight(0xfff0e0, 2.6); d.position.set(1, 2, 1); this.scene.add(d);
        const rim = new THREE.DirectionalLight(0xa0c0ff, 1.4); rim.position.set(-2, 1, -1); this.scene.add(rim);
        this.root = new THREE.Group(); this.scene.add(this.root);
        this.gun = null; this.kick = 0; this.cycleAnim = 0; this.flash = null; this.visible = true;
        const c = document.createElement("canvas"); c.width = c.height = 64;
        const x = c.getContext("2d"); const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
        gr.addColorStop(0, "rgba(255,255,220,1)"); gr.addColorStop(0.3, "rgba(255,200,80,.9)"); gr.addColorStop(1, "rgba(255,120,0,0)");
        x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
        this.flashMat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, color: new THREE.Color(2.5, 2.2, 1.6) });
    }
    set(key) {
        if (this.gun) { this.root.remove(this.gun.group); this.gun.group.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); }); }
        this.gun = key ? buildGunModel(key) : null;
        if (this.gun) {
            this.root.add(this.gun.group);
            this.flash = new THREE.Sprite(this.flashMat); this.flash.scale.setScalar(0.25); this.flash.visible = false;
            this.gun.muzzle.add(this.flash);
        }
    }
    fire(kick) { this.kick = Math.min(1, this.kick + kick * 3); this.cycleAnim = 1; if (this.flash) { this.flash.visible = true; this.flash.material.rotation = Math.random() * 6; this.flashT = 0.05; } }
    update(dt, x, y) {
        if (!this.gun) return;
        this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix();
        this.kick = Math.max(0, this.kick - dt * 5);
        this.cycleAnim = Math.max(0, this.cycleAnim - dt * 2.5);
        if (this.flashT !== undefined && (this.flashT -= dt) <= 0) this.flash.visible = false;
        // aim: point the barrel at the pointer's direction
        const nx = x / innerWidth * 2 - 1, ny = -(y / innerHeight * 2 - 1);
        const target = new THREE.Vector3(nx, ny, 0.5).unproject(this.camera).normalize().multiplyScalar(5);
        const G = this.gun.group;
        G.position.set(0.3 + nx * 0.06, -0.26 + ny * 0.05 - this.cycleAnim * 0.03, -0.62 + this.kick * 0.1);
        G.lookAt(target);
        G.rotateY(Math.PI);           // lookAt aims +z; the models' barrels point -z
        G.rotateX(this.kick * 0.35);  // muzzle flip
        G.scale.setScalar(0.55);
    }
    render(r) {
        if (!this.gun || !this.visible) return;
        r.clearDepth();
        r.render(this.scene, this.camera);
    }
}
