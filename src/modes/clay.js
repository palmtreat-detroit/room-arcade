import * as THREE from "three";
import { COVER_DEPTH, bbox, verticalSpan } from "../cover.js";
import { WEAPONS, Handling } from "../weapons.js";

// Clay Range: pulls of 1-2 clays. Some clays launch from behind your cover zones. Later pulls fly further out.
// Three guns: shotgun (2 shells per pull, big pattern, clays past ~19 units often just CHIP),
// assault rifle (30-round mag, auto/semi, recoil climbs and spread blooms), bolt rifle (pinpoint, sways, long-shot bonus).
const PLAN = [1, 1, 1, 1, 2, 1, 2, 1, 2, 2, 1, 2, 2, 2];
const rand = (a, b) => a + Math.random() * (b - a);

export class ClayMode {
    constructor(game, pick = { key: "shotgun", semi: false }) {
        this.g = game;
        this.title = "CLAY RANGE";
        this.lives = 0; this.usesCover = false;
        this.pick = pick;
        this.setWeapon(pick.key, true);
        this.geo = new THREE.CylinderGeometry(0.5, 0.56, 0.13, 10);
        this.mat = new THREE.MeshStandardMaterial({ color: 0xff6a1a, roughness: 0.5 });
        this.goldMat = new THREE.MeshStandardMaterial({ color: 0xffd23a, roughness: 0.25, metalness: 0.7, emissive: 0x553300 });
        this.clays = []; this.queue = [];
        this.pull = 0; this.nextPullT = 2.2; this.total = PLAN.reduce((a, b) => a + b, 0);
        this.launched = 0; this.broken = 0; this.streak = 0; this.bestStreak = 0;
        this.pullHits = 0; this.pullSize = 0; this.done = false; this.endT = 0;
        this.chips = 0; this.longShots = 0; this.usedGuns = new Set([pick.key]);
    }

    setWeapon(key, initial = false) {
        const w = WEAPONS[key], g = this.g;
        if (!w || (this.weapon === w && !initial)) return;
        this.weapon = w; this.gun = w.key; this.shells = w.key === "shotgun";
        this.mag = w.mag; this.reloadTime = w.reload;
        g.handling = new Handling(w); g.handling.semi = !!this.pick.semi;
        g.viewmodel.set(w.key);
        if (initial) return;
        this.usedGuns.add(key);
        this.pick.key = key; g.saveGunPick();
        const p = g.p;
        p.mag = w.mag; p.ammo = w.mag; p.reloadT = 0; p.cycleT = 0.25; // swapping is a free reload, but costs a beat
        this.streak = 0;
        w.key === "shotgun" ? g.sfx.pump() : w.key === "rifle" ? g.sfx.bolt() : g.sfx.reload();
        g.hud.popup(w.name, innerWidth / 2, innerHeight * 0.72, { color: "#ffcc22", size: 4.5, dur: 1 });
        g.refreshHud(); this.info();
    }
    toggleFireMode() {
        const g = this.g, h = g.handling;
        if (!this.weapon.auto) return;
        h.semi = !h.semi; this.pick.semi = h.semi; g.saveGunPick();
        g.sfx.click(1400);
        g.hud.popup(h.semi ? "SEMI-AUTO" : "FULL AUTO", innerWidth / 2, innerHeight * 0.72, { color: "#44ff88", size: 4 });
        g.refreshHud();
    }
    weaponLabel() { const h = this.g.handling; return this.weapon.name + (this.weapon.auto ? (h?.semi ? " · SEMI" : " · AUTO") : ""); }
    onAux() { this.toggleFireMode(); }
    onKey(e) {
        if (e.code === "Digit1") this.setWeapon("shotgun");
        else if (e.code === "Digit2") this.setWeapon("rifleAR");
        else if (e.code === "Digit3") this.setWeapon("rifle");
        else if (e.code === "KeyX") this.toggleFireMode();
    }

    get mult() { return Math.min(5, 1 + Math.floor(this.streak / 3)); }

