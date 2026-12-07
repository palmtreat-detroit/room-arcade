import * as THREE from "three";
import { Sfx } from "./audio.js";
import { GunInput } from "./input.js";
import { Hud } from "./hud.js";
import { Fx } from "./fx.js";
import { CoverZones, CoverEditor } from "./cover.js";
import { BodyTracker } from "./tracking.js";
import { buildWorld } from "./world.js";
import { ClayMode } from "./modes/clay.js";
import { ShootoutMode } from "./modes/shootout.js";
import { ClawMode } from "./modes/claw.js";
import { installPsxShaders, PsxPost } from "./psx.js";
import { WEAPONS, Viewmodel, buildGunModel } from "./weapons.js";
import { WorldDamage } from "./damage.js";

installPsxShaders();

const FOV = 50, CAM_Y = 1.6;
const TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const _ndc = new THREE.Vector3();

class Game {
    constructor() {
        this.renderer = new THREE.WebGLRenderer({ canvas: document.getElementById("gl"), antialias: false, powerPreference: "high-performance" });
        this.renderer.setPixelRatio(1);
        this.psx = new PsxPost(this.renderer);
        this.renderer.autoClear = false;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.bgScene = new THREE.Scene();   // backdrop pass
        this.scene = new THREE.Scene();     // gameplay pass (cover, targets, fx)
        this.camera = new THREE.PerspectiveCamera(FOV, innerWidth / innerHeight, 0.1, 800);
        this.camera.position.set(0, CAM_Y, 0);
        this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.4);
        this.sun = new THREE.DirectionalLight(0xffffff, 2);
        this.sun.position.set(2, 5, 10);
        this.scene.add(this.hemi, this.sun);

        this.sfx = new Sfx();
        this.input = new GunInput();
        this.hud = new Hud();
        this.fx = new Fx(this.scene);
        this.cover = new CoverZones(this);
        this.editor = new CoverEditor(this);
        this.tracker = new BodyTracker(document.getElementById("camPreview"));
        this.viewmodel = new Viewmodel();
        this.worldDamage = new WorldDamage(this);
        this.handling = null;
        this.gunPick = JSON.parse(localStorage.getItem("room-arcade-gun") || '{"key":"shotgun","semi":false}');

        this.state = "menu"; this.mode = null; this.world = null; this.worldKind = null;
        this.p = this.freshPlayer(null);
        this.shake = 0; this.time = 0; this.last = performance.now();
        this.crosshair = document.getElementById("crosshair");

        this.input.on("fire", () => this.onFire());
        this.input.on("reload", () => { this.sfx.init(); this.reload(); });
        this.input.on("aux", () => { if (this.mode?.usesNv) this.toggleNv(); else if (this.state === "playing") this.mode?.onAux?.(); });
        this.tracker.onGoggles = () => this.toggleNv(true);
        this.resetNv();
        this.input.on("key", e => this.onKey(e));
        addEventListener("resize", () => this.resize());

