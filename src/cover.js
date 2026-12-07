import * as THREE from "three";
import { psxTexture } from "./psx.js";
import { buildProp, SHADOW } from "./props.js";

// Cover zones: polygons in normalized screen space (0..1, y down) that match real objects
// the projector light falls on (couch, chair, boxes). In-game they become a 3D plane at COVER_DEPTH:
// anything further away (enemies, clays) is hidden behind them, anything closer (grenades) passes in front.
//   look "blackout": solid black, so the projector puts no light on your furniture: the real object IS the cover.
//   look "crate"   : drawn as wooden crates, for testing on a bare wall/monitor.

export const COVER_DEPTH = 12;
const KEY = "room-arcade-cover-v1";

export const DEFAULT_ZONES = [
    [{ x: 0.07, y: 0.63 }, { x: 0.29, y: 0.63 }, { x: 0.29, y: 0.9 }, { x: 0.07, y: 0.9 }],
    [{ x: 0.41, y: 0.7 }, { x: 0.59, y: 0.7 }, { x: 0.59, y: 0.93 }, { x: 0.41, y: 0.93 }],
    [{ x: 0.7, y: 0.55 }, { x: 0.8, y: 0.55 }, { x: 0.8, y: 0.62 }, { x: 0.93, y: 0.62 }, { x: 0.93, y: 0.88 }, { x: 0.7, y: 0.88 }],
];

// ---- polygon helpers (normalized coords) ----
export function pointInPoly(poly, x, y) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i], b = poly[j];
        if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
}
export function bbox(poly) {
    const xs = poly.map(p => p.x), ys = poly.map(p => p.y);
    return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}
// [top, bottom] of the polygon along a vertical line at x
export function verticalSpan(poly, x) {
    const ys = [];
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i], b = poly[j];
        if ((a.x > x) !== (b.x > x)) ys.push(a.y + (x - a.x) * (b.y - a.y) / (b.x - a.x));
    }
    return ys.length >= 2 ? [Math.min(...ys), Math.max(...ys)] : null;
}
// [left, right] along a horizontal line at y
export function horizontalSpan(poly, y) {
    const xs = [];
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i], b = poly[j];
        if ((a.y > y) !== (b.y > y)) xs.push(a.x + (y - a.y) * (b.x - a.x) / (b.y - a.y));
    }
    return xs.length >= 2 ? [Math.min(...xs), Math.max(...xs)] : null;
}

function crateTexture() {
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const g = c.getContext("2d");
    for (let row = 0; row < 4; row++) {
        const y = row * 64;
        g.fillStyle = `hsl(${28 + Math.random() * 6},${45 + Math.random() * 10}%,${36 + Math.random() * 8}%)`;
        g.fillRect(0, y, 256, 64);
        for (let i = 0; i < 40; i++) { // grain
            g.strokeStyle = `rgba(60,30,10,${0.08 + Math.random() * 0.12})`; g.lineWidth = 1 + Math.random() * 2;
            const gy = y + Math.random() * 64;
            g.beginPath(); g.moveTo(0, gy); g.bezierCurveTo(80, gy + Math.random() * 6 - 3, 170, gy + Math.random() * 6 - 3, 256, gy); g.stroke();
        }
        g.fillStyle = "rgba(30,15,5,.85)"; g.fillRect(0, y, 256, 4);
        g.fillStyle = "#222";
        for (const x of [14, 242]) { g.beginPath(); g.arc(x, y + 32, 3, 0, 7); g.fill(); }
    }
    const t = psxTexture(new THREE.CanvasTexture(c), 64);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(0.45, 0.45);
    return t;
}