    start() {
        const sub = { shotgun: "2 SHELLS PER PULL · CLOSE CLAYS BREAK BEST", rifleAR: "HOLD THE TRIGGER · MIND THE CLIMB · X = AUTO/SEMI", rifle: "ONE CLEAN SHOT · TIME THE SWAY · LONG SHOTS PAY" }[this.weapon.key];
        this.g.hud.banner("CLAY RANGE", { sub });
        this.info();
    }

    info() {
        this.g.hud.setInfo(`PULL ${Math.min(this.pull, PLAN.length)}/${PLAN.length} · BROKEN ${this.broken}/${this.total}`);
        this.g.hud.setScore(this.g.p.score, this.streak >= 3 ? `x${this.mult} STREAK ${this.streak}` : "");
    }

    startPull() {
        const n = PLAN[this.pull++];
        this.pullSize = n; this.pullHits = 0;
        if (this.weapon.perPull) { this.g.p.ammo = this.mag; this.g.p.reloadT = 0; this.g.sfx.pump(); this.g.refreshHud(); }
        for (let i = 0; i < n; i++) this.queue.push(0.35 + i * rand(0.15, 0.5));
        this.info();
    }

    launch() {
        const g = this.g;
        const zones = g.cover.zones.filter(z => z.length >= 3);
        let start, apex;
        if (zones.length && Math.random() < 0.45) {
            const z = zones[(Math.random() * zones.length) | 0], b = bbox(z);
            const sx = rand(b.minX + (b.maxX - b.minX) * 0.25, b.maxX - (b.maxX - b.minX) * 0.25);
            const span = verticalSpan(z, sx);
            start = { x: sx, y: span ? (span[0] + span[1]) / 2 : (b.minY + b.maxY) / 2 };
            apex = { x: Math.min(0.88, Math.max(0.12, sx + rand(-0.3, 0.3))), y: rand(0.1, 0.32) };
        } else {
            const left = Math.random() < 0.5;
            start = { x: left ? -0.1 : 1.1, y: rand(0.5, 0.8) };
            apex = { x: left ? rand(0.35, 0.75) : rand(0.25, 0.65), y: rand(0.1, 0.35) };
        }
        const golden = Math.random() < 0.1;
        // later pulls throw further out: the shotgun starts to struggle, the rifle starts to shine
        const far = Math.min(34, 20 + this.pull * 1.1);
        const depth = rand(14, far);
        const p0 = g.worldAt(start.x, start.y, depth), pa = g.worldAt(apex.x, apex.y, depth);
        const ta = rand(0.85, 1.25) * (golden ? 0.8 : 1);
        const grav = 2 * (pa.y - p0.y) / (ta * ta);
        const mesh = new THREE.Mesh(this.geo, golden ? this.goldMat : this.mat);
        mesh.position.copy(p0); mesh.rotation.x = 1.1;
        g.scene.add(mesh);
        this.clays.push({ mesh, pos: p0.clone(), vel: new THREE.Vector3((pa.x - p0.x) / ta, grav * ta, rand(-1, 1)), grav, t: 0, maxT: ta * 2.4, golden, spin: rand(8, 14) });
        this.launched++;
        g.sfx.launch();
    }

    remove(c) { this.g.scene.remove(c.mesh); this.clays.splice(this.clays.indexOf(c), 1); }

