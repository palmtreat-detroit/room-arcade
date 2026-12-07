import * as THREE from "three";
import { psxTexture } from "./psx.js";
import { buildRange } from "./range.js";
import { makeBuilding, makeTower } from "./city.js";
import { breakable, noHit } from "./damage.js";

// Backdrops. Rendered in their own pass (bgScene) so gameplay objects are never hidden by them.

function skyDome(top, horizon, bottom) {
    const mat = new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: { top: { value: new THREE.Color(top) }, horizon: { value: new THREE.Color(horizon) }, bottom: { value: new THREE.Color(bottom) } },
        vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `uniform vec3 top, horizon, bottom; varying vec3 vP;
            void main(){ float h = vP.y; vec3 c = h > 0.0 ? mix(horizon, top, pow(h, 0.6)) : mix(horizon, bottom, pow(-h, 0.4));
            gl_FragColor = vec4(c, 1.0); }`,
    });
    const m = new THREE.Mesh(new THREE.SphereGeometry(400, 16, 8), mat);
    m.renderOrder = -10;
    return noHit(m);
}

function glowSprite(color, size) {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, "rgba(255,255,255,1)"); grd.addColorStop(0.2, "rgba(255,255,255,.9)");
    grd.addColorStop(0.45, "rgba(255,255,255,.25)"); grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, color, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
    s.scale.setScalar(size);
    return s;
}

function bumpyGround(size, color, amp, seg = 80) {
    const geo = new THREE.PlaneGeometry(size, size, seg / 2, seg / 2);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i);
        const d = Math.hypot(x, z);
        const h = (Math.sin(x * 0.05) * Math.cos(z * 0.04) + Math.sin(x * 0.013 + z * 0.02) * 2) * amp * Math.min(1, d / 60);
        p.setY(i, h);
    }
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true }));
}

function windowTexture() {
    const c = document.createElement("canvas"); c.width = 256; c.height = 512;
    const g = c.getContext("2d");
    g.fillStyle = "#1a1c24"; g.fillRect(0, 0, 256, 512);
    for (let y = 16; y < 500; y += 40) for (let x = 14; x < 240; x += 36) {
        const r = Math.random();
        g.fillStyle = r < 0.3 ? `hsl(${40 + Math.random() * 15},90%,${55 + Math.random() * 20}%)` : r < 0.38 ? "#7fb0d8" : "#0c0d12";
        g.fillRect(x, y, 22, 26);
    }
    const t = psxTexture(new THREE.CanvasTexture(c), 64); t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

function brickTexture() {
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const g = c.getContext("2d");
    g.fillStyle = "#3a2622"; g.fillRect(0, 0, 256, 256);
    for (let row = 0; row < 16; row++) for (let col = -1; col < 9; col++) {
        const x = col * 32 + (row % 2) * 16, y = row * 16;
        const l = 22 + Math.random() * 12;
        g.fillStyle = `hsl(${8 + Math.random() * 10},40%,${l}%)`;
        g.fillRect(x + 1, y + 1, 30, 14);
    }
    const t = psxTexture(new THREE.CanvasTexture(c), 64); t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
}

function walkMatBase() { return new THREE.MeshStandardMaterial({ map: tiledTex(sidewalkTex(), 40, 120), roughness: 1 }); }

function pickColor(arr) { return arr[(Math.random() * arr.length) | 0]; }

function tiledTex(t, rx, ry) { t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); return t; }