// ---- themed cover textures (demo look) ----
function coverCanvas(draw, w = 64, h = 64, rx = 0.45, ry = 0.45) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = psxTexture(new THREE.CanvasTexture(c), w);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
    return t;
}
function specks(g, w, h, n, col) { for (let i = 0; i < n; i++) { g.fillStyle = col(); g.fillRect((Math.random() * w) | 0, (Math.random() * h) | 0, 1 + (Math.random() * 3 | 0), 1 + (Math.random() * 2 | 0)); } }
const COVER_TEX = {
    drums: () => coverCanvas((g, w, h) => {
        g.fillStyle = "#3a2a20"; g.fillRect(0, 0, w, h);
        g.fillStyle = "#c4501c"; g.fillRect(3, 2, w - 6, h - 4);
        g.fillStyle = "rgba(255,200,150,.35)"; g.fillRect(8, 2, 6, h - 4);
        g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(w - 14, 2, 10, h - 4);
        g.fillStyle = "#8a3010"; for (const y of [14, 32, 50]) g.fillRect(3, y, w - 6, 3);
        g.fillStyle = "#e8c040"; g.font = "bold 9px monospace"; g.fillText("FUEL", 20, 27); g.fillText("88-J", 20, 45);
        specks(g, w, h, 90, () => `rgba(${60 + Math.random() * 60},30,10,${Math.random() * 0.5})`);
    }, 64, 64, 0.6, 0.4),
    container: () => coverCanvas((g, w, h) => {
        const col = ["#2f6a48", "#2a4f8a", "#8a2a22"][(Math.random() * 3) | 0];
        g.fillStyle = col; g.fillRect(0, 0, w, h);
        for (let x = 0; x < w; x += 8) { g.fillStyle = "rgba(255,255,255,.18)"; g.fillRect(x, 0, 3, h); g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(x + 5, 0, 3, h); }
        specks(g, w, h, 70, () => `rgba(120,60,20,${Math.random() * 0.6})`);
    }, 64, 64, 0.35, 0.25),
    sandbags: () => coverCanvas((g, w, h) => {
        g.fillStyle = "#3a3224"; g.fillRect(0, 0, w, h);
        for (let row = 0; row < 4; row++) for (let i = -1; i < 3; i++) {
            const x = i * 28 + (row % 2) * 14, y = row * 16;
            g.fillStyle = `hsl(40,${30 + Math.random() * 10}%,${55 + Math.random() * 10}%)`;
            g.beginPath(); g.ellipse(x + 14, y + 8, 13, 7, 0, 0, 7); g.fill();
            g.fillStyle = "rgba(0,0,0,.2)"; g.fillRect(x + 4, y + 11, 20, 2);
        }
    }, 64, 64, 0.5, 0.5),
    rock: () => coverCanvas((g, w, h) => {
        g.fillStyle = "#5a5e58"; g.fillRect(0, 0, w, h);
        specks(g, w, h, 300, () => `rgba(${Math.random() < 0.5 ? "20,20,20" : "200,200,190"},${Math.random() * 0.25})`);
        g.strokeStyle = "rgba(20,20,20,.6)"; g.lineWidth = 1.5;
        for (let i = 0; i < 4; i++) { g.beginPath(); let x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += Math.random() * 16 - 8; y += Math.random() * 14; g.lineTo(x, y); } g.stroke(); }
        specks(g, w, 22, 160, () => `rgba(60,${110 + Math.random() * 60},40,${0.4 + Math.random() * 0.5})`); // moss on top
    }, 64, 64, 0.35, 0.35),
    bamboo: () => coverCanvas((g, w, h) => {
        g.fillStyle = "#2a2010"; g.fillRect(0, 0, w, h);
        for (let x = 0; x < w; x += 11) {
            g.fillStyle = `hsl(${55 + Math.random() * 15},45%,${38 + Math.random() * 12}%)`; g.fillRect(x + 1, 0, 9, h);
            g.fillStyle = "rgba(255,255,200,.25)"; g.fillRect(x + 2, 0, 2, h);
            g.fillStyle = "#3a3018"; const n = 10 + Math.random() * 14; for (let y = n; y < h; y += 24) g.fillRect(x + 1, y, 9, 2);
        }
        g.fillStyle = "#4a3418"; g.fillRect(0, 20, w, 3); g.fillRect(0, 44, w, 3);
    }, 64, 64, 0.5, 0.35),
    ferns: () => coverCanvas((g, w, h) => {
        g.fillStyle = "#16301a"; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 40; i++) {
            const x = Math.random() * w, y = Math.random() * h, a = Math.random() * 6.28, len = 8 + Math.random() * 12;
            g.strokeStyle = `hsl(${100 + Math.random() * 30},${45 + Math.random() * 20}%,${22 + Math.random() * 20}%)`; g.lineWidth = 3;
            g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke();
        }
    }, 64, 64, 0.5, 0.5),
    hay: () => coverCanvas((g, w, h) => {
        g.fillStyle = "#c8a040"; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 160; i++) { g.strokeStyle = `hsl(${42 + Math.random() * 10},60%,${45 + Math.random() * 25}%)`; g.lineWidth = 1; const x = Math.random() * w, y = Math.random() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.random() * 10 - 5, y + Math.random() * 3); g.stroke(); }
        g.fillStyle = "#6a4a20"; g.fillRect(0, 18, w, 2); g.fillRect(0, 46, w, 2);
    }, 64, 64, 0.45, 0.45),
};
const THEMES = { shootout: ["crate", "drums", "sandbags", "crate"], claw: ["rock", "bamboo", "ferns", "rock"], clay: ["hay", "crate", "hay"] };
const BACK_DEPTH = COVER_DEPTH + 0.7; // shadow backing sits behind the 3D props, still well in front of enemies

