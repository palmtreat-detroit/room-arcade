import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { psxTexture } from "./psx.js";
import { breakable } from "./damage.js";

// Clay range backdrop: a mown field running out to wooded hills and snow-capped mountains,
// skeet high house / low house, a red barn and silo, log fence, range flags, power lines.

const BASE = -1.5; // field level under the shooting stand
const R = (a, b) => a + Math.random() * (b - a);

// ---- value noise ----
function hash(x, z) { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, z) {
    const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
    const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
    const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, z, oct = 5) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { s += vnoise(x * f, z * f) * a; f *= 2.03; a *= 0.5; } return s; }
function ridge(x, z) { let s = 0, a = 0.55, f = 1; for (let i = 0; i < 5; i++) { s += (1 - Math.abs(vnoise(x * f, z * f) * 2 - 1)) ** 2 * a; f *= 2.1; a *= 0.5; } return s; }
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// terrain height at a world x/z
export function heightAt(x, z) {
    const d = -z;
    let h = (fbm(x * 0.02, z * 0.02, 3) - 0.5) * 2.2 * smooth(25, 60, Math.hypot(x, d)); // meadow roll, flat by the stand
    h += smooth(70, 190, d) * fbm(x * 0.009 + 7, z * 0.009, 4) * 46;                     // wooded hills
    h += smooth(200, 330, d) * (ridge(x * 0.0055 + 3, z * 0.0055) * 175 - 10);          // mountain range
    h += smooth(90, 260, Math.abs(x)) * fbm(x * 0.01, z * 0.01 + 4, 4) * 40;            // valley sides
    return BASE + h;
}

function canvas(w, h, draw) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = psxTexture(new THREE.CanvasTexture(c), Math.max(w, h)); t.colorSpace = THREE.SRGBColorSpace;
    return t;
}
function specks(g, w, h, n, col) { for (let i = 0; i < n; i++) { g.fillStyle = col(); g.fillRect((Math.random() * w) | 0, (Math.random() * h) | 0, 1 + (Math.random() * 2 | 0), 1 + (Math.random() * 2 | 0)); } }

function terrain() {
    const size = 1000, seg = 150;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, -size / 2 + 80);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, heightAt(p.getX(i), p.getZ(i)));
    geo.computeVertexNormals();
    const n = geo.attributes.normal, col = new Float32Array(p.count * 3), c = new THREE.Color();
    const grass = [new THREE.Color(0x5f9444), new THREE.Color(0x77a24c), new THREE.Color(0x4a7c38)];
    const dry = new THREE.Color(0xa79f5e), forest = new THREE.Color(0x2f5430), rock = new THREE.Color(0x77736c), snow = new THREE.Color(0xf0f4f8);
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i) - BASE, z = p.getZ(i), slope = 1 - n.getY(i);
        const k = fbm(x * 0.05, z * 0.05, 3);
        c.copy(grass[0]).lerp(grass[1], smooth(0.35, 0.65, k)).lerp(grass[2], smooth(0.55, 0.8, fbm(x * 0.013 + 9, z * 0.013, 2)));
        if (fbm(x * 0.03 + 3, z * 0.03, 3) > 0.62) c.lerp(dry, 0.55);           // dry patches
        if (-z < 70 && Math.abs(x) < 60) c.multiplyScalar(Math.floor(x / 4) % 2 ? 1.07 : 0.95); // mowing stripes
        if (y > 8 && -z > 60) c.lerp(forest, smooth(8, 30, y) * 0.7);            // wooded hillsides
        c.lerp(rock, smooth(0.25, 0.5, slope) * smooth(15, 50, y));               // cliffs
        c.lerp(snow, smooth(95 + k * 30, 120 + k * 30, y));                        // snow line
        col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
}

