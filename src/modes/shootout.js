import * as THREE from "three";
import { COVER_DEPTH, DEFAULT_ZONES, bbox, verticalSpan, horizontalSpan } from "../cover.js";
import { buildPerson, setFlash, disposePerson } from "../people.js";
import { psxTexture } from "../psx.js";

// Shootout: enemies peek out from your cover zones (= your real furniture), aim, and fire.
// Duck (SPACE, or physically crouch / hide with body tracking) to dodge bullets and reload.
// Grenades land in the lane you're standing in: move to another lane (A/D or step sideways).
// Don't shoot hostages. Red barrels explode and take out anyone near them.
// Power cuts plunge the street into darkness: night-vision goggles (N / middle-click) on a battery.

export const ENEMY_DEPTH = 14.5;
export const LANE_X = [-1.7, 0, 1.7];
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = arr => arr[(Math.random() * arr.length) | 0];
const _v = new THREE.Vector3();
const BARREL_DEPTH = 13.6;

function barrelTexture() {
    const c = document.createElement("canvas"); c.width = 32; c.height = 32;
    const g = c.getContext("2d");
    g.fillStyle = "#b8141a"; g.fillRect(0, 0, 32, 32);
    g.fillStyle = "#f0c020"; g.fillRect(0, 12, 32, 8);
    g.fillStyle = "#111"; for (let x = -8; x < 32; x += 8) { g.beginPath(); g.moveTo(x, 20); g.lineTo(x + 4, 12); g.lineTo(x + 8, 12); g.lineTo(x + 4, 20); g.fill(); }
    g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(0, 4, 32, 2); g.fillRect(0, 26, 32, 2);
    g.fillStyle = "rgba(255,255,255,.25)"; g.fillRect(4, 0, 3, 32);
    const t = psxTexture(new THREE.CanvasTexture(c), 32); t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

export class ShootoutMode {
    constructor(game) {
        this.g = game;
        this.title = "SHOOTOUT";
        this.mag = 6; this.lives = 5; this.gun = "pistol"; this.usesCover = true; this.usesNv = true; this.reloadTime = 0.35;
        this.actors = []; this.projectiles = []; this.barrels = [];
        this.stage = 1; this.kills = 0; this.spawnT = 2.2; this.spawnCount = 0;
        this.clearing = false; this.clearT = 0;
        this.combo = 0;
        this.stats = { kills: 0, heads: 0, saved: 0, hostagesHit: 0, dodged: 0, grenadesShot: 0, bestCombo: 0, barrels: 0 };
        this.grenadeGeo = new THREE.SphereGeometry(0.17, 6, 4);
        this.grenadeMat = new THREE.MeshStandardMaterial({ color: 0x3d4a22, roughness: 0.6, metalness: 0.3 });
        this.ledGeo = new THREE.SphereGeometry(0.06, 4, 3);
        this.ledMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.2, 0.2), toneMapped: false });
        this.barrelGeo = new THREE.CylinderGeometry(0.45, 0.45, 1.25, 8);
        this.barrelMat = new THREE.MeshStandardMaterial({ map: barrelTexture(), roughness: 0.5, metalness: 0.3 });
        this.sideReveal = -0.05; this.topReveal = 0.42; // how far past the cover edge a side-peek leans (in body widths)
        this.labels = { enemy: "TARGETS", hostage: "HOSTAGE", stageSub: "DUCK = SPACE (or crouch) · DODGE GRENADES = A / D (or step aside)" };
    }

    get quota() { return 6 + this.stage * 3; }
    get mult() { return Math.min(4, 1 + Math.floor(this.combo / 4)); }

    start() {
        const cover = this.g.cover;
        if (!cover.zones.some(z => z.length >= 3)) { cover.zones = structuredClone(DEFAULT_ZONES); cover.rebuild(); }
        this.g.hud.banner("STAGE 1", { sub: this.labels.stageSub });
        this.placeBarrels();
        this.info();
    }

    info() {
        this.g.hud.setInfo(`STAGE ${this.stage} · ${this.labels.enemy} ${Math.max(0, this.quota - this.kills)}`);
        this.g.hud.setScore(this.g.p.score, this.combo >= 4 ? `x${this.mult} COMBO ${this.combo}` : "");
    }

    // ---------- darkness schedule (override in subclasses) ----------
    onKill() { if (this.stage === 1 && this.kills === 4) this.g.setDark(true); }
    onStageStart() { if (this.stage >= 3 && this.stage % 2 === 1) this.g.setDark(true); }
    onStageClear() { this.g.setDark(false); }

    // ---------- explosive barrels ----------
    placeBarrels() {
        for (const b of this.barrels) this.g.scene.remove(b.mesh);
        this.barrels = [];
        const g = this.g, zones = g.cover.zones.filter(z => z.length >= 3);
        const want = Math.min(2, zones.length);
        for (let tries = 0; tries < 30 && this.barrels.length < want; tries++) {
            const z = pick(zones), b = bbox(z);
            const side = Math.random() < 0.5 ? -1 : 1;
            const x = side < 0 ? b.minX - 0.035 : b.maxX + 0.035, y = b.maxY;
            if (x < 0.05 || x > 0.95 || g.cover.hit(x, y - 0.04) >= 0) continue;
            if (this.barrels.some(o => Math.abs(o.nx - x) < 0.1)) continue;
            const h = (g.worldAt(0, 0, BARREL_DEPTH).y - g.worldAt(0, 0.11, BARREL_DEPTH).y);
            const mesh = new THREE.Mesh(this.barrelGeo, this.barrelMat);
            const p = g.worldAt(x, y, BARREL_DEPTH);
            mesh.scale.setScalar(h / 1.25); mesh.position.set(p.x, p.y + h / 2, p.z);
            g.scene.add(mesh);
            this.barrels.push({ mesh, nx: x, ny: y - 0.055, r: h * 0.5 });
        }
    }

    explodeBarrel(b) {
        const g = this.g;
        this.barrels.splice(this.barrels.indexOf(b), 1);
        g.scene.remove(b.mesh);
        const pos = b.mesh.position.clone();
        g.explosion(pos);
        this.blastAt(pos);
    }
    // anything peeking near an explosion goes down (barrels, cover drums)
    blastAt(pos) {
        const g = this.g;
        this.stats.barrels++;
        const s0 = g.toScreen(pos);
        const radius = innerWidth * 0.2;
        let n = 0;
        for (const a of [...this.actors]) {
            if (a.dead || a.state === "wait") continue;
            a.person.head.getWorldPosition(_v);
            const s = g.toScreen(_v);
            if (Math.hypot(s.x - s0.x, s.y - s0.y) < radius) { this.hitActor(a, "body", _v.clone(), s.x, s.y, true); n++; }
        }
        g.addScore(200 + n * 150, s0.x, s0.y - 60, n > 1 ? `MULTI KILL x${n}!` : "KABOOM! +200", "#ff8a20");
    }

    // ---------- spawning ----------
    peekWorld(type, hidden, shown, sh, unitHeight = 2.25) {
        const g = this.g;
        const worldH = g.worldAt(0, 0, ENEMY_DEPTH).y - g.worldAt(0, sh, ENEMY_DEPTH).y;
        return {
            type, scale: worldH / unitHeight,
            hidden: g.worldAt(hidden.x, hidden.y, ENEMY_DEPTH), shown: g.worldAt(shown.x, shown.y, ENEMY_DEPTH),
            lean: type === "left" ? 0.28 : type === "right" ? -0.28 : 0,
        };
    }

    makePeek(z, unitHeight) {
        const b = bbox(z), bw = b.maxX - b.minX, bh = b.maxY - b.minY;
        const types = ["top", "top"];
        if (b.minX > 0.13) types.push("left");
        if (b.maxX < 0.87) types.push("right");
        const type = pick(types);
        if (type === "top") {
            for (let i = 0; i < 6; i++) {
                const x = b.minX + bw * rand(0.2, 0.8);
                const span = verticalSpan(z, x); if (!span) continue;
                const [top, bottom] = span;
                const sh = Math.min(0.34, (bottom - top) * 0.92);
                if (sh < 0.07) continue;
                return this.peekWorld(type, { x, y: top + sh + 0.005 }, { x, y: top + sh * this.topReveal }, sh, unitHeight);
            }
            return null;
        }
        const sh = Math.min(0.34, bh * 0.85);
        if (sh < 0.07) return null;
        const sw = sh * 0.45;
        const feetY = b.minY + sh + (bh - sh) * 0.5;
        const span = horizontalSpan(z, feetY - sh * 0.6); if (!span) return null;
        const [l, r] = span;
        if (r - l < sw * 1.1) return null;
        return type === "left"
            ? this.peekWorld(type, { x: l + sw * 0.6, y: feetY }, { x: l - sw * this.sideReveal, y: feetY }, sh, unitHeight)
            : this.peekWorld(type, { x: r - sw * 0.6, y: feetY }, { x: r + sw * this.sideReveal, y: feetY }, sh, unitHeight);
    }

    pickKind(n) {
        if (n === 2) return "grenadier";
        if (n === 4) return "hostage";
        if (n > 5) { const r = Math.random(); return r < 0.15 ? "hostage" : r < 0.27 + this.stage * 0.03 ? "grenadier" : "gunner"; }
        return "gunner";
    }
    buildActor(kind) { return buildPerson(kind); }
    unitHeight() { return 2.25; }
    isFriendly(kind) { return kind === "hostage"; }
    cyclesFor(kind) { return kind === "gunner" ? 2 + ((Math.random() * 2) | 0) : 1; }

    spawn() {
        const g = this.g;
        const free = g.cover.zones.map((z, i) => ({ z, i })).filter(o => o.z.length >= 3 && !this.actors.some(a => a.zone === o.i));
        if (!free.length) return false;
        const kind = this.pickKind(this.spawnCount);
        const { z, i } = pick(free);
        const peek = this.makePeek(z, this.unitHeight(kind));
        if (!peek) return false;
        this.spawnCount++;
        const person = this.buildActor(kind);
        person.group.scale.setScalar(peek.scale);
        person.group.position.copy(peek.hidden);
        g.scene.add(person.group);
        this.actors.push({
            kind, person, zone: i, peek, state: "wait", t: 0, wait: rand(0.1, 0.4),
            cycles: this.cyclesFor(kind), hp: person.hp ?? 1,
            aimTime: Math.max(0.6, 1.5 - (this.stage - 1) * 0.16) * rand(0.85, 1.15),
            flash: 0, dead: false,
        });
        return true;
    }

    setPeek(a, peek) {
        a.peek = peek;
        a.person.group.scale.setScalar(peek.scale);
        a.person.group.position.copy(peek.hidden);
        a.person.group.rotation.set(0, 0, 0);
    }

    go(a, state) { a.state = state; a.t = 0; }

    removeActor(a) {
        this.g.scene.remove(a.person.group);
        disposePerson(a.person);
        const i = this.actors.indexOf(a);
        if (i >= 0) this.actors.splice(i, 1);
    }

    // ---------- update ----------
    update(dt) {
        const g = this.g;
        if (this.clearing) {
            if ((this.clearT -= dt) <= 0) {
                this.clearing = false; this.stage++; this.kills = 0; this.spawnT = 1.6;
                g.hud.banner(`STAGE ${this.stage}`, { sub: "THEY'RE FASTER NOW" }); g.sfx.alarm();
                this.placeBarrels();
                this.onStageStart();
                this.info();
            }
        } else {
            const active = this.actors.filter(a => !a.dead).length;
            const enemiesOut = this.actors.filter(a => !a.dead && !this.isFriendly(a.kind)).length;
            const maxActive = Math.min(2 + this.stage, 5);
            if ((this.spawnT -= dt) <= 0 && active < maxActive && this.kills + enemiesOut < this.quota + 2) {
                this.spawn();
                this.spawnT = Math.max(0.45, 1.6 - this.stage * 0.22) * rand(0.6, 1.2);
            }
        }
        for (const a of [...this.actors]) this.updateActor(a, dt);
        for (const pr of [...this.projectiles]) this.updateProjectile(pr, dt);
    }

    updateActor(a, dt) {
        const g = this.g, P = a.person, G = P.group, pk = a.peek;
        a.t += dt;
        const ease = k => 1 - Math.pow(1 - Math.min(1, k), 3);
        switch (a.state) {
            case "wait":
                if (a.t >= a.wait) this.go(a, "rise");
                break;
            case "rise": {
                const e = ease(a.t / 0.22);
                G.position.lerpVectors(pk.hidden, pk.shown, e); G.rotation.z = pk.lean * e;
                if (a.t >= 0.22) this.go(a, a.kind === "gunner" ? "aim" : a.kind === "grenadier" ? "windup" : "show");
                break;
            }
            case "aim":
                if (a.t >= a.aimTime) { this.enemyShoot(a); this.go(a, "recoil"); }
                break;
            case "recoil":
                P.armR.rotation.x = -Math.PI / 2 + 0.1 - Math.max(0, 0.5 - a.t * 3);
                if (a.t > 0.3) {
                    a.cycles--;
                    if (a.cycles > 0 && Math.random() < 0.65) { a.aimTime = Math.max(0.45, a.aimTime * 0.7); this.go(a, "aim"); } // quick follow-up shot
                    else this.go(a, "lower");
                }
                break;
            case "windup":
                P.armR.rotation.x = 0.3 + Math.min(1, a.t / 0.55) * 2.5;
                if (a.t >= 0.55) this.go(a, "throw");
                break;
            case "throw":
                P.armR.rotation.x = 2.8 - Math.min(1, a.t / 0.15) * 3.8;
                if (a.t >= 0.12 && !a.thrown) { a.thrown = true; this.throwGrenade(a); }
                if (a.t >= 0.5) this.go(a, "lower");
                break;
            case "show":
                if (a.t >= 2.4) this.go(a, "lower");
                break;
            case "lower": this.updateLower(a, ease); break;
            case "dead":
                G.rotation.x = -Math.min(1.5, a.t * 5);
                G.position.y -= dt * 2 * pk.scale;
                if (a.t > 0.8) this.removeActor(a);
                break;
        }
        if (a.flash > 0) { a.flash = Math.max(0, a.flash - dt * 5); setFlash(P, a.flash); }
    }

    updateLower(a, ease) {
        const G = a.person.group, pk = a.peek;
        const e = ease(a.t / 0.22);
        G.position.lerpVectors(pk.shown, pk.hidden, e); G.rotation.z = pk.lean * (1 - e);
        if (a.t >= 0.22) {
            if (a.cycles > 0 && !this.clearing && !this.isFriendly(a.kind)) {
                const np = this.makePeek(this.g.cover.zones[a.zone], this.unitHeight(a.kind));
                if (np) this.setPeek(a, np);
                a.wait = rand(0.5, 1.6); this.go(a, "wait");
            } else {
                if (this.isFriendly(a.kind)) this.stats.saved++;
                this.removeActor(a);
            }
        }
    }

    enemyShoot(a) {
        const g = this.g;
        a.person.gunTip.getWorldPosition(_v);
        g.fx.flash(_v, { color: 0xffaa33, size: 1.6 * a.peek.scale, dur: 0.1 });
        g.sfx.enemyFire(); g.flare(0.7);
        const s = g.toScreen(_v);
        if (g.p.ducking) {
            g.hud.popup("DUCKED!", s.x, s.y - 40, { color: "#44ff88", size: 3.5 });
            g.sfx.ricochet();
        } else {
            g.damage();
        }
    }

    // ---------- projectiles (grenades; subclasses add more kinds) ----------
    launch(kind, from, mesh, { dur, arc = 4.5, lane = this.g.p.lane, rule = "dodge" }) {
        mesh.position.copy(from);
        this.g.scene.add(mesh);
        const pr = { kind, mesh, from: from.clone(), to: new THREE.Vector3(LANE_X[lane + 1], 0.3, -2.6), t: 0, dur, arc, lane, rule, beep: 0 };
        this.projectiles.push(pr);
        return pr;
    }

    throwGrenade(a) {
        const from = new THREE.Vector3(); a.person.grenadeHand.getWorldPosition(from);
        const mesh = new THREE.Mesh(this.grenadeGeo, this.grenadeMat);
        const led = new THREE.Mesh(this.ledGeo, this.ledMat); led.position.set(0, 0.14, 0.06); mesh.add(led);
        const pr = this.launch("grenade", from, mesh, { dur: Math.max(1.2, 1.8 - this.stage * 0.1) });
        pr.led = led;
        this.g.sfx.whoosh();
    }

    updateProjectile(pr, dt) {
        const g = this.g;
        pr.t += dt;
        const k = Math.min(1, pr.t / pr.dur);
        pr.mesh.position.lerpVectors(pr.from, pr.to, k);
        pr.mesh.position.y += Math.sin(Math.PI * k) * pr.arc;
        pr.mesh.rotation.x += dt * 9; pr.mesh.rotation.z += dt * 5;
        if (pr.led) pr.led.visible = Math.sin(pr.t * (12 + k * 40)) > 0;
        if ((pr.beep -= dt) <= 0) { g.sfx.beep(pr.kind === "grenade" ? 1400 + k * 800 : 500 + k * 300, 0.05, 0.12); pr.beep = 0.32 - k * 0.22; }
        if (k >= 1) this.resolveProjectile(pr, true);
    }

    removeProjectile(pr) {
        this.projectiles.splice(this.projectiles.indexOf(pr), 1);
        this.g.scene.remove(pr.mesh);
    }

    // landed=true: reached the player. false: shot out of the air.
    resolveProjectile(pr, landed) {
        const g = this.g;
        this.removeProjectile(pr);
        const pos = pr.mesh.position.clone();
        g.fx.flash(pos, { color: 0xffaa44, size: landed ? 6 : 4, dur: 0.35, grow: 2 });
        g.fx.burst(pos, { count: 40, kind: "spark", color: 0xff9a30, speed: landed ? 6 : 8, size: landed ? 0.12 : 0.18, life: 0.6, g: 2 });
        g.fx.burst(pos, { count: 18, color: 0x333333, speed: 6, size: 0.15, life: 0.9, g: 8 });
        g.sfx.explosion(landed ? 1.8 : 1.2); g.flare(landed ? 2.2 : 1.2);
        g.shake = Math.min(1, g.shake + (landed ? 0.8 : 0.35));
        if (!landed) return;
        g.hud.flash("#ff8a20", 0.45, 0.35);
        this.landHit(pr);
    }

    landHit(pr) {
        const g = this.g;
        const safe = pr.rule === "duck" ? g.p.ducking : g.p.lane !== pr.lane;
        if (!safe) g.damage(true);
        else {
            this.stats.dodged++;
            g.addScore(100, innerWidth / 2, innerHeight * 0.62, (pr.rule === "duck" ? "DUCKED! " : "DODGED! ") + "+100", "#44ff88");
            g.sfx.good();
        }
    }

    // ---------- shooting ----------
    onShot(nx, ny, x, y) {
        const g = this.g;
        const coverZone = g.cover.hit(nx, ny);
        let best = null;
        for (const pr of this.projectiles) {
            const depth = -pr.mesh.position.z;
            if (coverZone >= 0 && depth > COVER_DEPTH) continue;
            const s = g.toScreen(pr.mesh.position);
            const r = Math.max(34, 0.4 * g.pxPerUnit(depth));
            if (Math.hypot(s.x - x, s.y - y) < r && (!best || depth < best.depth)) best = { pr, depth };
        }
        if (!best) {
            const order = [...this.actors].sort((a, b) => b.person.group.position.z - a.person.group.position.z); // nearest first
            for (const a of order) {
                if (a.dead || a.state === "wait") continue;
                const depth = -a.person.group.position.z;
                if (coverZone >= 0 && depth > COVER_DEPTH) continue;
                for (const hs of a.person.hitSpheres) {
                    _v.copy(hs.p); a.person.group.localToWorld(_v);
                    const s = g.toScreen(_v);
                    if (Math.hypot(s.x - x, s.y - y) < hs.r * a.person.group.scale.x * g.pxPerUnit(depth) * 1.15 + (this.spreadPx || 0)) { best = { a, tag: hs.tag, pos: _v.clone() }; break; }
                }
                if (best) break;
            }
        }
        if (!best && coverZone < 0) {
            for (const b of this.barrels) {
                const s = g.toScreen(b.mesh.position);
                if (Math.hypot(s.x - x, s.y - y) < b.r * g.pxPerUnit(BARREL_DEPTH) * 1.2) { this.explodeBarrel(b); this.combo++; this.info(); return true; }
            }
        }
        if (best?.pr) {
            this.resolveProjectile(best.pr, false);
            this.stats.grenadesShot++;
            this.combo++;
            const label = best.pr.kind === "grenade" ? "GRENADE!" : "SPLAT!";
            g.addScore(150 * this.mult, x, y - 30, `${label} +${150 * this.mult}`, "#ffcc22");
            this.info();
            return true;
        }
        if (best?.a) return this.hitActor(best.a, best.tag, best.pos, x, y);
        if (coverZone >= 0) g.cover.impact(nx, ny);
        else if (g.worldShot(nx, ny, x, y) === "break") { this.info(); return false; } // blew something up: keep the combo
        this.combo = 0; this.info();
        return false;
    }

    hitEffects(a, pos, head) {
        const g = this.g;
        g.fx.burst(pos, { count: 16, kind: "spark", color: 0xffcc66, speed: 6, size: 0.08, life: 0.35, g: 2 });
        g.fx.burst(pos, { count: 14, color: a.kind === "grenadier" ? 0x4a2a78 : 0x8a1f1f, speed: 4, size: 0.1, life: 0.8, g: 10 });
        g.sfx.hit();
    }

    hitActor(a, tag, pos, x, y, explosion = false) {
        const g = this.g;
        const head = tag === "head" && !explosion;
        a.flash = 1;
        if (!this.isFriendly(a.kind) && !explosion) {
            a.hp -= head ? 2 : 1;
            if (a.hp > 0) { // wounded, keeps coming
                this.hitEffects(a, pos, head); g.hud.mark(x, y, "hit");
                g.hud.popup("HIT", x, y - 30, { color: "#ffcc22", size: 3 });
                this.onWound?.(a);
                return true;
            }
        }
        a.dead = true; this.go(a, "dead");
        if (this.isFriendly(a.kind)) {
            this.stats.hostagesHit++;
            this.combo = 0;
            g.hud.banner(`DON'T SHOOT THE ${this.labels.hostage}!`, { color: "#ff3344", size: 6.5, dur: 1.5 });
            g.sfx.bad();
            g.damage(true);
            this.info();
            return false;
        }
        this.hitEffects(a, pos, head);
        if (!explosion) g.hud.mark(x, y, head ? "head" : "hit");
        this.combo++;
        this.stats.bestCombo = Math.max(this.stats.bestCombo, this.combo);
        const quick = (a.state === "aim" && a.t < a.aimTime * 0.35) || a.state === "rise" || a.state === "windup";
        const pts = (100 + (head ? 100 : 0) + (quick ? 50 : 0)) * this.mult;
        if (!explosion) g.addScore(pts, x, y - 30, (head ? "HEADSHOT " : quick ? "QUICK " : "") + `+${pts}`, head ? "#ff5566" : "#fff");
        else g.p.score += pts;
        if (this.combo > 0 && this.combo % 4 === 0) { g.hud.popup(`x${this.mult} COMBO!`, x, y - 80, { color: "#44ff88", size: 5 }); g.sfx.combo(this.mult); }
        this.kills++; this.stats.kills++; if (head) this.stats.heads++;
        this.onKill();
        if (this.kills >= this.quota && !this.clearing) this.stageClear();
        this.info();
        return true;
    }

    stageClear() {
        const g = this.g;
        this.clearing = true; this.clearT = 3.5;
        for (const a of [...this.actors]) {
            if (a.dead) continue;
            a.cycles = 0;
            if (a.state === "wait") this.removeActor(a);
            else if (a.state !== "lower") this.go(a, "lower");
        }
        const bonus = 1000 * this.stage;
        g.p.score += bonus;
        g.hud.banner("STAGE CLEAR", { sub: `BONUS +${bonus.toLocaleString()}` });
        g.sfx.fanfare();
        this.onStageClear();
        g.refreshHud();
    }

    // ---------- overlay ----------
    drawSight(c, s, k, u, t) {
        const r = (9 - 6 * k) * u;
        const blink = k > 0.78 && Math.sin(t * 40) > 0;
        const col = blink ? "#fff" : `hsl(${120 - 120 * k},100%,55%)`;
        c.save(); c.translate(s.x, s.y); c.rotate(k * Math.PI * 1.5);
        for (let i = 0; i < 4; i++) {
            c.rotate(Math.PI / 2);
            for (const [st, lw] of [["#000", 0.9], [col, 0.5]]) {
                c.strokeStyle = st; c.lineWidth = lw * u;
                c.beginPath(); c.moveTo(r - 1.4 * u, -r); c.lineTo(r, -r); c.lineTo(r, -r + 1.4 * u); c.stroke();
            }
        }
        c.restore();
        c.fillStyle = col; c.beginPath(); c.arc(s.x, s.y, 0.45 * u, 0, 7); c.fill();
    }

    // which actors show a threat sight, and how far along (0..1); null = none
    threatOf(a) {
        if (a.kind === "gunner" && a.state === "aim") return Math.min(1, a.t / a.aimTime);
        return null;
    }

    drawOverlay(c) {
        const g = this.g, u = g.hud.unit, W = innerWidth, H = innerHeight, t = g.time;
        const dark = g.inDark, nvOn = g.nv.on;
        for (const a of this.actors) {
            if (a.dead) continue;
            a.person.head.getWorldPosition(_v);
            const s = g.toScreen(_v);
            const k = this.threatOf(a);
            if (k !== null) {
                // in the dark you only catch the last moment (the glint before the shot)
                if (!dark || k > 0.65) this.drawSight(c, s, k, u, t);
            } else if (this.isFriendly(a.kind) && (a.state === "show" || a.state === "rise") && !dark && !nvOn) {
                c.fillStyle = "#4cf"; c.font = `${2.2 * u}px Impact, sans-serif`; c.textAlign = "center";
                c.fillText(this.labels.hostage, s.x, s.y - 4 * u);
            } else if (a.kind === "grenadier" && a.state === "windup") {
                c.fillStyle = Math.sin(t * 30) > 0 ? "#ff8a20" : "#fff"; c.font = `${3 * u}px Impact, sans-serif`; c.textAlign = "center";
                c.fillText("GRENADE!", s.x, s.y - 4.5 * u);
            }
            this.drawActorExtra?.(c, a, s, u, t);
        }
        for (const pr of this.projectiles) {
            const s = g.toScreen(pr.mesh.position);
            const r = Math.max(34, 0.4 * g.pxPerUnit(-pr.mesh.position.z));
            c.strokeStyle = pr.rule === "duck" ? "#7dff4a" : "#ff8a20"; c.lineWidth = 3; c.setLineDash([8, 6]);
            c.beginPath(); c.arc(s.x, s.y, r, t * 4, t * 4 + Math.PI * 2); c.stroke(); c.setLineDash([]);
        }
        // barrels: subtle hint ring
        if (!dark) for (const b of this.barrels) {
            const s = g.toScreen(b.mesh.position);
            c.strokeStyle = `rgba(255,140,30,${0.35 + 0.25 * Math.sin(t * 4)})`; c.lineWidth = 2;
            c.beginPath(); c.arc(s.x, s.y, b.r * g.pxPerUnit(BARREL_DEPTH) * 1.4, 0, 7); c.stroke();
        }
        if (g.p.ducking) {
            c.fillStyle = "rgba(0,0,0,.35)"; c.fillRect(0, 0, W, H);
            c.strokeStyle = "rgba(68,255,136,.7)"; c.lineWidth = 2 * u; c.strokeRect(u, u, W - 2 * u, H - 2 * u);
        }
        this.drawStance(c, u, W, H, t);
    }

    // bottom-center: which lane you're in, ducking, incoming threats
    drawStance(c, u, W, H, t) {
        const g = this.g;
        const bw = 9 * u, bh = 6 * u, gap = 1.2 * u;
        const x0 = W / 2 - (bw * 3 + gap * 2) / 2, y0 = H - bh - 3 * u;
        const danger = new Set(this.projectiles.filter(p => p.rule === "dodge").map(p => p.lane));
        this.lungeLanes?.().forEach(l => danger.add(l));
        const duckThreat = this.projectiles.some(p => p.rule === "duck");
        for (let i = 0; i < 3; i++) {
            const lane = i - 1, x = x0 + i * (bw + gap);
            const here = g.p.lane === lane;
            const hot = danger.has(lane);
            c.fillStyle = hot ? (Math.sin(t * 25) > 0 ? "rgba(255,60,30,.75)" : "rgba(120,20,10,.6)") : "rgba(0,0,0,.5)";
            c.fillRect(x, y0, bw, bh);
            c.lineWidth = here ? 0.5 * u : 0.15 * u;
            c.strokeStyle = here ? (g.p.ducking ? "#44ff88" : "#fff") : "rgba(255,255,255,.35)";
            c.strokeRect(x, y0, bw, bh);
            if (here) {
                const cx = x + bw / 2, fy = y0 + bh - 0.6 * u;
                const hgt = g.p.ducking ? 2.4 * u : 4.4 * u;
                c.strokeStyle = c.fillStyle = g.p.ducking ? "#44ff88" : "#fff";
                c.lineWidth = 0.5 * u;
                c.beginPath(); c.moveTo(cx, fy); c.lineTo(cx, fy - hgt + 1.2 * u); c.stroke();
                c.beginPath(); c.arc(cx, fy - hgt + 0.6 * u, 0.7 * u, 0, 7); c.fill();
            }
            if (hot) {
                c.fillStyle = "#fff"; c.font = `${1.8 * u}px Impact, sans-serif`; c.textAlign = "center";
                c.fillText(here ? "MOVE!" : "DANGER", x + bw / 2, y0 - 0.8 * u);
            }
        }
        if (duckThreat && !g.p.ducking && Math.sin(t * 20) > 0) {
            c.fillStyle = "#7dff4a"; c.font = `${2.6 * u}px Impact, sans-serif`; c.textAlign = "center";
            c.fillText("▼ DUCK! ▼", W / 2, y0 - 3 * u);
        }
        c.fillStyle = "rgba(255,255,255,.55)"; c.font = `${1.4 * u}px system-ui, sans-serif`; c.textAlign = "center";
        const tr = g.tracker.enabled && g.tracker.calibrated;
        c.fillText(tr ? "BODY TRACKING" : "SPACE = DUCK · A / D = DODGE · N = NIGHT VISION", W / 2, H - 1.2 * u);
    }

    resultRows() {
        const p = this.g.p, s = this.stats;
        return [
            ["Score", p.score.toLocaleString()],
            ["Stage reached", this.stage],
            ["Enemies down", s.kills],
            ["Headshots", s.heads],
            ["Accuracy", p.shots ? Math.round(p.hits / p.shots * 100) + "%" : "-"],
            ["Grenades dodged / shot", `${s.dodged} / ${s.grenadesShot}`],
            ["Barrels blown", s.barrels],
            [`${this.labels.hostage[0] + this.labels.hostage.slice(1).toLowerCase()}s saved / hit`, `${s.saved} / ${s.hostagesHit}`],
            ["Best combo", s.bestCombo],
        ];
    }

    finish() { this.g.endGame("GAME OVER", this.resultRows()); }

    dispose() {
        for (const a of [...this.actors]) this.removeActor(a);
        for (const pr of [...this.projectiles]) this.removeProjectile(pr);
        for (const b of this.barrels) this.g.scene.remove(b.mesh);
        this.barrels = [];
        this.grenadeGeo.dispose(); this.grenadeMat.dispose(); this.ledGeo.dispose(); this.ledMat.dispose();
        this.barrelGeo.dispose(); this.barrelMat.dispose();
    }
}
