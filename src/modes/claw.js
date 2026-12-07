import * as THREE from "three";
import { ShootoutMode, LANE_X, rand } from "./shootout.js";
import { buildPerson, setFlash } from "../people.js";
import { buildDino } from "../dino.js";

// CLAW ISLAND: a night hunt. Predators stalk out from behind your cover (rocks, ferns, your couch),
// size you up, then either LUNGE at the lane you're standing in (step aside!) or SPIT venom
// (duck!). Night falls a few seconds in: night-vision goggles on a battery, eyes glint in the dark.
// Stranded rangers pop up too. Don't shoot them. Pump shotgun, 5 shells.

const _v = new THREE.Vector3();

export class ClawMode extends ShootoutMode {
    constructor(game) {
        super(game);
        this.title = "CLAW ISLAND";
        this.mag = 5; this.gun = "shotgun"; this.shells = true; this.reloadTime = 0.5;
        this.spreadPx = 22;
        this.sideReveal = 0.35; this.topReveal = 0.3; // dinos are bulkier: show more of them
        this.labels = { enemy: "PREDATORS", hostage: "RANGER", stageSub: "THEY LUNGE: STEP ASIDE (A / D) · THEY SPIT: DUCK (SPACE)" };
        this.venom = 0;
    }

    get quota() { return 5 + this.stage * 3; }

    start() {
        super.start();
        this.g.hud.banner("CLAW ISLAND", { sub: this.labels.stageSub, dur: 3 });
        this.nightT = 3.2;
    }
    onKill() { }
    onStageStart() { }
    onStageClear() { }

    pickKind(n) {
        if (n === 1) return "spitter";
        if (n === 3) return "ranger";
        const r = Math.random();
        return r < 0.12 ? "ranger" : r < 0.42 ? "spitter" : "raptor";
    }
    buildActor(kind) { return kind === "ranger" ? buildPerson("ranger") : buildDino(kind); }
    unitHeight(kind) { return kind === "ranger" ? 2.25 : 2.1; }
    isFriendly(kind) { return kind === "ranger"; }
    cyclesFor(kind) { return kind === "ranger" ? 1 : 1 + ((Math.random() * 2) | 0); }

    threatOf(a) {
        if (a.person.isDino && a.state === "stalk") return Math.min(1, a.t / a.aimTime);
        return null;
    }
    lungeLanes() { return this.actors.filter(a => a.state === "lunge").map(a => a.lane); }

    update(dt) {
        if (this.nightT > 0 && (this.nightT -= dt) <= 0) this.g.setDark(true, "NIGHT FALLS");
        this.venom = Math.max(0, this.venom - dt);
        super.update(dt);
    }

    updateActor(a, dt) {
        const P = a.person;
        if (!P.isDino || a.state === "wait" || a.state === "lower") return super.updateActor(a, dt);
        const G = P.group, pk = a.peek, g = this.g;
        a.t += dt;
        const ease = k => 1 - Math.pow(1 - Math.min(1, k), 3);
        switch (a.state) {
            case "rise": {
                const e = ease(a.t / 0.3);
                G.position.lerpVectors(pk.hidden, pk.shown, e);
                G.rotation.y = a.yaw ??= rand(-0.5, 0.5);
                if (a.t >= 0.3) { this.go(a, "stalk"); if (Math.random() < 0.6) g.sfx.screech(); }
                break;
            }
            case "stalk": // head bob, jaw snapping, sizing you up
                P.head.rotation.x = Math.sin(a.t * 7) * 0.12;
                P.head.rotation.y = Math.sin(a.t * 2.3) * 0.3;
                P.jaw.rotation.x = Math.max(0, Math.sin(a.t * 9)) * 0.5;
                if (a.t >= a.aimTime) {
                    if (a.cycles > 1) { a.cycles--; this.go(a, "lower"); }
                    else if (a.kind === "spitter") this.go(a, "rear");
                    else this.startLunge(a);
                }
                break;
            case "rear": // spitter rears back, then spits
                G.rotation.x = -Math.min(1, a.t / 0.35) * 0.35;
                P.jaw.rotation.x = 0.7;
                if (a.t >= 0.35 && !a.spat) { a.spat = true; this.spit(a); }
                if (a.t >= 0.7) { G.rotation.x = 0; a.cycles = 0; a.spat = false; this.go(a, "lower"); }
                break;
            case "lunge": {
                const k = Math.min(1, a.t / a.lungeDur);
                G.position.lerpVectors(a.lungeFrom, a.lungeTo, k * k);
                G.position.y += Math.abs(Math.sin(a.t * 14)) * 0.25 * G.scale.x;
                G.rotation.y *= 0.85;
                P.legs.forEach((l, i) => l.rotation.x = Math.sin(a.t * 16 + i * Math.PI) * 0.7);
                P.jaw.rotation.x = 0.8;
                if (k >= 1) this.lungeArrive(a);
                break;
            }
            case "dead":
                G.rotation.z = Math.min(1.5, a.t * 4) * (a.yaw > 0 ? 1 : -1);
                G.position.y -= dt * 1.5 * G.scale.x;
                if (a.t > 0.9) this.removeActor(a);
                break;
        }
        if (a.flash > 0) { a.flash = Math.max(0, a.flash - dt * 5); setFlash(P, a.flash); }
    }