function canvasTex(w, h, draw) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = psxTexture(new THREE.CanvasTexture(c), w); t.colorSpace = THREE.SRGBColorSpace;
    return t;
}
function speckle(g, w, h, n, alpha) {
    for (let i = 0; i < n; i++) {
        const v = Math.random() < 0.5 ? 0 : 255;
        g.fillStyle = `rgba(${v},${v},${v},${Math.random() * alpha})`;
        g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
}
function asphaltTex() { return canvasTex(64, 64, (g, w, h) => { g.fillStyle = "#5c5f63"; g.fillRect(0, 0, w, h); speckle(g, w, h, 500, 0.25); }); }
function sidewalkTex() {
    return canvasTex(64, 64, (g, w, h) => {
        g.fillStyle = "#a9a59c"; g.fillRect(0, 0, w, h); speckle(g, w, h, 200, 0.15);
        g.fillStyle = "#7d7a72"; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h);
    });
}
// one window bay (one floor x one bay) per tile
function facadeTex(kind) {
    const P = {
        concrete: { wall: "#b9b8b2", win: "#2c3f5a", frame: "#8e8d88" },
        brick: { wall: "#8a4a32", win: "#1f2a38", frame: "#d8cdb8" },
        sand: { wall: "#c9a874", win: "#3a3020", frame: "#a88a5a" },
        glass: { wall: "#3a6a8a", win: "#8ec0e0", frame: "#2a4a60" },
    }[kind];
    return canvasTex(64, 64, (g, w, h) => {
        g.fillStyle = P.wall; g.fillRect(0, 0, w, h);
        if (kind === "brick") {
            for (let y = 0; y < h; y += 4) for (let x = (y / 4 % 2) * 4; x < w; x += 8) {
                g.fillStyle = `hsl(${12 + Math.random() * 8},45%,${28 + Math.random() * 10}%)`; g.fillRect(x, y, 7, 3);
            }
        }
        speckle(g, w, h, 120, 0.15);
        g.fillStyle = P.frame; g.fillRect(12, 10, 40, 38);
        g.fillStyle = P.win; g.fillRect(15, 13, 34, 32);
        g.fillStyle = "rgba(255,255,255,.25)"; g.fillRect(17, 15, 10, 28);
        g.fillStyle = P.frame; g.fillRect(31, 13, 2, 32);
        g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(0, 58, w, 6);
    });
}

function makeCar(color) {
    const g = new THREE.Group();
    const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.4 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x1a2430, roughness: 0.1, metalness: 0.6 });
    const tire = new THREE.MeshStandardMaterial({ color: 0x111111 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.7, 4.4), paint); body.position.y = 0.65; g.add(body);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.6, 2.2), glass); cab.position.set(0, 1.3, -0.2); g.add(cab);
    g.userData.paint = paint; g.userData.glass = glass;
    for (const [x, z] of [[-0.95, 1.4], [0.95, 1.4], [-0.95, -1.4], [0.95, -1.4]]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.3, 8), tire); w.rotation.z = Math.PI / 2; w.position.set(x, 0.36, z); g.add(w);
    }
    return g;
}

// parked cars: first hit cracks the windows, more hits dent and scorch, then it blows up and burns
function carBreakable(car, updaters) {
    const paint = car.userData.paint, glass = car.userData.glass;
    breakable(car, {
        hp: 5, points: 400, label: "CAR BOOM!",
        onHit(g) {
            if (!glass.userData.cracked) { glass.userData.cracked = true; glass.color.set(0x8a9aa8); glass.roughness = 0.9; g.sfx.shatter(); }
            paint.color.multiplyScalar(0.88);
            car.rotation.z += (Math.random() - 0.5) * 0.02;
        },
        onBreak(g) {
            const c = car.position.clone(); c.y += 1;
            g.fx.flash(c, { color: 0xffaa44, size: 16, dur: 0.6, grow: 2 });
            g.fx.burst(c, { count: 70, kind: "spark", color: 0xff8a20, speed: 16, size: 0.45, life: 1.1, g: 6 });
            g.fx.burst(c, { count: 30, color: 0x2a2620, speed: 12, size: 0.5, life: 1.6, g: 14 });
            g.sfx.barrel(); g.flare(2);
            g.shake = Math.min(1, g.shake + 0.5); g.hud.flash("#ffaa44", 0.2, 0.25);
            paint.color.set(0x1c1814); paint.metalness = 0; paint.roughness = 1; glass.color.set(0x050505);
            const fire = glowSprite(0xff7a20, 5); fire.material.color.setRGB(3, 1.4, 0.4); fire.position.set(car.position.x, 2, car.position.z); car.parent.add(fire);
            let vy = 6, t = 0;
            updaters.push((dt, time) => {
                t += dt;
                if (vy > -99) { vy -= 20 * dt; car.position.y = Math.max(0, car.position.y + vy * dt); car.rotation.x += dt * (car.position.y > 0 ? 1.5 : 0); if (car.position.y === 0 && t > 0.2) vy = -100; }
                fire.scale.setScalar(4 + Math.sin(time * 17) * 0.8 + Math.sin(time * 7.3) * 0.6);
                if (Math.random() < dt * 8) g.fx.burst(fire.position, { count: 1, color: 0x2a2826, speed: 1.5, size: 0.6, life: 1.6, g: -2 }); // smoke
            });
        },
    });
}

