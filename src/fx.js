import * as THREE from "three";

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();

class Pool {
    constructor(scene, geo, mat, max) {
        this.mesh = new THREE.InstancedMesh(geo, mat, max);
        this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.mesh.setColorAt(0, new THREE.Color());
        this.mesh.frustumCulled = false;
        this.mesh.count = 0;
        this.max = max; this.items = [];
        scene.add(this.mesh);
    }
    add(o) { if (this.items.length >= this.max) this.items.shift(); this.items.push(o); }
    clear() { this.items = []; }
    update(dt) {
        const items = this.items;
        let n = 0;
        for (let i = items.length - 1; i >= 0; i--) {
            const o = items[i];
            o.life -= dt;
            if (o.life <= 0) { items.splice(i, 1); continue; }
            o.vel.y -= o.g * dt;
            o.vel.multiplyScalar(Math.max(0, 1 - o.drag * dt));
            o.pos.addScaledVector(o.vel, dt);
            o.rot.x += o.spin.x * dt; o.rot.y += o.spin.y * dt; o.rot.z += o.spin.z * dt;
        }
        for (const o of items) {
            const k = o.life / o.maxLife;
            const sc = o.size * (o.shrink ? Math.min(1, k * 2) : 1) * (o.grow ? 1 + (1 - k) * o.grow : 1);
            _q.setFromEuler(_e.set(o.rot.x, o.rot.y, o.rot.z));
            _m.compose(o.pos, _q, _s.set(sc, sc * o.flat, sc));
            this.mesh.setMatrixAt(n, _m);
            this.mesh.setColorAt(n, o.color);
            n++;
        }
        this.mesh.count = n;
        this.mesh.instanceMatrix.needsUpdate = true;
        if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
}

function radialTexture() {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.25, "rgba(255,255,255,.8)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

export class Fx {
    constructor(scene) {
        this.scene = scene;
        this.debris = new Pool(scene, new THREE.TetrahedronGeometry(1), new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.1 }), 900);
        this.sparks = new Pool(scene, new THREE.BoxGeometry(1, 1, 1),
            new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }), 700);
        this.flashTex = radialTexture();
        this.flashes = [];
    }

    // Burst of particles at a world position.
    burst(pos, { count = 20, color = 0xffffff, colorVar = 0.15, speed = 4, size = 0.08, g = 9.8, life = 0.9, kind = "debris",
        dir = null, spread = 1, drag = 0.5, flat = 1, shrink = true, grow = 0 } = {}) {
        const pool = kind === "spark" ? this.sparks : this.debris;
        const base = new THREE.Color(color);
        for (let i = 0; i < count; i++) {
            const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(spread);
            if (dir) v.add(dir);
            v.multiplyScalar(speed * (0.4 + Math.random() * 0.8));
            const col = base.clone().offsetHSL((Math.random() - 0.5) * colorVar * 0.2, 0, (Math.random() - 0.5) * colorVar);
            const l = life * (0.6 + Math.random() * 0.6);
            pool.add({
                pos: pos.clone(), vel: v, g, drag, flat, shrink, grow,
                rot: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6),
                spin: new THREE.Vector3((Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20),
                size: size * (0.5 + Math.random()), life: l, maxLife: l, color: col,
            });
        }
    }

    // Additive glow sprite (muzzle flash, explosion core).
    flash(pos, { color = 0xffcc66, size = 1, dur = 0.12, grow = 1.5 } = {}) {
        const mat = new THREE.SpriteMaterial({ map: this.flashTex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
        const s = new THREE.Sprite(mat);
        s.position.copy(pos); s.scale.setScalar(size);
        this.scene.add(s);
        this.flashes.push({ s, t: 0, dur, size, grow });
    }

    clear() {
        this.debris.clear(); this.sparks.clear();
        for (const f of this.flashes) { this.scene.remove(f.s); f.s.material.dispose(); }
        this.flashes = [];
    }

    update(dt) {
        this.debris.update(dt); this.sparks.update(dt);
        this.flashes = this.flashes.filter(f => {
            f.t += dt;
            const k = f.t / f.dur;
            if (k >= 1) { this.scene.remove(f.s); f.s.material.dispose(); return false; }
            f.s.scale.setScalar(f.size * (1 + k * f.grow));
            f.s.material.opacity = 1 - k;
            return true;
        });
    }
}