    update(dt) {
        const g = this.g;
        // pulls
        if (!this.clays.length && !this.queue.length) {
            if (this.pull >= PLAN.length) {
                if (!this.done) { this.done = true; this.endT = 1.4; }
            } else if ((this.nextPullT -= dt) <= 0) { this.startPull(); this.nextPullT = 1.1; }
        }
        for (let i = this.queue.length - 1; i >= 0; i--) if ((this.queue[i] -= dt) <= 0) { this.queue.splice(i, 1); this.launch(); }
        // clays
        for (const c of [...this.clays]) {
            c.t += dt;
            c.vel.y -= c.grav * dt;
            c.pos.addScaledVector(c.vel, dt);
            c.mesh.position.copy(c.pos);
            c.mesh.rotation.y += c.spin * dt;
            const s = g.toScreen(c.pos);
            if (c.t > c.maxT || (c.vel.y < 0 && s.y > innerHeight * 1.08)) {
                this.remove(c);
                this.streak = 0;
                g.hud.popup("MISS", Math.min(innerWidth - 60, Math.max(60, s.x)), Math.min(innerHeight - 80, s.y), { color: "#aaa", size: 3.5 });
                this.info();
            }
        }
        if (this.done && (this.endT -= dt) <= 0) this.finish();
    }

    // break chance at this distance (shotgun pattern thins out, AR rounds wander)
    breakChance(depth) {
        const r = this.weapon.range;
        if (depth <= r.full) return 1;
        return Math.max(r.minChance, 1 - (1 - r.minChance) * (depth - r.full) / (r.max - r.full));
    }

    onShot(nx, ny, x, y) {
        const g = this.g, w = this.weapon;
        const coverZone = g.cover.hit(nx, ny);
        // pattern radius in px: shotgun throws a cloud, rifles need the round on the clay itself
        const pattern = w.pellets ? Math.max(38, g.hud.unit * 4.5) : w.key === "rifle" ? 2 : 4;
        const hits = [];
        for (const c of this.clays) {
            const depth = -c.pos.z;
            if (coverZone >= 0 && depth > COVER_DEPTH) continue; // stopped by the couch
            const s = g.toScreen(c.pos);
            const d = Math.hypot(s.x - x, s.y - y);
            if (d < 0.55 * g.pxPerUnit(depth) + pattern) hits.push([c, s, d]);
        }
        if (!hits.length) {
            if (coverZone >= 0) g.cover.impact(nx, ny); else g.worldShot(nx, ny, x, y);
            return false;
        }
        if (!w.pellets) { hits.sort((a, b) => a[2] - b[2]); hits.length = 1; } // a bullet hits one clay
        let broke = 0;
        for (const [c, s] of hits) {
            if (Math.random() < this.breakChance(-c.pos.z)) { this.breakClay(c, s); broke++; }
            else this.chipClay(c, s);
        }
        if (broke >= 2) { g.addScore(300, x, y - 70, "DOUBLE! +300", "#ffcc22"); g.sfx.good(); }
        return broke > 0;
    }

    // clipped it but it held together: a few flakes come off and it wobbles off course
    chipClay(c, s) {
        const g = this.g;
        this.chips++;
        c.vel.x += rand(-2, 2); c.vel.y += rand(0.5, 2); c.spin *= -1.4;
        g.fx.burst(c.pos, { count: 6, color: c.golden ? 0xffd23a : 0xff6a1a, speed: 4, size: 0.1, life: 0.6, g: 12 });
        g.sfx.chip();
        g.hud.popup(this.weapon.pellets ? "CHIP! TOO FAR" : "CHIP!", s.x, s.y - 30, { color: "#ffaa66", size: 3 });
    }

    breakClay(c, s) {
        const g = this.g;
        this.remove(c);
        this.broken++; this.pullHits++;
        const prevMult = this.mult;
        this.streak++; this.bestStreak = Math.max(this.bestStreak, this.streak);
        const color = c.golden ? 0xffd23a : 0xff6a1a;
        g.fx.burst(c.pos, { count: 30, color, speed: 7, size: 0.16, life: 1.1, g: 14, flat: 0.35 });
        g.fx.burst(c.pos, { count: 14, kind: "spark", color: 0xffffaa, speed: 9, size: 0.07, life: 0.3, g: 0 });
        g.fx.flash(c.pos, { color: 0xffcc88, size: 2.2, dur: 0.15 });
        g.sfx.shatter();
        const speedBonus = Math.round(100 * Math.max(0, 1 - c.t / c.maxT));
        const depth = -c.pos.z;
        const longBonus = this.weapon.key === "rifle" && depth > 24 ? Math.round((depth - 24) * 30) : 0;
        const pts = ((c.golden ? 500 : 100) + speedBonus + longBonus) * this.mult;
        g.addScore(pts, s.x, s.y, `+${pts}`, c.golden ? "#ffd23a" : "#fff");
        if (longBonus) { this.longShots++; g.hud.popup(`LONG SHOT ${Math.round(depth * 2.5)}m`, s.x, s.y + 40, { color: "#44ddff", size: 3.2 }); }
        if (this.mult > prevMult) { g.hud.popup(`x${this.mult}!`, s.x, s.y - 50, { color: "#44ff88", size: 6 }); g.sfx.combo(this.mult); }
        if (c.golden) g.hud.popup("GOLDEN!", s.x, s.y + 40, { color: "#ffd23a", size: 4 });
        this.info();
    }