        this.setupMenu();
        this.resize();
        this.setWorld("shootout");
        this.showMenu();
        requestAnimationFrame(t => this.frame(t));
    }

    // ---------- coordinate helpers ----------
    // world point at normalized screen (nx, ny: 0..1, y down) and a distance in front of the camera
    worldAt(nx, ny, depth) {
        const halfH = TAN * depth, halfW = halfH * this.camera.aspect;
        return new THREE.Vector3((nx * 2 - 1) * halfW, CAM_Y + (1 - ny * 2) * halfH, -depth);
    }
    toScreen(v) {
        _ndc.copy(v).project(this.camera);
        return { x: (_ndc.x + 1) / 2 * innerWidth, y: (1 - _ndc.y) / 2 * innerHeight };
    }
    pxPerUnit(depth) { return innerHeight / (2 * TAN * depth); }

    resize() {
        this.renderer.setSize(innerWidth, innerHeight, false);
        this.camera.aspect = innerWidth / innerHeight;
        this.camera.updateProjectionMatrix();
        this.hud.resize();
        this.buildPixelFilter();
        this.psx.resize();
        this.cover.rebuild();
    }

    setWorld(kind) {
        if (this.worldKind === kind) return;
        this.world?.dispose();
        this.world = buildWorld(kind, this.bgScene);
        this.worldKind = kind;
        const L = this.world.lights;
        this.hemi.color.set(L.hemi[0]); this.hemi.groundColor.set(L.hemi[1]); this.hemi.intensity = L.hemi[2];
        this.sun.color.set(L.sun[0]); this.sun.intensity = L.sun[1];
    }

    // ---------- menu ----------
    setupMenu() {
        const $ = id => document.getElementById(id);
        this.ui = { menu: $("menu"), results: $("results"), status: $("status"), guns: $("guns"), pause: $("pause") };
        this.pauseBtn = $("pauseBtn");
        $("btnResume").onclick = () => this.resume();
        $("btnRestart").onclick = () => this.startMode(this.modeName);
        $("btnChangeGun").onclick = () => { this.ui.pause.classList.add("hidden"); this.mode?.dispose(); this.mode = null; this.hud.show(false); this.showGunSelect(); };
        $("btnQuit").onclick = () => this.showMenu();
        $("btnGunsBack").onclick = () => this.showMenu();
        $("btnAgain").onclick = () => { if (this.time - this.resultsAt > 0.6) this.modeName === "clay" ? this.showGunSelect() : this.startMode(this.modeName); };
        $("btnResMenu").onclick = () => { if (this.time - this.resultsAt > 0.6) this.showMenu(); };
        document.querySelectorAll("[data-mode]").forEach(b => b.addEventListener("click", () => b.dataset.mode === "clay" ? this.showGunSelect() : this.startMode(b.dataset.mode)));
        this.buildGunCards();
        $("btnCover").onclick = () => this.enterEditor();
        const look = $("btnLook");
        const showLook = () => { look.textContent = "Cover look: " + (this.cover.look === "blackout" ? "Blackout (real furniture)" : "Crates (demo)"); };
        look.onclick = () => { this.cover.setLook(this.cover.look === "blackout" ? "crate" : "blackout"); showLook(); };
        showLook();
        const sel = $("camSelect"), trackBtn = $("btnTrack"), sliders = $("sliders");
        const refreshCams = async () => {
            try {
                const cams = await this.tracker.listCameras();
                const cur = sel.value;
                sel.innerHTML = cams.map((c, i) => `<option value="${c.deviceId}">${c.label || "Camera " + (i + 1)}</option>`).join("");
                if (cur) sel.value = cur;
                sel.style.display = cams.length > 1 ? "" : "none";
            } catch (e) { sel.style.display = "none"; }
        };
        refreshCams();
        const showTrack = () => {
            trackBtn.textContent = "Body tracking: " + (this.tracker.enabled ? "On" : "Off");
            trackBtn.classList.toggle("on", this.tracker.enabled);
            sliders.classList.toggle("on", this.tracker.enabled);
        };
        trackBtn.onclick = async () => {
            if (this.tracker.enabled) { this.tracker.disable(); this.setPreview(false); }
            else {
                trackBtn.textContent = "Body tracking: starting…";
                if (await this.tracker.enable(sel.value || undefined)) { this.setPreview(true); this.tracker.calibrate(); refreshCams(); }
            }
            showTrack();
        };
        sel.onchange = async () => { if (this.tracker.enabled) { await this.tracker.enable(sel.value); this.tracker.calibrate(); showTrack(); } };
        const duck = $("duckSens"), lean = $("leanSens");
        duck.value = this.tracker.settings.duck; lean.value = this.tracker.settings.lean;
        duck.oninput = () => { this.tracker.settings.duck = +duck.value; this.tracker.saveSettings(); };
        lean.oninput = () => { this.tracker.settings.lean = +lean.value; this.tracker.saveSettings(); };
        $("btnPreview").onclick = () => this.setPreview(!$("camPreview").classList.contains("on"));
        $("btnPsx").onclick = () => this.togglePsx();
        $("btnBorder").onclick = () => this.toggleBorder();
        $("btnFull").onclick = () => this.toggleFullscreen();
        showTrack();
    }

    // ---------- weapon select ----------
    buildGunCards() {
        const wrap = document.getElementById("gunCards");
        const STAT = { power: "POWER", range: "RANGE", accuracy: "EASE", rate: "FIRE RATE" };
        for (const w of Object.values(WEAPONS)) {
            const card = document.createElement("div");
            card.className = "gun"; card.dataset.gun = w.key;
            const bars = Object.entries(STAT).map(([k, label]) => `<div class="stat">${label}<b>${[1, 2, 3, 4, 5].map(i => `<i class="${i <= w.stats[k] ? "on" : ""}"></i>`).join("")}</b></div>`).join("");
            card.innerHTML = `<span class="go">SHOOT TO START</span><canvas width="200" height="80"></canvas><h2>${w.name}</h2><p>${w.blurb}</p>${bars}` +
                (w.auto ? `<div class="fmode"><span data-fm="auto">AUTO</span><span data-fm="semi">SEMI</span></div>` : "");
            card.querySelectorAll("[data-fm]").forEach(el => el.addEventListener("click", e => {
                e.stopPropagation();
                this.gunPick.semi = el.dataset.fm === "semi"; this.refreshGunCards(); this.sfx.init(); this.sfx.click(1400);
            }));
            card.addEventListener("click", () => { this.gunPick.key = w.key; this.saveGunPick(); this.startMode("clay"); });
            wrap.appendChild(card);
            this.renderGunThumb(card.querySelector("canvas"), w.key);
        }
        this.refreshGunCards();
    }
    // little rendered portrait of each gun for its card
    renderGunThumb(canvas, key) {
        const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, canvas.width / canvas.height, 0.1, 20);
        scene.add(new THREE.HemisphereLight(0xffffff, 0x303040, 2.2));
        const d = new THREE.DirectionalLight(0xffe8c0, 3); d.position.set(2, 3, 2); scene.add(d);
        const { group } = buildGunModel(key);
        group.rotation.y = Math.PI / 2; group.rotation.z = 0.08;
        const box = new THREE.Box3().setFromObject(group), c = box.getCenter(new THREE.Vector3());
        group.position.sub(c); scene.add(group);
        cam.position.set(0, 0.1, 1.75); cam.lookAt(0, 0, 0);
        const r = this.renderer, rt = new THREE.WebGLRenderTarget(canvas.width, canvas.height);
        r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(); r.render(scene, cam);
        const px = new Uint8Array(canvas.width * canvas.height * 4);
        r.readRenderTargetPixels(rt, 0, 0, canvas.width, canvas.height, px);
        r.setRenderTarget(null); rt.dispose();
        const ctx = canvas.getContext("2d"), img = ctx.createImageData(canvas.width, canvas.height);
        for (let y = 0; y < canvas.height; y++) img.data.set(px.subarray((canvas.height - 1 - y) * canvas.width * 4, (canvas.height - y) * canvas.width * 4), y * canvas.width * 4);
        ctx.putImageData(img, 0, 0);
        group.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); });
    }
    refreshGunCards() {
        document.querySelectorAll(".gun").forEach(c => c.classList.toggle("sel", c.dataset.gun === this.gunPick.key));
        document.querySelectorAll("[data-fm]").forEach(el => el.classList.toggle("on", (el.dataset.fm === "semi") === !!this.gunPick.semi));
    }
    saveGunPick() { localStorage.setItem("room-arcade-gun", JSON.stringify(this.gunPick)); }
    showGunSelect() {
        this.sfx.init();
        this.state = "guns";
        this.ui.menu.classList.add("hidden");
        this.ui.results.classList.add("hidden");
        this.ui.guns.classList.remove("hidden");
        this.refreshGunCards();
    }

    // a shot that hit no target: damage whatever is behind it in the backdrop
    worldShot(nx, ny, x, y) {
        const w = this.mode?.weapon;
        const spreadPx = w?.pellets ? Math.max(38, this.hud.unit * 4.5) : this.mode?.gun === "shotgun" ? (this.mode.spreadPx || 22) : 0;
        const r = this.worldDamage.shot(nx, ny, x, y, { spreadPx });
        if (!r) this.hud.mark(x, y, "miss");
        return r;
    }
    // generic fireball (cover drums, etc.)
    explosion(pos, size = 1) {
        this.fx.flash(pos, { color: 0xffaa44, size: 9 * size, dur: 0.45, grow: 2 });
        this.fx.burst(pos, { count: 60, kind: "spark", color: 0xff8a20, speed: 9 * size, size: 0.2 * size, life: 0.8, g: 3 });
        this.fx.burst(pos, { count: 24, color: 0x2a2420, speed: 8 * size, size: 0.25 * size, life: 1.2, g: 10 });
        this.sfx.barrel(); this.flare(2);
        this.shake = Math.min(1, this.shake + 0.6);
        this.hud.flash("#ffaa44", 0.3, 0.25);
    }

    // menus + HUD: one "pixel" block of n screen pixels (~360 lines: chunky but readable). Smooth mode (P) turns it off.
    get uiPixel() { return this.psx?.enabled === false ? 1 : Math.max(1, Math.round(innerHeight / 360)); }
    buildPixelFilter() {
        const n = this.uiPixel, f = document.getElementById("psxPixel");
        const q = Array.from({ length: 32 }, (_, i) => (i / 31).toFixed(3)).join(" ");
        let html = "";
        if (n > 1) { // sample one pixel per n x n block, then copy it across the block with offsets
            html += `<feFlood x="0" y="0" width="1" height="1"/><feComposite width="${n}" height="${n}"/><feTile result="grid"/>`;
            html += `<feComposite in="SourceGraphic" in2="grid" operator="in" result="s"/>`;
            const nodes = [];
            for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { html += `<feOffset in="s" dx="${x}" dy="${y}" result="o${x}_${y}"/>`; nodes.push(`<feMergeNode in="o${x}_${y}"/>`); }
            html += `<feMerge>${nodes.join("")}</feMerge>`;
        }
        html += `<feComponentTransfer><feFuncR type="discrete" tableValues="${q}"/><feFuncG type="discrete" tableValues="${q}"/><feFuncB type="discrete" tableValues="${q}"/></feComponentTransfer>`;
        f.innerHTML = html;
        this.hud.resize(n);
    }

    // ---------- pause ----------
    pause() {
        if (this.state !== "playing") return;
        this.state = "paused";
        this.input.triggerDown = false;
        this.sfx.click(900);
        document.getElementById("btnChangeGun").classList.toggle("hidden", this.modeName !== "clay");
        this.ui.pause.classList.remove("hidden");
        this.hud.setPrompt(null);
    }
    resume() {
        if (this.state !== "paused") return;
        this.ui.pause.classList.add("hidden");
        this.state = "playing";
        this.p.cycleT = 0.25; // don't fire on the click that resumed
    }
    // a light gun can't press Esc: the PAUSE plate on the HUD is shootable
    onPausePlate(x, y) {
        const r = this.pauseBtn.getBoundingClientRect(), m = 8;
        return x >= r.left - m && x <= r.right + m && y >= r.top - m && y <= r.bottom + m;
    }

    togglePsx() {
        this.psx.setEnabled(!this.psx.enabled);
        this.buildPixelFilter();
        document.getElementById("btnPsx").textContent = "Graphics: " + (this.psx.enabled ? "PSX (P)" : "Smooth (P)");
    }
    setPreview(on) { document.getElementById("camPreview").classList.toggle("on", on && this.tracker.enabled); }
    toggleBorder() { const b = document.getElementById("gunBorder"); b.classList.toggle("on"); document.getElementById("btnBorder").classList.toggle("on", b.classList.contains("on")); }
    toggleFullscreen() { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); }

    // ---------- darkness + night vision ----------
    resetNv() { this.nv = { on: false, level: 0, battery: 1, dark: 0, darkTarget: 0, flare: 0, flicker: 0, empty: false }; }
    // power cut: lights flicker then die (on=false brings them back)
    setDark(on, title = "POWER CUT!") {
        if (!!this.nv.darkTarget === on) return;
        this.nv.darkTarget = on ? 1 : 0;
        this.nv.flicker = on ? 1.1 : 0.4;
        if (on) { this.sfx.powerDown(); this.hud.banner(title, { sub: "N / MIDDLE-CLICK = NIGHT VISION GOGGLES", color: "#44ff88", size: 10, dur: 2.4 }); }
    }
    toggleNv(gesture = false) {
        if (this.state !== "playing" || !this.mode?.usesNv) return;
        const nv = this.nv;
        if (!nv.on && nv.battery < 0.08) { this.sfx.empty(); this.hud.popup("BATTERY LOW", innerWidth * 0.14, innerHeight * 0.8, { color: "#ff3344", size: 3 }); return; }
        nv.on = !nv.on;
        nv.on ? this.sfx.nvOn() : this.sfx.nvOff();
        if (gesture) this.hud.popup(nv.on ? "GOGGLES DOWN" : "GOGGLES UP", innerWidth / 2, innerHeight * 0.25, { color: "#44ff88", size: 3 });
    }
    flare(amount) { if (this.nv.on) this.nv.flare = Math.min(2.5, this.nv.flare + amount); }
    get inDark() { return this.nv.dark > 0.5 && this.nv.level < 0.5; }
    updateNv(dt) {
        const nv = this.nv, u = this.psx.u;
        if (nv.flicker > 0) {
            nv.flicker -= dt;
            nv.dark = nv.flicker > 0 ? (Math.random() < 0.5 ? nv.darkTarget : 1 - nv.darkTarget) * 0.9 : nv.darkTarget;
        } else nv.dark += (nv.darkTarget - nv.dark) * Math.min(1, dt * 6);
        if (nv.on) {
            nv.battery = Math.max(0, nv.battery - dt / 14);
            if (nv.battery <= 0) { nv.on = false; this.sfx.nvOff(); this.hud.popup("BATTERY DEAD", innerWidth * 0.14, innerHeight * 0.8, { color: "#ff3344", size: 3.5 }); }
        } else nv.battery = Math.min(1, nv.battery + dt / 9);
        nv.level += ((nv.on ? 1 : 0) - nv.level) * Math.min(1, dt * 12);
        nv.flare = Math.max(0, nv.flare - dt * 2.2);
        u.dark.value = nv.dark; u.nv.value = nv.level; u.flare.value = nv.flare; u.time.value = this.time;
    }
    drawNvHud(c) {
        const nv = this.nv, u = this.hud.unit;
        if (!this.mode?.usesNv || (nv.dark < 0.05 && !nv.on && nv.battery >= 1)) return;
        const x = 3 * u, y = innerHeight - 12 * u, w = 22 * u, h = 2.2 * u;
        c.fillStyle = "rgba(0,0,0,.6)"; c.fillRect(x - 0.8 * u, y - 3.2 * u, w + 1.6 * u, h + 4.4 * u);
        c.font = `${1.8 * u}px Impact, sans-serif`; c.textAlign = "left"; c.fillStyle = nv.on ? "#44ff88" : "#9ab";
        c.fillText(nv.on ? "NIGHT VISION: ON" : "NIGHT VISION [N]", x, y - 1 * u);
        c.strokeStyle = "#44ff88"; c.lineWidth = 2; c.strokeRect(x, y, w, h);
        const low = nv.battery < 0.25;
        c.fillStyle = low && Math.sin(this.time * 20) > 0 ? "#ff3344" : "#44ff88";
        const segs = 10;
        for (let i = 0; i < segs; i++) if (nv.battery > i / segs) c.fillRect(x + 2 + i * (w - 2) / segs, y + 2, (w - 2) / segs - 2, h - 4);
    }

    showMenu() {
        this.mode?.dispose(); this.mode = null;
        this.fx.clear();
        this.resetNv();
        this.state = "menu";
        this.hud.show(false); this.hud.setPrompt(null);
        this.ui.results.classList.add("hidden");
        this.ui.guns.classList.add("hidden");
        this.ui.pause.classList.add("hidden");
        this.ui.menu.classList.remove("hidden");
        this.viewmodel.set(null); this.handling = null;
        this.cover.load(); this.cover.rebuild();
    }

    enterEditor() {
        this.state = "edit";
        this.ui.menu.classList.add("hidden");
        this.editor.enter();
    }
    exitEditor() { this.editor.exit(); this.showMenu(); }

    freshPlayer(mode) {
        return {
            lives: mode?.lives ?? 0, maxLives: mode?.lives ?? 0, score: 0, mag: mode?.mag ?? 6, ammo: mode?.mag ?? 6,
            reloadT: 0, cycleT: 0, shots: 0, hits: 0, invuln: 0, ducking: false, lane: 0, wasDucking: false,
        };
    }

    startMode(name) {
        this.sfx.init();
        this.modeName = name;
        this.mode?.dispose();
        this.fx.clear();
        this.cover.clearHoles();
        this.resetNv();
        if (this.worldDamage.damaged) { this.worldKind = null; this.worldDamage.damaged = false; } // fresh cars / cans / lights
        this.worldDamage.clear();
        this.setWorld(name === "clay" ? "clay" : name === "claw" ? "jungle" : "shootout");
        this.viewmodel.set(null); this.handling = null;
        this.mode = name === "clay" ? new ClayMode(this, this.gunPick) : name === "claw" ? new ClawMode(this) : new ShootoutMode(this);
        this.cover.setTheme(name);
        this.p = this.freshPlayer(this.mode);
        this.ui.menu.classList.add("hidden");
        this.ui.guns.classList.add("hidden");
        this.ui.pause.classList.add("hidden");
        this.ui.results.classList.add("hidden");
        this.hud.show(true);
        this.state = "playing";
        if (this.tracker.enabled && !this.tracker.calibrated) this.tracker.calibrate();
        this.mode.start();
        this.refreshHud();
    }

    endGame(title, rows) {
        this.state = "results"; this.resultsAt = this.time;
        this.hud.setPrompt(null);
        document.getElementById("resTitle").textContent = title;
        document.getElementById("resRows").innerHTML = rows.map(([k, v]) => `<span>${k}</span><span>${v}</span>`).join("");
        this.ui.results.classList.remove("hidden");
        this.sfx.fanfare();
    }

    // ---------- player ----------
    refreshHud() {
        const p = this.p;
        this.hud.setAmmo(p.reloadT > 0 ? 0 : p.ammo, p.mag, this.mode?.shells, this.mode?.weaponLabel?.() ?? "");
        if (p.maxLives) this.hud.setLives(p.lives, p.maxLives); else this.hud.set("lives", "");
        this.mode?.info?.();
    }

    addScore(pts, x, y, label, color = "#fff") {
        this.p.score += pts;
        this.hud.popup(label ?? `+${pts}`, x, y, { color, size: 4 });
        this.mode?.info?.();
    }

    damage(force = false) {
        const p = this.p;
        if (this.state !== "playing" || (p.invuln > 0 && !force)) return false;
        p.lives--; p.invuln = 1.2;
        this.sfx.hurt();
        this.hud.flash("#ff0000", 0.55, 0.4);
        this.shake = Math.min(1, this.shake + 0.7);
        if (this.mode) this.mode.combo = 0;
        this.refreshHud();
        if (p.lives <= 0) { this.state = "dying"; setTimeout(() => this.mode?.finish(), 900); }
        return true;
    }

    reload() {
        const p = this.p;
        if (this.state !== "playing" || p.reloadT > 0 || p.ammo === p.mag) return;
        p.reloadT = this.mode.reloadTime;
        this.mode.shells ? this.sfx.pump() : this.sfx.reload();
        this.refreshHud();
    }

    onFire() {
        this.sfx.init();
        if (this.state !== "playing") return;
        if (this.onPausePlate(this.input.x, this.input.y)) { this.pause(); return; }
        this.shoot(false);
    }

    // auto = a follow-up round from holding the trigger on an automatic weapon
    shoot(auto) {
        const x = this.input.x, y = this.input.y, W = innerWidth, H = innerHeight, p = this.p;
        const w = this.mode.weapon;
        // light guns report an off-screen shot at the edge of the screen: treat as reload
        if (x <= 1 || y <= 1 || x >= W - 2 || y >= H - 2) { if (!auto) { this.lastBlock = "offscreen"; this.reload(); } return; }
        if (this.mode.usesCover && p.ducking) { this.lastBlock = "ducking"; if (!auto) this.sfx.dry(); return; }
        if (p.reloadT > 0) { this.lastBlock = "reloading"; return; }
        if (w && p.cycleT > 0) { this.lastBlock = "cycling"; return; }
        if (p.ammo <= 0) { this.lastBlock = "empty"; if (!auto) this.sfx.empty(); return; }
        this.lastBlock = null;
        p.ammo--; p.shots++;
        let hx = x, hy = y;
        if (w) {
            ({ x: hx, y: hy } = this.handling.fire(x, y)); // where the round really goes
            p.cycleT = this.handling.cycle;
            this.sfx[w.sound]();
            if (w.key === "rifle" && p.ammo > 0) this.sfx.bolt();
            if (w.key === "shotgun" && p.ammo > 0) setTimeout(() => this.sfx.pump(), 180);
            this.viewmodel.fire(w.kick);
            this.shake = Math.min(1, this.shake + w.kick);
            this.hud.flash("#fff", w.key === "rifleAR" ? 0.03 : 0.07, 0.05);
        } else {
            this.mode.gun === "shotgun" ? this.sfx.shotgun() : this.sfx.pistol();
            this.shake = Math.min(1, this.shake + (this.mode.gun === "shotgun" ? 0.22 : 0.1));
            this.hud.flash("#fff", 0.06, 0.05);
        }
        this.lastShot = { x: hx, y: hy };
        if (this.mode.onShot(hx / W, hy / H, hx, hy)) p.hits++;
        this.refreshHud();
    }

    onKey(e) {
        if (this.state === "edit") { this.editor.key(e); return; }
        switch (e.code) {
            case "Escape":
                if (this.state === "playing") this.pause();
                else if (this.state === "paused") this.resume();
                else if (this.state !== "menu") this.showMenu();
                break;
            case "Digit1": case "Digit2": case "Digit3":
                if (this.state === "guns") { this.gunPick.key = Object.keys(WEAPONS)[+e.code.slice(5) - 1]; this.saveGunPick(); this.startMode("clay"); }
                else if (this.state === "playing") this.mode?.onKey?.(e);
                break;
            case "KeyF": this.toggleFullscreen(); break;
            case "KeyB": this.toggleBorder(); break;
            case "KeyV": this.setPreview(!document.getElementById("camPreview").classList.contains("on")); break;
            case "KeyT": if (this.tracker.enabled) { this.tracker.calibrate(); this.hud.popup("CALIBRATING: STAND STILL", innerWidth / 2, innerHeight * 0.3, { size: 3, dur: 1.5 }); } break;
            case "KeyR": this.sfx.init(); this.reload(); break;
            case "KeyP": this.togglePsx(); break;
            case "KeyN": this.toggleNv(); break;
            case "KeyL": if (this.state === "playing" && this.mode?.usesNv) this.setDark(!this.nv.darkTarget); break;
            case "KeyE": if (this.state === "menu") this.enterEditor(); break;
            case "KeyG": this.viewmodel.visible = !this.viewmodel.visible; break;
            default: if (this.state === "playing") this.mode?.onKey?.(e);
        }
    }

    updateStance() {
        const k = this.input.keys, t = this.tracker, p = this.p;
        const tracked = t.enabled && t.calibrated;
        const keyLane = ((k.has("KeyD") || k.has("ArrowRight")) ? 1 : 0) - ((k.has("KeyA") || k.has("ArrowLeft")) ? 1 : 0);
        p.lane = keyLane !== 0 ? keyLane : (tracked ? t.lane : 0);
        p.ducking = k.has("Space") || k.has("ShiftLeft") || (tracked && t.ducking);
    }

    updatePlayer(dt) {
        const p = this.p;
        p.invuln = Math.max(0, p.invuln - dt);
        p.cycleT = Math.max(0, p.cycleT - dt);
        if (this.handling) {
            this.handling.update(dt);
            if (this.handling.autoFire && this.input.triggerDown && !this.onPausePlate(this.input.x, this.input.y)) this.shoot(true); // hold the trigger
        }
        if (p.reloadT > 0 && (p.reloadT -= dt) <= 0) { p.reloadT = 0; p.ammo = p.mag; this.refreshHud(); }
        const cover = this.mode.usesCover;
        if (cover && p.ducking && p.ammo < p.mag && p.reloadT <= 0) this.reload();
        if (cover && p.ducking !== p.wasDucking) this.sfx.noise({ dur: 0.15, freq: 600, type: "bandpass", gain: 0.3 });
        p.wasDucking = p.ducking;
        if (cover && p.ducking) this.hud.setPrompt("IN COVER", "cover");
        else if (p.ammo <= 0 && p.reloadT <= 0) this.hud.setPrompt(this.mode.usesCover ? "RELOAD!  (DUCK)" : "RELOAD!");
        else this.hud.setPrompt(null);
    }

    // ---------- loop ----------
    frame(now) {
        requestAnimationFrame(t => this.frame(t));
        const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
        this.time += dt;
        this.tracker.update(now);
        this.updateStance();
        if (this.state === "playing") { this.updatePlayer(dt); this.mode.update(dt); }
        else if (this.state === "dying" || this.state === "results") this.mode?.update(dt * 0.3);
        this.updateNv(dt);
        this.world?.update(dt, this.time);
        this.fx.update(dt);
        this.viewmodel.update(dt, this.input.x, this.input.y);

        this.shake = Math.max(0, this.shake - dt * 3);
        const s = this.shake * this.shake * 0.12;
        this.camera.position.set((Math.random() - 0.5) * s, CAM_Y + (Math.random() - 0.5) * s, 0);

        const r = this.renderer;
        if (this.state === "edit") {
            r.setRenderTarget(null); r.setClearColor(0x9a9a9a); r.clear();
        } else this.psx.render(() => {
            r.setClearColor(0x000000); r.clear();
            r.render(this.bgScene, this.camera);
            r.clearDepth();
            r.render(this.scene, this.camera);
            if (this.mode?.weapon && this.state !== "menu") this.viewmodel.render(r);
        });

        const c = this.hud.ctx;
        this.hud.begin();
        if (this.state === "edit") this.editor.draw(c);
        else {
            if (this.mode && this.state !== "menu") { this.mode.drawOverlay(c); this.drawNvHud(c); }
            this.hud.draw(dt);
        }
        this.crosshair.style.transform = `translate(${this.input.x}px, ${this.input.y}px)`;
    }
}

window.game = new Game();