function makeClouds(root, updaters, n) {
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x99aabb, emissiveIntensity: 0.45, flatShading: true, fog: false });
    const clouds = [];
    for (let i = 0; i < n; i++) {
        const cg = new THREE.Group();
        for (let j = 0; j < 4; j++) {
            const b = new THREE.Mesh(new THREE.IcosahedronGeometry(6 + Math.random() * 6, 1), cloudMat);
            b.position.set(j * 8 - 12, Math.random() * 3, Math.random() * 4); b.scale.y = 0.55; cg.add(b);
        }
        cg.position.set(-300 + Math.random() * 600, 60 + Math.random() * 60, -220 - Math.random() * 100);
        root.add(cg); clouds.push(cg);
    }
    updaters.push(dt => clouds.forEach(c => { c.position.x += dt * 3; if (c.position.x > 320) c.position.x = -320; }));
}

export function buildWorld(kind, bgScene) {
    const root = new THREE.Group();
    bgScene.add(root);
    const updaters = [];
    let lights;

    if (kind === "clay") {
        lights = buildRange(root, updaters, bgScene, skyDome, glowSprite);
    } else if (kind === "jungle") {
        // moonlit jungle compound
        bgScene.fog = new THREE.Fog(0x14261e, 25, 170);
        root.add(skyDome(0x050a1e, 0x2a3a4a, 0x0a120c));
        const moon = glowSprite(0xdde8ff, 34); moon.position.set(-70, 60, -280); root.add(moon);
        const hemi = new THREE.HemisphereLight(0x8aa8d8, 0x1a2a14, 1.3);
        const dir = new THREE.DirectionalLight(0xb8c8ff, 1.6); dir.position.set(-4, 6, 2);
        root.add(hemi, dir);
        const ground = bumpyGround(600, 0x24401e, 1.5); ground.position.y = -0.6; root.add(ground);
        const dirt = new THREE.Mesh(new THREE.PlaneGeometry(10, 300, 2, 20), new THREE.MeshStandardMaterial({ color: 0x5a4a30, roughness: 1 }));
        dirt.rotation.x = -Math.PI / 2; dirt.position.set(0, -0.05, -150); root.add(dirt);
        // palms
        const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6a5434, flatShading: true });
        const frondMat = new THREE.MeshStandardMaterial({ color: 0x2f6a2a, flatShading: true, side: THREE.DoubleSide });
        const palm = (x, z, h) => {
            const t = new THREE.Group(); let y = 0, lean = (Math.random() - 0.5) * 0.3, px = 0;
            for (let i = 0; i < 5; i++) {
                const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.22 - i * 0.02, 0.28 - i * 0.02, h / 5, 6), trunkMat);
                px += lean * h / 5; seg.position.set(px, y + h / 10, 0); seg.rotation.z = -lean; t.add(seg); y += h / 5;
            }
            for (let i = 0; i < 7; i++) {
                const f = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 4.2, 1, 3), frondMat);
                const pos = f.geometry.attributes.position; for (let v = 0; v < pos.count; v++) { const yy = pos.getY(v); pos.setZ(v, -Math.pow((yy + 2.1) / 4.2, 2) * 1.6); }
                f.geometry.translate(0, 2.1, 0);
                const a = (i / 7) * Math.PI * 2;
                f.position.set(px, y, 0); f.rotation.set(Math.PI / 2 - 0.5, 0, 0); f.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), a);
                t.add(f);
            }
            t.position.set(x, -0.5, z); root.add(t);
        };
        for (let i = 0; i < 46; i++) { const sx = Math.random() < 0.5 ? -1 : 1; palm(sx * (6 + Math.random() * 40), -15 - Math.random() * 150, 6 + Math.random() * 7); }
        // ferns + rocks
        const fernMat = new THREE.MeshStandardMaterial({ color: 0x356a2a, flatShading: true });
        const rockMat = new THREE.MeshStandardMaterial({ color: 0x5a5e58, flatShading: true });
        for (let i = 0; i < 60; i++) {
            const sx = Math.random() < 0.5 ? -1 : 1, x = sx * (5 + Math.random() * 30), z = -14 - Math.random() * 90;
            if (Math.random() < 0.65) { const f = new THREE.Mesh(new THREE.ConeGeometry(1 + Math.random(), 1.4, 6), fernMat); f.scale.y = 0.7; f.position.set(x, 0.1, z); root.add(f); }
            else { const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.8 + Math.random() * 1.5, 0), rockMat); r.position.set(x, 0, z); r.rotation.set(Math.random(), Math.random(), 0); root.add(r); }
        }
        // perimeter electric fence with a gate gap
        const postMat = new THREE.MeshStandardMaterial({ color: 0x8a8a84 });
        const wireMat = new THREE.MeshBasicMaterial({ color: 0x222222 });
        const signMat = new THREE.MeshStandardMaterial({ color: 0xe8c020, emissive: 0x3a3000 });
        for (let x = -60; x <= 60; x += 6) {
            if (Math.abs(x) < 5) continue;
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 7, 0.5), postMat); post.position.set(x, 3, -42); root.add(post);
            if (x % 12 === 0) {
                const sign = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1, 0.05), signMat); sign.position.set(x + 3, 2.2, -41.9); root.add(sign);
                breakable(sign, { hp: 1, points: 50, label: "SIGN", onBreak: (g, p) => { // knocked off: spins down into the grass
                    g.sfx.ricochet(); let vy = 3, t = 0;
                    updaters.push(dt => { if (t > 2) return; t += dt; vy -= 14 * dt; sign.position.y = Math.max(0.1, sign.position.y + vy * dt); sign.rotation.z += dt * 6; sign.rotation.x += dt * 3; });
                } });
            }
        }
        for (const sx of [-1, 1]) for (let i = 0; i < 6; i++) {
            const wire = new THREE.Mesh(new THREE.BoxGeometry(56, 0.05, 0.05), wireMat); wire.position.set(sx * 33, 0.8 + i * 1.1, -42); root.add(wire);
        }
        // watchtower + sweeping searchlight (bright: survives the blackout)
        const tower = new THREE.Group();
        for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.25, 12, 0.25), postMat); leg.position.set(x * 1.4, 6, z * 1.4); tower.add(leg); }
        const cab = new THREE.Mesh(new THREE.BoxGeometry(4, 2.4, 4), new THREE.MeshStandardMaterial({ color: 0x4a3a28 })); cab.position.y = 13; tower.add(cab);
        const roof = new THREE.Mesh(new THREE.ConeGeometry(3.4, 1.6, 4), new THREE.MeshStandardMaterial({ color: 0x3a2a1a })); roof.position.y = 15; roof.rotation.y = Math.PI / 4; tower.add(roof);
        tower.position.set(22, -0.5, -70); root.add(tower);
        const beamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.6, 1.3), transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, fog: false });
        const beam = noHit(new THREE.Mesh(new THREE.ConeGeometry(3, 40, 12, 1, true), beamMat));
        beam.geometry.translate(0, -20, 0);
        const beamPivot = new THREE.Group(); beamPivot.position.set(22, 13, -70); beamPivot.add(beam); root.add(beamPivot);
        const lamp = glowSprite(0xffffe0, 4); lamp.material.color.setRGB(3, 3, 2.5); lamp.position.set(22, 13, -66.6); root.add(lamp);
        const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.7, 1.4, 8), new THREE.MeshStandardMaterial({ color: 0x2a2c2e, metalness: 0.6, roughness: 0.4 }));
        housing.rotation.x = Math.PI / 2; housing.position.set(22, 13, -67.4); root.add(housing);
        let lightsOut = false;
        breakable(housing, { hp: 2, points: 300, label: "LIGHTS OUT!", color: "#44ff88", onBreak: (g, p) => {
            lightsOut = true; beam.visible = false; lamp.visible = false;
            g.fx.flash(p, { color: 0xffffcc, size: 8, dur: 0.3 });
            g.fx.burst(p, { count: 40, kind: "spark", color: 0xffee88, speed: 14, size: 0.25, life: 1.2, g: 9 });
            g.sfx.shatter(); g.sfx.powerDown();
        } });
        // fireflies
        const flyMat = new THREE.SpriteMaterial({ map: glowSprite(0xffffff, 1).material.map, color: new THREE.Color(2.5, 3, 0.6), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
        const flies = [];
        for (let i = 0; i < 40; i++) {
            const f = new THREE.Sprite(flyMat); f.scale.setScalar(0.25);
            f.userData = { base: new THREE.Vector3((Math.random() - 0.5) * 40, 0.5 + Math.random() * 4, -16 - Math.random() * 40), ph: Math.random() * 10 };
            root.add(f); flies.push(f);
        }
        const volcano = new THREE.Mesh(new THREE.ConeGeometry(90, 70, 9), new THREE.MeshStandardMaterial({ color: 0x1a201a, flatShading: true })); volcano.position.set(-120, 20, -330); root.add(volcano);
        updaters.push((dt, t) => {
            beamPivot.rotation.set(Math.sin(t * 0.5) * 0.5 + 0.9, Math.sin(t * 0.33) * 1.2, 0);
            if (lightsOut) housing.rotation.z = Math.sin(t * 9) * 0.05; // dangling
            for (const f of flies) {
                const b = f.userData.base, ph = f.userData.ph;
                f.position.set(b.x + Math.sin(t * 0.7 + ph) * 1.5, b.y + Math.sin(t * 1.3 + ph) * 0.6, b.z + Math.cos(t * 0.5 + ph) * 1.2);
                f.material.opacity = 1;
                f.visible = Math.sin(t * 2 + ph * 3) > -0.3;
            }
        });
        lights = { hemi: [0x9ab8e8, 0x1a2a14, 1.4], sun: [0xc8d8ff, 1.8] };
    } else {
        // sunny downtown street canyon
        bgScene.fog = new THREE.Fog(0xb8cce0, 70, 330);
        root.add(skyDome(0x1d5fd6, 0xc4dcf2, 0x8a8f96));
        const hemi = new THREE.HemisphereLight(0xe0f0ff, 0x6a6458, 1.5);
        const dir = new THREE.DirectionalLight(0xfff2dc, 2.6); dir.position.set(-6, 10, 3);
        root.add(hemi, dir);
        makeClouds(root, updaters, 10);

        // street + sidewalks
        const asphalt = new THREE.Mesh(new THREE.PlaneGeometry(14, 600, 2, 40), new THREE.MeshStandardMaterial({ map: tiledTex(asphaltTex(), 3, 120), roughness: 1 }));
        asphalt.rotation.x = -Math.PI / 2; asphalt.position.set(0, 0, -295); root.add(asphalt);
        const base = new THREE.Mesh(new THREE.PlaneGeometry(200, 620, 10, 31), walkMatBase());
        base.rotation.x = -Math.PI / 2; base.position.set(0, -0.02, -295); root.add(base);
        const walkMat = new THREE.MeshStandardMaterial({ map: tiledTex(sidewalkTex(), 1, 150), roughness: 1 });
        for (const sx of [-1, 1]) {
            const walk = new THREE.Mesh(new THREE.BoxGeometry(4, 0.2, 600), walkMat); walk.position.set(sx * 9, 0.1, -300); root.add(walk);
        }
        const lineMat = new THREE.MeshBasicMaterial({ color: 0xe8d070 });
        for (let z = -20; z > -320; z -= 8) {
            const l = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 3.5), lineMat); l.rotation.x = -Math.PI / 2; l.position.set(0, 0.01, z); root.add(l);
        }
        // building rows on both sides
        const facades = ["concrete", "brick", "sand", "glass", "brick", "concrete"].map(k => { const t = facadeTex(k); t.userData.kind = k; return t; });
        const trims = { concrete: 0xd8d4c8, brick: 0xd8cdb8, sand: 0xe8dcc0, glass: 0x5a6a78 };
        for (const sx of [-1, 1]) {
            let z = -6;
            while (z > -300) {
                const len = 14 + Math.random() * 18, h = 14 + Math.random() * (z < -60 ? 50 : 30), dep = 20;
                const facade = tiledTex(facades[(Math.random() * facades.length) | 0], 1, 1);
                const b = makeBuilding({ len, h: Math.round(h / 4) * 4 + 0.4, dep, facade, sx, trimColor: trims[facade.userData.kind] });
                b.position.set(sx * (11 + dep / 2), 0, z - len / 2);
                root.add(b);
                if (z < -25 && Math.random() < 0.45) { // awning over the shop front
                    const aw = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.25, len * 0.6), new THREE.MeshStandardMaterial({ color: pickColor([0x2f6fd0, 0xc03030, 0x2a9a50, 0xe0a020]) }));
                    aw.position.set(sx * 10.2, 3.6, z - len / 2); aw.rotation.z = sx * 0.35; root.add(aw);
                }
                z -= len + 0.5;
            }
        }
        // far skyline closing the street
        for (let i = 0; i < 14; i++) {
            const w = 12 + Math.random() * 16, h = 40 + Math.random() * 80;
            const b = makeTower({ w, h, facade: tiledTex(facades[i % facades.length], 1, 1) });
            b.position.set(-90 + i * 14, 0, -310 - Math.random() * 40); root.add(b);
        }
        // parked cars
        for (let i = 0; i < 9; i++) {
            const car = makeCar(pickColor([0xb01818, 0x1a1a1a, 0xe8e8e8, 0x1f4fa8, 0x2a6a3a, 0xd8b020]));
            const sx = Math.random() < 0.5 ? -1 : 1;
            car.position.set(sx * 5.6, 0, -24 - i * 22 - Math.random() * 10);
            root.add(car);
            carBreakable(car, updaters);
        }
        // trees, street lamps, hydrants
        const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a4028 });
        const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f8a3a, flatShading: true });
        const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a4a44, metalness: 0.4 });
        for (const sx of [-1, 1]) for (let z = -22; z > -220; z -= 18) {
            const t = new THREE.Group();
            const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 3, 5), trunkMat); tr.position.y = 1.5;
            const a = new THREE.Mesh(new THREE.IcosahedronGeometry(1.6, 0), leafMat); a.position.y = 3.8;
            const b2 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.2, 0), leafMat); b2.position.set(0.5, 4.8, 0.3);
            t.add(tr, a, b2); t.position.set(sx * 8.4, 0.2, z + Math.random() * 4); root.add(t);
            const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 6, 6), poleMat); pole.position.set(sx * 7.5, 3.2, z - 9); root.add(pole);
            const arm = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.12), poleMat); arm.position.set(sx * 6.8, 6.1, z - 9); root.add(arm);
        }
        lights = { hemi: [0xe0f0ff, 0x6a6458, 1.6], sun: [0xfff2dc, 2.6] };
    }

    return {
        lights, root,
        update(dt, t) { updaters.forEach(u => u(dt, t)); },
        dispose() {
            bgScene.remove(root);
            root.traverse(o => {
                o.geometry?.dispose();
                const m = o.material; if (m) { (Array.isArray(m) ? m : [m]).forEach(mm => { mm.map?.dispose(); mm.dispose(); }); }
            });
            bgScene.fog = null;
        },
    };
}