    // where the round will actually go: AR = bloom ring dragged by recoil, rifle = sway dot, shotgun = pattern ring
    drawOverlay(c) {
        const g = this.g, h = g.handling, w = this.weapon;
        if (!h || g.state !== "playing") return;
        const x = g.input.x, y = g.input.y, u = g.hud.unit;
        c.save();
        if (w.key === "rifleAR") {
            const cx = x + h.climb.x, cy = y + h.climb.y, r = Math.max(6, h.spreadNow);
            c.strokeStyle = h.bloom > 20 ? "rgba(255,80,60,.85)" : "rgba(120,255,160,.8)"; c.lineWidth = 2;
            c.beginPath(); c.arc(cx, cy, r, 0, 7); c.stroke();
            c.fillStyle = c.strokeStyle; c.fillRect(cx - 1.5, cy - 1.5, 3, 3);
        } else if (w.key === "rifle") {
            const sw = h.swayOffset(), cx = x + sw.x, cy = y + sw.y;
            c.strokeStyle = "rgba(255,60,40,.9)"; c.lineWidth = 2;
            c.beginPath(); c.moveTo(cx - 7, cy); c.lineTo(cx - 2, cy); c.moveTo(cx + 2, cy); c.lineTo(cx + 7, cy);
            c.moveTo(cx, cy - 7); c.lineTo(cx, cy - 2); c.moveTo(cx, cy + 2); c.lineTo(cx, cy + 7); c.stroke();
            // range tags on far clays: the money shots
            c.font = `${1.5 * u}px Impact, sans-serif`; c.textAlign = "left";
            for (const cl of this.clays) {
                const d = -cl.pos.z; if (d < 24) continue;
                const s = g.toScreen(cl.pos);
                c.fillStyle = "#44ddff"; c.fillText(`${Math.round(d * 2.5)}m`, s.x + 14, s.y - 8);
            }
        } else {
            const r = Math.max(38, u * 4.5);
            c.strokeStyle = "rgba(255,255,255,.22)"; c.lineWidth = 1.5; c.setLineDash([4, 6]);
            c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke();
        }
        c.restore();
    }

    finish() {
        const g = this.g, p = g.p;
        const ratio = this.broken / this.total;
        const rank = ratio >= 0.9 ? "DEAD EYE" : ratio >= 0.7 ? "SHARPSHOOTER" : ratio >= 0.5 ? "MARKSMAN" : "ROOKIE";
        g.endGame(rank, [
            ["Score", p.score.toLocaleString()],
            ["Clays broken", `${this.broken} / ${this.total}`],
            ["Accuracy", p.shots ? Math.round(p.hits / p.shots * 100) + "%" : "-"],
            ["Best streak", this.bestStreak],
            ["Gun", [...this.usedGuns].map(k => WEAPONS[k].name).join(" + ")],
            ...(this.longShots ? [["Long shots", this.longShots]] : []),
        ]);
    }

    dispose() {
        for (const c of this.clays) this.g.scene.remove(c.mesh);
        this.clays = [];
        this.geo.dispose(); this.mat.dispose(); this.goldMat.dispose();
    }
}