// instanced trees: separate trunk + foliage meshes share each tree's matrix
function forest(root, spots, kind) {
    let foliageGeo, trunkGeo;
    if (kind === "pine") {
        foliageGeo = mergeGeometries([
            new THREE.ConeGeometry(2.3, 4.2, 7).translate(0, 3.6, 0),
            new THREE.ConeGeometry(1.8, 3.6, 7).translate(0, 5.6, 0),
            new THREE.ConeGeometry(1.2, 3.2, 7).translate(0, 7.6, 0),
        ]);
        trunkGeo = new THREE.CylinderGeometry(0.22, 0.35, 2.6, 5).translate(0, 1.3, 0);
    } else {
        foliageGeo = mergeGeometries([
            new THREE.IcosahedronGeometry(2.4, 0).translate(0, 5, 0),
            new THREE.IcosahedronGeometry(1.9, 0).translate(1.4, 6.2, 0.6),
            new THREE.IcosahedronGeometry(1.7, 0).translate(-1.3, 6, -0.5),
            new THREE.IcosahedronGeometry(1.5, 0).translate(0.2, 7.4, -0.3),
        ]);
        trunkGeo = new THREE.CylinderGeometry(0.25, 0.4, 4.2, 5).translate(0, 2.1, 0);
    }
    const leaf = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
    const bark = new THREE.MeshLambertMaterial({ color: kind === "pine" ? 0x4a3422 : 0x5a4632 });
    const F = new THREE.InstancedMesh(foliageGeo, leaf, spots.length), T = new THREE.InstancedMesh(trunkGeo, bark, spots.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), c = new THREE.Color();
    const tints = kind === "pine" ? [0x23502c, 0x2c5e33, 0x1d4426, 0x35673a] : [0x4a7c34, 0x5e8a3a, 0x3e6e2e, 0x7a8a3a];
    spots.forEach(([x, z, sc], i) => {
        q.setFromEuler(new THREE.Euler(R(-0.04, 0.04), R(0, 6.28), R(-0.04, 0.04)));
        s.set(sc * R(0.85, 1.15), sc * R(0.9, 1.25), sc * R(0.85, 1.15));
        m.compose(new THREE.Vector3(x, heightAt(x, z) - 0.2, z), q, s);
        F.setMatrixAt(i, m); T.setMatrixAt(i, m);
        F.setColorAt(i, c.set(tints[(Math.random() * tints.length) | 0]).multiplyScalar(R(0.85, 1.15)));
    });
    root.add(F, T);
}

function grassTufts(root) {
    const tex = canvas(32, 32, (g) => {
        g.clearRect(0, 0, 32, 32);
        for (let i = 0; i < 14; i++) {
            g.strokeStyle = `hsl(${80 + R(0, 30)},${40 + R(0, 25)}%,${28 + R(0, 25)}%)`; g.lineWidth = 2;
            const x = R(4, 28); g.beginPath(); g.moveTo(x, 32); g.quadraticCurveTo(x + R(-4, 4), 18, x + R(-8, 8), R(2, 14)); g.stroke();
        }
    });
    const geo = mergeGeometries([new THREE.PlaneGeometry(1.4, 0.9).translate(0, 0.45, 0), new THREE.PlaneGeometry(1.4, 0.9).translate(0, 0.45, 0).rotateY(Math.PI / 2)]);
    const mat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide });
    const n = 700, inst = new THREE.InstancedMesh(geo, mat, n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
        const z = -R(16, 80), x = R(-1, 1) * (8 + -z * 0.9);
        const sc = R(0.35, 0.75) * (1 + (-z) / 120);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), R(0, 3));
        m.compose(new THREE.Vector3(x, heightAt(x, z) - 0.05, z), q, new THREE.Vector3(sc, sc * R(0.8, 1.4), sc));
        inst.setMatrixAt(i, m);
        inst.setColorAt(i, c.setHSL(0.25 + R(-0.03, 0.03), 0.4, R(0.55, 0.85)));
    }
    root.add(inst);
}