export class CoverZones {
    constructor(game) {
        this.game = game;
        this.group = new THREE.Group();
        game.scene.add(this.group);
        this.holeGroup = new THREE.Group();
        game.scene.add(this.holeGroup);
        this.crateMat = new THREE.MeshStandardMaterial({ map: crateTexture(), roughness: 0.85, fog: false });
        this.blackMat = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false });
        this.edgeMat = new THREE.LineBasicMaterial({ color: 0x2a1608 });
        this.holeGeo = new THREE.CircleGeometry(0.06, 10);
        this.holeMat = new THREE.MeshBasicMaterial({ color: 0x120a04, fog: false });
        this.zones = []; this.look = "crate";
        this.theme = THEMES.shootout; this.themeMats = { crate: this.crateMat };
        this.load();
    }

    load() {
        let d = null;
        try { d = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { /* ignore */ }
        this.zones = d?.zones ?? structuredClone(DEFAULT_ZONES);
        this.look = d?.look ?? "crate";
    }
    save() { try { localStorage.setItem(KEY, JSON.stringify({ zones: this.zones, look: this.look })); } catch (e) { /* ignore */ } }
    resetDefaults() { this.zones = structuredClone(DEFAULT_ZONES); this.save(); this.rebuild(); }
    setLook(look) { this.look = look; this.save(); this.rebuild(); }

    setTheme(mode) { this.theme = THEMES[mode] || THEMES.shootout; this.rebuild(); }
    matFor(i) {
        const kind = this.theme[i % this.theme.length];
        return (this.themeMats[kind] ||= new THREE.MeshStandardMaterial({ map: COVER_TEX[kind](), roughness: 0.9, fog: false }));
    }
    rebuild() {
        for (const o of [...this.group.children]) {
            this.group.remove(o);
            o.traverse(c => { c.geometry?.dispose(); if (c.userData.ownMat) [].concat(c.material).forEach(m => m.dispose()); }); // shared materials stay
        }
        this.clearHoles();
        this.zones.forEach((z, zi) => {
            if (z.length < 3) return;
            if (this.look === "blackout") { // projector off on the real object: exact polygon, nothing else
                const pts = z.map(p => { const w = this.game.worldAt(p.x, p.y, COVER_DEPTH); return new THREE.Vector2(w.x, w.y); });
                const mesh = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts)), this.blackMat);
                mesh.position.z = -COVER_DEPTH;
                this.group.add(mesh);
                return;
            }
            const kind = this.theme[zi % this.theme.length];
            // exact outline as a dark backing (shade between props, and the occluder for anything behind)
            const pts = z.map(p => { const w = this.game.worldAt(p.x, p.y, BACK_DEPTH); return new THREE.Vector2(w.x, w.y); });
            const back = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts)), this.shadowMat(kind));
            back.position.z = -BACK_DEPTH;
            this.group.add(back);
            this.group.add(buildProp(kind, z, this.game, COVER_DEPTH, { bbox, verticalSpan }));
        });
    }
    shadowMat(kind) { return ((this.shadowMats ||= {})[kind] ||= new THREE.MeshBasicMaterial({ color: SHADOW[kind] ?? 0x111111, fog: false })); }

    // demo-look props wear down under fire. The dark backing keeps covering, so gameplay is unchanged.
    damageProp(m, point) {
        const g = this.game, ud = m.userData, kind = ud.prop;
        if (ud.wrecked) return false;
        ud.hp ??= { crate: 4, drums: 3, sandbags: 5, bamboo: 3, hay: 5, rock: 1e9, ferns: 1e9 }[kind] ?? 4;
        if (!ud.ownMat) { // own copy so only this prop darkens
            m.material = Array.isArray(m.material) ? m.material.map(x => x.clone()) : m.material.clone();
            ud.ownMat = true;
        }
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach(x => x.color.multiplyScalar(0.9));
        m.rotation.z += (Math.random() - 0.5) * 0.03;
        if (kind === "ferns") { g.fx.burst(point, { count: 10, color: 0x3a7a2a, speed: 3, size: 0.08, life: 0.9, g: 3, flat: 0.5 }); m.rotation.y += 0.1; }
        if (--ud.hp > 0) return false;
        ud.wrecked = true;
        const wp = new THREE.Vector3(); m.getWorldPosition(wp);
        switch (kind) {
            case "drums": // oil drum cooks off
                m.visible = false;
                g.explosion(wp, 0.9);
                g.mode?.blastAt?.(wp);
                g.hud.popup("KABOOM!", g.toScreen(wp).x, g.toScreen(wp).y - 40, { color: "#ff8a20", size: 5 });
                break;
            case "crate": // splinters and slumps
                g.fx.burst(wp, { count: 30, color: 0x8a5a2a, speed: 7, size: 0.18, life: 1.2, g: 12, flat: 0.4 });
                g.sfx.shatter();
                m.scale.y *= 0.55; m.position.y -= (m.geometry.parameters.height || 1) * 0.22; m.rotation.z += (Math.random() - 0.5) * 0.3;
                mats.forEach(x => x.color.multiplyScalar(0.7));
                break;
            case "hay": // straw everywhere
                g.fx.burst(wp, { count: 40, color: 0xd8b050, speed: 6, size: 0.12, life: 1.6, g: 4, flat: 0.6 });
                m.scale.multiplyScalar(0.82);
                break;
            case "sandbags": // bag splits, sand pours out
                g.fx.burst(wp, { count: 26, color: 0xc8b088, speed: 3, size: 0.09, life: 1.2, g: 14 });
                m.scale.y *= 0.5; m.position.y -= 0.08;
                break;
            case "bamboo": // pole snaps
                g.fx.burst(wp, { count: 12, color: 0x9a9a4a, speed: 4, size: 0.1, life: 0.9, g: 10 });
                m.rotation.z += (Math.random() < 0.5 ? -1 : 1) * 0.5;
                break;
        }
        return kind === "drums";
    }

    clearHoles() { for (const o of [...this.holeGroup.children]) this.holeGroup.remove(o); }

    // index of zone under a normalized point, or -1
    hit(nx, ny) {
        for (let i = 0; i < this.zones.length; i++) if (this.zones[i].length >= 3 && pointInPoly(this.zones[i], nx, ny)) return i;
        return -1;
    }

    // a shot landed on cover
    impact(nx, ny) {
        const g = this.game;
        let p = g.worldAt(nx, ny, COVER_DEPTH - 0.02), normal = new THREE.Vector3(0, 0, 1);
        if (this.look !== "blackout") { // put the bullet hole on whatever prop surface was actually hit
            (this.ray ||= new THREE.Raycaster()).setFromCamera(new THREE.Vector2(nx * 2 - 1, 1 - ny * 2), g.camera);
            this.group.updateMatrixWorld();
            const hit = this.ray.intersectObjects(this.group.children, true).find(h => h.object.visible);
            if (hit?.face) {
                normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
                if (normal.z < 0) normal.negate();
                p = hit.point.clone().addScaledVector(normal, 0.02);
                if (hit.object.userData.prop && this.damageProp(hit.object, hit.point)) return; // it broke: no hole to leave
            }
        }
        g.sfx.thunk(); if (Math.random() < 0.4) g.sfx.ricochet();
        if (this.look === "blackout") {
            g.fx.burst(p, { count: 6, kind: "spark", color: 0xffcc88, speed: 4, size: 0.05, life: 0.25, dir: new THREE.Vector3(0, 0, 1), g: 0 });
            return;
        }
        const h = new THREE.Mesh(this.holeGeo, this.holeMat); h.position.copy(p);
        h.lookAt(p.clone().add(normal)); h.rotateZ(Math.random() * 6);
        this.holeGroup.add(h);
        if (this.holeGroup.children.length > 80) this.holeGroup.remove(this.holeGroup.children[0]);
        g.fx.burst(p, { count: 10, color: 0xb07a40, speed: 4, size: 0.07, life: 0.7, dir: new THREE.Vector3(0, 0.5, 1), g: 12, flat: 0.3 });
        g.fx.burst(p, { count: 5, kind: "spark", color: 0xffcc66, speed: 5, size: 0.04, life: 0.2, g: 0 });
    }
}

