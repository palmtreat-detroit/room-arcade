import * as THREE from "three";

// Shots that miss every target hit the backdrop: a ray into the background scene finds the real
// surface (wall, car, road, terrain, tree), leaves a bullet hole there and kicks up dust/chips.
// Objects tagged with breakable() take damage and can break or blow up.

// Tag an object as destructible. hp = hits to break; onHit(game, point) each hit; onBreak(game, point) at 0.
export function breakable(obj, { hp = 1, points = 100, label = null, color = "#ff8a20", onHit = null, onBreak = null }) {
    obj.userData.breakable = { hp, points, label, color, onHit, onBreak, broken: false };
    return obj;
}
// excluded from bullet rays (sky, light beams, sun glow)
export function noHit(obj) { obj.userData.noHit = true; return obj; }

const MAX_DECALS = 160;

export class WorldDamage {
    constructor(game) {
        this.g = game;
        this.group = new THREE.Group();
        game.bgScene.add(this.group);
        this.ray = new THREE.Raycaster();
        this.ray.far = 700;
        const c = document.createElement("canvas"); c.width = c.height = 32;
        const x = c.getContext("2d");
        const grd = x.createRadialGradient(16, 16, 0, 16, 16, 15);
        grd.addColorStop(0, "rgba(5,4,3,1)"); grd.addColorStop(0.45, "rgba(15,12,10,1)");
        grd.addColorStop(0.6, "rgba(150,140,120,.7)"); grd.addColorStop(1, "rgba(60,50,40,0)");
        x.fillStyle = grd; x.fillRect(0, 0, 32, 32);
        x.strokeStyle = "rgba(10,8,6,.7)"; x.lineWidth = 1;
        for (let i = 0; i < 6; i++) { const a = Math.random() * 6.28, r = 6 + Math.random() * 8; x.beginPath(); x.moveTo(16, 16); x.lineTo(16 + Math.cos(a) * r, 16 + Math.sin(a) * r); x.stroke(); } // cracks
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
        t.magFilter = THREE.NearestFilter;
        this.holeMat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
        this.holeGeo = new THREE.PlaneGeometry(1, 1);
        this.damaged = false;
    }

    clear() { for (const o of [...this.group.children]) this.group.remove(o); }

    cast(nx, ny) {
        const root = this.g.world?.root; if (!root) return null;
        this.ray.setFromCamera(new THREE.Vector2(nx * 2 - 1, 1 - ny * 2), this.g.camera);
        for (const h of this.ray.intersectObject(root, true)) {
            const o = h.object;
            if (!o.isMesh || !o.visible || o.material?.blending === THREE.AdditiveBlending) continue;
            let skip = false, br = null;
            for (let p = o; p; p = p.parent) { if (p.userData.noHit) { skip = true; break; } if (!br && p.userData.breakable && !p.userData.breakable.broken) br = p; }
            if (skip) continue;
            return { ...h, br };
        }
        return null;
    }

    // returns "break" | "hit" | null
    shot(nx, ny, x, y, { spreadPx = 0 } = {}) {
        const g = this.g;
        const h = this.cast(nx, ny);
        // shotgun pellets: a few extra rays only look for breakables (cans, lamps...)
        let brHit = h?.br ? h : null;
        if (!brHit && spreadPx > 0) {
            for (let i = 0; i < 18 && !brHit; i++) { // two rings of pellets
                const a = i / 9 * Math.PI * 2 + (i >= 9 ? 0.35 : 0), r = spreadPx * (i < 9 ? 0.35 : 0.75);
                const e = this.cast((x + Math.cos(a) * r) / innerWidth, (y + Math.sin(a) * r) / innerHeight);
                if (e?.br) brHit = e;
            }
        }
        if (!h && !brHit) return null;
        let result = "hit";
        if (h) this.decal(h);
        if (brHit) result = this.damage(brHit.br, brHit.point) ? "break" : "hit";
        this.damaged = true;
        return result;
    }

    damage(obj, point) {
        const g = this.g, b = obj.userData.breakable;
        b.hp--;
        b.onHit?.(g, point);
        if (b.hp > 0) return false;
        b.broken = true;
        b.onBreak?.(g, point);
        const s = g.toScreen(point);
        if (b.points) g.addScore(b.points, s.x, s.y - 30, b.label ? `${b.label} +${b.points}` : `+${b.points}`, b.color);
        return true;
    }

    decal(h) {
        const g = this.g;
        const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 0, 1);
        if (n.dot(this.ray.ray.direction) > 0) n.negate();
        const d = h.distance;
        const m = new THREE.Mesh(this.holeGeo, this.holeMat);
        m.position.copy(h.point).addScaledVector(n, 0.02 + d * 0.0005);
        m.lookAt(h.point.clone().add(n));
        m.rotateZ(Math.random() * 6.28);
        m.scale.setScalar(THREE.MathUtils.clamp(d * 0.03, 0.3, 5) * (0.8 + Math.random() * 0.4));
        this.group.add(m);
        if (this.group.children.length > MAX_DECALS) this.group.remove(this.group.children[0]);
        // dust / chips in the surface colour, scaled up with distance so they read on screen
        const mat = Array.isArray(h.object.material) ? h.object.material[0] : h.object.material;
        const col = mat?.vertexColors ? 0x8a7a5a : mat?.map ? 0x9a8c78 : (mat?.color?.getHex() ?? 0x888888);
        const k = Math.max(1, d / 14), up = n.y > 0.7;
        g.fx.burst(h.point, { count: up ? 12 : 8, color: col, speed: 3.5 * k, size: 0.07 * k, life: 0.6, g: 9 * k, dir: n.clone().add(new THREE.Vector3(0, up ? 1.2 : 0.3, 0)).normalize() });
        g.fx.burst(h.point, { count: 4, kind: "spark", color: 0xffdd99, speed: 3 * k, size: 0.035 * k, life: 0.15, g: 0 });
    }
}