function softClouds(root, updaters) {
    const tex = (() => {
        const c = document.createElement("canvas"); c.width = 128; c.height = 64;
        const g = c.getContext("2d");
        for (let i = 0; i < 22; i++) {
            const x = R(22, 106), y = R(26, 44), r = R(10, 22);
            const grd = g.createRadialGradient(x, y - r * 0.3, 0, x, y, r);
            grd.addColorStop(0, "rgba(255,255,255,.95)"); grd.addColorStop(0.6, "rgba(235,240,248,.7)"); grd.addColorStop(1, "rgba(210,220,235,0)");
            g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
        }
        const shade = g.createLinearGradient(0, 30, 0, 64); shade.addColorStop(0, "rgba(120,135,160,0)"); shade.addColorStop(1, "rgba(120,135,160,.45)");
        g.globalCompositeOperation = "source-atop"; g.fillStyle = shade; g.fillRect(0, 0, 128, 64);
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    const clouds = [];
    for (let i = 0; i < 14; i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, fog: false, depthWrite: false, transparent: true, opacity: R(0.75, 1) }));
        const w = R(70, 150); s.scale.set(w, w * 0.45, 1);
        s.position.set(R(-380, 380), R(85, 160), R(-260, -360));
        s.material.rotation = R(-0.05, 0.05);
        root.add(s); clouds.push(s);
    }
    updaters.push(dt => clouds.forEach(c => { c.position.x += dt * 2.2; if (c.position.x > 400) c.position.x = -400; }));
}

function concreteTex(label) {
    return canvas(64, 64, (g, w, h) => {
        g.fillStyle = "#a8a49a"; g.fillRect(0, 0, w, h);
        specks(g, w, h, 400, () => `rgba(${Math.random() < 0.5 ? "60,58,52" : "230,228,220"},${R(0.05, 0.3)})`);
        for (let i = 0; i < 5; i++) { g.fillStyle = `rgba(70,60,45,${R(0.08, 0.2)})`; g.fillRect(R(0, w), 0, R(2, 6), h); } // rain streaks
        g.fillStyle = "rgba(40,38,34,.35)"; for (let y = 16; y < h; y += 16) g.fillRect(0, y, w, 1);  // block courses
        g.fillStyle = "#e86a1a"; g.fillRect(0, 50, w, 5);
        if (label) { g.fillStyle = "#1a1a1a"; g.font = "bold 22px Impact, sans-serif"; g.textAlign = "center"; g.fillText(label, 32, 40); }
    });
}

// skeet trap houses: tall "high house" on the left, squat "low house" on the right
function trapHouse(root, x, z, high) {
    const g = new THREE.Group();
    const H = high ? 7 : 2.4, W = 3.4;
    const walls = new THREE.MeshLambertMaterial({ map: concreteTex(high ? "H" : "L") });
    const plain = new THREE.MeshLambertMaterial({ map: concreteTex("") });
    const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, W), [plain, plain, plain, plain, walls, plain]);
    body.position.y = H / 2; g.add(body);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(W + 0.5, 0.25, W + 0.5), new THREE.MeshLambertMaterial({ color: 0x3a3c40 }));
    roof.position.y = H + 0.12; g.add(roof);
    const hole = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.8, 1.6), new THREE.MeshBasicMaterial({ color: 0x0a0a0a }));
    hole.position.set(high ? W / 2 + 0.01 : -W / 2 - 0.01, H - 1.1, 0); g.add(hole); // the throwing window faces the field
    if (high) { // little door + steps
        const door = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 0.06), new THREE.MeshLambertMaterial({ color: 0x5a3020 }));
        door.position.set(0, 1, W / 2 + 0.03); g.add(door);
    }
    g.position.set(x, heightAt(x, z), z);
    g.rotation.y = high ? 0.25 : -0.25;
    root.add(g);
}