// ---- editor -----------------------------------------------------------
export class CoverEditor {
    constructor(game) {
        this.game = game;
        this.cur = []; this.drag = null; this.mouse = { x: 0.5, y: 0.5 };
        this.help = document.getElementById("editHelp");
        const N = e => ({ x: e.clientX / innerWidth, y: e.clientY / innerHeight });
        window.addEventListener("pointerdown", e => { if (this.active) this.down(N(e), e.button); });
        window.addEventListener("pointermove", e => { if (!this.active) return; this.mouse = N(e); if (this.drag) this.moveDrag(); });
        window.addEventListener("pointerup", () => { if (this.active && this.drag) { this.drag = null; this.commitChanges(); } });
    }
    get active() { return this.game.state === "edit"; }
    get zones() { return this.game.cover.zones; }

    enter() {
        this.cur = []; this.drag = null;
        this.help.style.display = "block";
        document.body.classList.add("editing");
    }
    exit() {
        if (this.cur.length >= 3) this.zones.push(this.cur);
        this.cur = [];
        this.help.style.display = "none";
        document.body.classList.remove("editing");
        this.commitChanges();
    }
    commitChanges() { this.game.cover.save(); this.game.cover.rebuild(); }

    near(a, b, px = 14) { return Math.hypot((a.x - b.x) * innerWidth, (a.y - b.y) * innerHeight) < px; }

