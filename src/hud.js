// HUD: static numbers in the DOM, everything animated on a 2D overlay canvas.
const FONT = 'Impact, "Arial Black", sans-serif';

export class Hud {
    constructor() {
        this.canvas = document.getElementById("overlay");
        this.ctx = this.canvas.getContext("2d");
        this.root = document.getElementById("hud");
        this.el = {
            score: document.getElementById("score"),
            info: document.getElementById("info"),
            lives: document.getElementById("lives"),
            ammo: document.getElementById("ammo"),
            prompt: document.getElementById("prompt"),
        };
        this.popups = []; this.banners = []; this.flashes = []; this.marks = [];
        this.cache = {};
        this.resize();
    }

    // px = size of one chunky pixel: the overlay is drawn at reduced resolution and scaled up unfiltered
    resize(px = this.px ?? 1) {
        this.px = px;
        const k = px > 1 ? 1 / px : Math.min(devicePixelRatio, 2);
        this.canvas.width = Math.ceil(innerWidth * k); this.canvas.height = Math.ceil(innerHeight * k);
        this.ctx.setTransform(k, 0, 0, k, 0, 0);
        this.unit = Math.min(innerWidth, innerHeight) / 100; // 1 vmin in px
    }

    show(on) { this.root.classList.toggle("on", on); if (!on) { this.popups = []; this.banners = []; this.marks = []; } }

    set(key, html) { if (this.cache[key] !== html) { this.cache[key] = html; this.el[key].innerHTML = html; } }
    setScore(n, sub = "") { this.set("score", `${n.toLocaleString()}<small>${sub}</small>`); }
    setInfo(t) { this.set("info", t); }
    setLives(n, max) {
        let s = ""; for (let i = 0; i < max; i++) s += i < n ? "♥" : '<span class="lost">♥</span>';
        this.set("lives", s);
    }
    setAmmo(n, mag, shells, name = "") {
        let s = "";
        if (mag > 8) s = `<b class="count${n <= mag * 0.2 ? " low" : ""}">${n}</b><span class="mag">/${mag}</span>`;
        else for (let i = 0; i < mag; i++) s += `<i class="${i < n ? "" : "spent"}"></i>`;
        if (name) s += `<span class="wname">${name}</span>`;
        this.set("ammo", s);
        this.el.ammo.classList.toggle("shells", !!shells);
    }
    setPrompt(text, cls = "") {
        const key = text ? text + cls : "";
        if (this.cache.prompt === key) return;
        this.cache.prompt = key;
        this.el.prompt.textContent = text || "";
        this.el.prompt.className = text ? "on " + cls : "";
    }

    popup(text, x, y, { color = "#fff", size = 4, dur = 0.9, rise = 8 } = {}) {
        this.popups.push({ text, x, y, color, size, dur, rise, t: 0 });
    }
    banner(text, { sub = "", color = "#ffcc22", dur = 1.6, size = 12 } = {}) {
        this.banners = this.banners.filter(b => b.text !== text);
        this.banners.push({ text, sub, color, dur, size, t: 0 });
    }
    flash(color = "#fff", alpha = 0.3, dur = 0.12) { this.flashes.push({ color, alpha, dur, t: 0 }); }
    mark(x, y, kind = "hit") { this.marks.push({ x, y, kind, t: 0, dur: kind === "miss" ? 0.25 : 0.3 }); }

    begin() {
        const c = this.ctx; c.clearRect(0, 0, innerWidth, innerHeight);
    }

    draw(dt) {
        const c = this.ctx, u = this.unit, W = innerWidth, H = innerHeight;
        // screen flashes
        this.flashes = this.flashes.filter(f => (f.t += dt) < f.dur);
        for (const f of this.flashes) {
            c.globalAlpha = f.alpha * (1 - f.t / f.dur);
            c.fillStyle = f.color; c.fillRect(0, 0, W, H);
        }
        c.globalAlpha = 1;
        // hit markers
        this.marks = this.marks.filter(m => (m.t += dt) < m.dur);
        for (const m of this.marks) {
            const k = m.t / m.dur;
            c.globalAlpha = 1 - k;
            if (m.kind === "miss") {
                c.strokeStyle = "#fff"; c.lineWidth = 2;
                c.beginPath(); c.arc(m.x, m.y, 4 + k * 18, 0, Math.PI * 2); c.stroke();
            } else {
                const r = 10 + k * 8, g = 6;
                c.strokeStyle = m.kind === "head" ? "#ff3344" : "#fff"; c.lineWidth = 4;
                c.beginPath();
                for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
                    c.moveTo(m.x + sx * g, m.y + sy * g); c.lineTo(m.x + sx * r, m.y + sy * r);
                }
                c.stroke();
            }
        }
        c.globalAlpha = 1;
        // floating text
        c.textAlign = "center"; c.textBaseline = "middle";
        this.popups = this.popups.filter(p => (p.t += dt) < p.dur);
        for (const p of this.popups) {
            const k = p.t / p.dur;
            const s = p.size * u * (k < 0.15 ? 0.6 + k / 0.15 * 0.4 : 1);
            c.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
            c.font = `${s}px ${FONT}`;
            const y = p.y - k * p.rise * u;
            c.lineWidth = s * 0.18; c.strokeStyle = "#000"; c.strokeText(p.text, p.x, y);
            c.fillStyle = p.color; c.fillText(p.text, p.x, y);
        }
        c.globalAlpha = 1;
        // banners (only newest)
        this.banners = this.banners.filter(b => (b.t += dt) < b.dur);
        const b = this.banners[this.banners.length - 1];
        if (b) {
            const k = b.t / b.dur;
            const pop = b.t < 0.18 ? 1.6 - (b.t / 0.18) * 0.6 : 1;
            const s = b.size * u * pop;
            c.globalAlpha = k > 0.8 ? (1 - k) / 0.2 : 1;
            c.fillStyle = "rgba(0,0,0,.45)";
            c.fillRect(0, H * 0.42 - s * 0.75, W, s * (b.sub ? 2.1 : 1.5));
            c.font = `${s}px ${FONT}`;
            c.lineWidth = s * 0.12; c.strokeStyle = "#000"; c.strokeText(b.text, W / 2, H * 0.42);
            if (b.color === "#ffcc22") { // arcade gold
                const gr = c.createLinearGradient(0, H * 0.42 - s / 2, 0, H * 0.42 + s / 2);
                gr.addColorStop(0, "#fff6b0"); gr.addColorStop(0.45, "#ffcc22"); gr.addColorStop(0.55, "#e08a00"); gr.addColorStop(1, "#ffd860");
                c.fillStyle = gr;
            } else c.fillStyle = b.color;
            c.fillText(b.text, W / 2, H * 0.42);
            if (b.sub) {
                c.font = `${s * 0.32}px ${FONT}`; c.fillStyle = "#fff";
                c.fillText(b.sub, W / 2, H * 0.42 + s * 0.85);
            }
            c.globalAlpha = 1;
        }
    }
}