function barn(root, x, z) {
    const g = new THREE.Group();
    const plank = canvas(64, 64, (c, w, h) => {
        c.fillStyle = "#9a2a1e"; c.fillRect(0, 0, w, h);
        for (let i = 0; i < w; i += 6) { c.fillStyle = `rgba(0,0,0,${R(0.15, 0.3)})`; c.fillRect(i, 0, 1, h); c.fillStyle = `rgba(255,200,180,${R(0.02, 0.08)})`; c.fillRect(i + 1, 0, 4, h); }
        specks(c, w, h, 120, () => `rgba(60,20,10,${R(0.1, 0.4)})`);
    });
    const front = canvas(64, 64, (c, w, h) => {
        c.drawImage(plank.image, 0, 0, w, h);
        c.strokeStyle = "#f0ece0"; c.lineWidth = 3;
        c.strokeRect(16, 26, 32, 38); c.beginPath(); c.moveTo(16, 26); c.lineTo(48, 64); c.moveTo(48, 26); c.lineTo(16, 64); c.stroke();
        c.strokeRect(26, 8, 12, 10);
    });
    const wall = new THREE.MeshLambertMaterial({ map: plank }), face = new THREE.MeshLambertMaterial({ map: front });
    const body = new THREE.Mesh(new THREE.BoxGeometry(12, 6, 16), [wall, wall, wall, wall, face, wall]);
    body.position.y = 3; g.add(body);
    const shape = new THREE.Shape([new THREE.Vector2(-6.6, 0), new THREE.Vector2(6.6, 0), new THREE.Vector2(0, 4.6)]);
    const roof = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 16.8, bevelEnabled: false }), [new THREE.MeshLambertMaterial({ map: front }), new THREE.MeshLambertMaterial({ color: 0x4a4e54, flatShading: true })]);
    roof.position.set(0, 6, -8.4); g.add(roof);
    const silo = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 15, 12), new THREE.MeshLambertMaterial({ color: 0xb8bcc0 }));
    silo.position.set(9, 7.5, -3); g.add(silo);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2.6, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x8a9098 }));
    dome.position.set(9, 15, -3); g.add(dome);
    g.position.set(x, heightAt(x, z) - 0.3, z); g.rotation.y = 0.55;
    root.add(g);
}

function logFence(root, z, updaters) {
    const wood = new THREE.MeshLambertMaterial({ map: canvas(16, 64, (c, w, h) => {
        c.fillStyle = "#7a5a38"; c.fillRect(0, 0, w, h);
        for (let i = 0; i < 30; i++) { c.fillStyle = `rgba(40,25,10,${R(0.15, 0.4)})`; c.fillRect(R(0, w), R(0, h), 1, R(4, 14)); }
    }) });
    const xs = []; for (let x = -42; x <= 42; x += 3.5) xs.push(x);
    const top = xs.map(x => new THREE.Vector3(x, heightAt(x, z), z));
    const canCols = [0xc02020, 0x2060c0, 0xd0d0d0, 0x20a040, 0xe0b020];
    top.forEach((p, i) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 1.5, 6), wood);
        post.position.set(p.x, p.y + 0.7, p.z); post.rotation.z = R(-0.05, 0.05); root.add(post);
        if (i % 3 === 1 && Math.abs(p.x) < 30) { // tin cans to plink between pulls
            const can = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.42, 8), new THREE.MeshLambertMaterial({ color: canCols[i % canCols.length] }));
            can.position.set(p.x, p.y + 1.66, p.z); root.add(can);
            breakable(can, { hp: 1, points: 150, label: "TIN CAN!", color: "#44ddff", onBreak: (g, hit) => {
                g.sfx.ricochet(); g.sfx.chip();
                const v = new THREE.Vector3(R(-2, 2), R(5, 8), R(-4, -1)), spin = new THREE.Vector3(R(-15, 15), R(-5, 5), R(-15, 15));
                let t = 0;
                updaters.push(dt => {
                    if (t > 3) return; t += dt; v.y -= 14 * dt;
                    can.position.addScaledVector(v, dt);
                    can.rotation.x += spin.x * dt; can.rotation.z += spin.z * dt;
                    if (can.position.y < heightAt(can.position.x, can.position.z) + 0.15) { can.position.y = heightAt(can.position.x, can.position.z) + 0.15; v.multiplyScalar(0.3); v.y = Math.abs(v.y); spin.multiplyScalar(0.4); }
                });
            } });
        }
    });
    for (let i = 0; i < top.length - 1; i++) for (const yy of [0.5, 1.1]) {
        const a = top[i].clone().setY(top[i].y + yy), b = top[i + 1].clone().setY(top[i + 1].y + yy + R(-0.05, 0.05));
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, a.distanceTo(b) + 0.2, 5), wood);
        rail.position.copy(a).lerp(b, 0.5);
        rail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        root.add(rail);
    }
}