    down(p, button) {
        if (button === 2) {
            if (this.cur.length) { this.cur = []; return; }
            const i = this.game.cover.hit(p.x, p.y);
            if (i >= 0) { this.zones.splice(i, 1); this.commitChanges(); }
            return;
        }
        if (button !== 0) return;
        if (!this.cur.length) {
            for (let zi = 0; zi < this.zones.length; zi++)
                for (let vi = 0; vi < this.zones[zi].length; vi++)
                    if (this.near(p, this.zones[zi][vi])) { this.drag = { zi, vi }; return; }
        }
        if (this.cur.length >= 3 && this.near(p, this.cur[0], 18)) { this.close(); return; }
        this.cur.push(p);
    }
    moveDrag() {
        const { zi, vi } = this.drag;
        this.zones[zi][vi] = { x: Math.min(1, Math.max(0, this.mouse.x)), y: Math.min(1, Math.max(0, this.mouse.y)) };
    }
    close() {
        if (this.cur.length >= 3) { this.zones.push(this.cur); this.commitChanges(); }
        this.cur = [];
    }
    key(e) {
        if (e.code === "Enter") this.close();
        else if (e.code === "Backspace") this.cur.pop();
        else if (e.code === "KeyC") { this.zones.length = 0; this.cur = []; this.commitChanges(); }
        else if (e.code === "KeyR") { this.cur = []; this.game.cover.resetDefaults(); }
        else if (e.code === "Escape" || e.code === "KeyE") { this.game.exitEditor(); }
    }

    draw(c) {
        const W = innerWidth, H = innerHeight;
        // bright grid so the projector lights the room and you can see your furniture
        c.fillStyle = "#9a9a9a"; c.fillRect(0, 0, W, H);
        c.strokeStyle = "rgba(255,255,255,.5)"; c.lineWidth = 1;
        const step = Math.min(W, H) / 12;
        c.beginPath();
        for (let x = 0; x < W; x += step) { c.moveTo(x, 0); c.lineTo(x, H); }
        for (let y = 0; y < H; y += step) { c.moveTo(0, y); c.lineTo(W, y); }
        c.stroke();
        const path = (pts, close) => {
            c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo : c.moveTo).call(c, p.x * W, p.y * H)); if (close) c.closePath();
        };
        this.zones.forEach((z, i) => {
            path(z, true);
            c.fillStyle = "rgba(0,0,0,.88)"; c.fill();
            c.strokeStyle = "#3cf"; c.lineWidth = 3; c.stroke();
            for (const p of z) { c.fillStyle = "#3cf"; c.fillRect(p.x * W - 6, p.y * H - 6, 12, 12); }
            const b = bbox(z);
            c.fillStyle = "#3cf"; c.font = "bold 16px system-ui"; c.textAlign = "center";
            c.fillText(`cover ${i + 1}`, (b.minX + b.maxX) / 2 * W, (b.minY + b.maxY) / 2 * H);
        });
        if (this.cur.length) {
            path([...this.cur, this.mouse], false);
            c.strokeStyle = "#ffcc22"; c.lineWidth = 3; c.setLineDash([10, 6]); c.stroke(); c.setLineDash([]);
            this.cur.forEach((p, i) => {
                c.fillStyle = i === 0 ? "#ff3344" : "#ffcc22";
                c.beginPath(); c.arc(p.x * W, p.y * H, i === 0 ? 9 : 6, 0, 7); c.fill();
            });
        }
    }
}