    startLunge(a) {
        const g = this.g;
        a.lane = g.p.lane;
        a.lungeFrom = a.person.group.position.clone();
        a.lungeTo = new THREE.Vector3(LANE_X[a.lane + 1], -2.2, -3.6);
        a.lungeDur = Math.max(0.8, 1.25 - this.stage * 0.06);
        this.go(a, "lunge");
        g.sfx.roar();
        g.hud.banner("INCOMING!", { color: "#ff3344", size: 6, dur: 0.8 });
    }

    lungeArrive(a) {
        const g = this.g;
        this.removeActor(a);
        if (g.p.lane === a.lane) {
            g.damage(true);
            this.slash = 0.6;
            g.sfx.screech();
        } else {
            this.stats.dodged++;
            g.addScore(100, innerWidth / 2, innerHeight * 0.6, "DODGED! +100", "#44ff88");
            g.sfx.good();
        }
    }

    onWound(a) { if (a.person.isDino && a.state === "stalk" && a.kind === "raptor") this.startLunge(a); } // angry now

    spit(a) {
        a.person.head.getWorldPosition(_v);
        const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.8, 3, 0.4), toneMapped: false }));
        this.launch("venom", _v, mesh, { dur: Math.max(1.0, 1.5 - this.stage * 0.06), arc: 2.2, rule: "duck" });
        this.g.sfx.whoosh();
    }

    resolveProjectile(pr, landed) {
        if (pr.kind !== "venom") return super.resolveProjectile(pr, landed);
        const g = this.g;
        this.removeProjectile(pr);
        pr.mesh.geometry.dispose(); pr.mesh.material.dispose();
        g.fx.burst(pr.mesh.position, { count: 26, kind: "spark", color: 0x7dff4a, speed: 5, size: 0.1, life: 0.6, g: 6 });
        g.sfx.noise({ dur: 0.25, freq: 700, type: "bandpass", q: 3, gain: 0.8 });
        g.flare(0.6);
        if (!landed) return;
        if (!g.p.ducking) this.venom = 2.2;
        this.landHit(pr);
    }

    hitEffects(a, pos) {
        const g = this.g;
        if (!a.person.isDino) return super.hitEffects(a, pos);
        g.fx.burst(pos, { count: 14, kind: "spark", color: 0xffcc66, speed: 6, size: 0.08, life: 0.3, g: 2 });
        g.fx.burst(pos, { count: 18, color: 0x7a1010, speed: 5, size: 0.12, life: 0.9, g: 10 });
        g.sfx.hit(); g.sfx.screech();
    }

    drawOverlay(c) {
        super.drawOverlay(c);
        const W = innerWidth, H = innerHeight, u = this.g.hud.unit;
        if (this.venom > 0) { // venom splattered on your "goggles"
            const a = Math.min(1, this.venom / 1.2);
            c.fillStyle = `rgba(80,200,40,${0.55 * a})`;
            for (let i = 0; i < 7; i++) {
                const x = W * (0.12 + ((i * 0.137) % 0.8)), y = H * (0.15 + ((i * 0.29) % 0.6)), r = (6 + (i % 3) * 4) * u;
                c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
                c.fillRect(x - r * 0.15, y, r * 0.3, r * 1.6 * (1 - this.venom / 2.2 + 0.4));
            }
        }
        if (this.slash > 0) { // claw marks across the screen
            this.slash -= 1 / 60;
            c.strokeStyle = `rgba(200,0,0,${this.slash})`; c.lineWidth = 2.2 * u; c.lineCap = "round";
            for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(W * (0.3 + i * 0.12), H * 0.15); c.lineTo(W * (0.45 + i * 0.12), H * 0.85); c.stroke(); }
        }
    }

    resultRows() {
        const rows = super.resultRows();
        rows[2][0] = "Predators down";
        rows[5][0] = "Lunges & spit dodged / shot";
        return rows;
    }
}