function flags(root, updaters) {
    const flagsArr = [];
    const pole = new THREE.MeshLambertMaterial({ color: 0xdadada });
    const cloth = new THREE.MeshLambertMaterial({ color: 0xff6a1a, side: THREE.DoubleSide });
    for (const [x, z] of [[-11, -40], [12, -44], [-24, -32], [25, -33]]) {
        const y = heightAt(x, z);
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 5, 5), pole); p.position.set(x, y + 2.5, z); root.add(p);
        const geo = new THREE.PlaneGeometry(1.8, 1, 8, 1); geo.translate(0.9, 0, 0);
        const f = new THREE.Mesh(geo, cloth); f.position.set(x + 0.05, y + 4.4, z); root.add(f);
        flagsArr.push({ f, base: geo.attributes.position.array.slice(), ph: R(0, 6) });
    }
    updaters.push((dt, t) => flagsArr.forEach(({ f, base, ph }) => {
        const a = f.geometry.attributes.position;
        for (let i = 0; i < a.count; i++) { const x = base[i * 3]; a.setZ(i, Math.sin(t * 5 + ph - x * 2.2) * 0.22 * x / 1.8); a.setY(i, base[i * 3 + 1] - x * 0.08); }
        a.needsUpdate = true;
    }));
}

function powerLine(root) {
    const wood = new THREE.MeshLambertMaterial({ color: 0x4a3a2a });
    const wire = new THREE.LineBasicMaterial({ color: 0x202020 });
    const tops = [];
    for (let i = 0; i < 11; i++) {
        const x = 48 + i * 9 + R(-1, 1), z = -40 - i * 24, y = heightAt(x, z);
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 10, 5), wood); p.position.set(x, y + 5, z); root.add(p);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.18, 0.18), wood); arm.position.set(x, y + 9.4, z); arm.rotation.y = -0.36; root.add(arm);
        tops.push(new THREE.Vector3(x, y + 9.5, z));
    }
    for (const off of [-1.1, 0, 1.1]) for (let i = 0; i < tops.length - 1; i++) {
        const a = tops[i].clone(), b = tops[i + 1].clone(); a.x += off * 0.94; a.z += off * 0.34; b.x += off * 0.94; b.z += off * 0.34;
        const pts = []; for (let k = 0; k <= 10; k++) { const t = k / 10; pts.push(a.clone().lerp(b, t).setY(a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * 1.4)); }
        root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wire));
    }
}

export function buildRange(root, updaters, bgScene, skyDome, glowSprite) {
    bgScene.fog = new THREE.Fog(0xc9dbe8, 80, 520);
    root.add(skyDome(0x2c6cd0, 0xf2e2c8, 0x6b8a5a));
    const sun = glowSprite(0xfff1c0, 70); sun.position.set(-110, 95, -330); root.add(sun);
    const hemi = new THREE.HemisphereLight(0xd6ecff, 0x4a6a3a, 1.35);
    const dir = new THREE.DirectionalLight(0xfff0d0, 2.4); dir.position.set(-4, 5, 2);
    root.add(hemi, dir);
    root.add(terrain());

    // treelines: dense band across the back of the field, thickening up the valley sides
    const pines = [], broad = [];
    for (let i = 0; i < 520; i++) {
        const z = -R(55, 260), side = Math.random() < 0.5 ? -1 : 1;
        const x = Math.random() < 0.45 ? R(-90, 90) : side * R(30 + (-z) * 0.15, 200);
        if (-z < 100 && Math.abs(x) < 45 + (100 + z) * 0.4) continue; // open field in the middle, woods closing in at the sides
        const sc = R(0.9, 1.6) * (1 + (-z) / 260);
        (Math.random() < 0.7 || -z > 150 ? pines : broad).push([x, z, sc]);
    }
    forest(root, pines, "pine");
    forest(root, broad, "broad");
    grassTufts(root);
    softClouds(root, updaters);
    trapHouse(root, -23, -31, true);
    trapHouse(root, 23, -31, false);
    barn(root, -62, -118);
    logFence(root, -26, updaters);
    flags(root, updaters);
    powerLine(root);
    return { hemi: [0xd6ecff, 0x4a6a3a, 1.5], sun: [0xfff0d0, 2.3] };
}
