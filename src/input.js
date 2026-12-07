// Gun input. Mouse today; light guns (Sinden, GUN4IR, Retro Shooter, AimTrak) present themselves
// as a mouse too, so the same code drives them. Trigger = left button, off-screen/right button = reload.
export class GunInput {
    constructor() {
        this.x = innerWidth / 2;
        this.y = innerHeight / 2;
        this.keys = new Set();
        this.listeners = {};
        window.addEventListener("pointermove", e => { this.x = e.clientX; this.y = e.clientY; });
        window.addEventListener("pointerdown", e => {
            this.x = e.clientX; this.y = e.clientY;
            if (e.button === 0) { this.triggerDown = true; this.emit("fire", e); }
            else if (e.button === 2) this.emit("reload", e);
            else if (e.button === 1) { e.preventDefault(); this.emit("aux", e); }
        });
        window.addEventListener("pointerup", e => { if (e.button === 0) this.triggerDown = false; });
        window.addEventListener("contextmenu", e => e.preventDefault());
        window.addEventListener("keydown", e => {
            if (e.target?.tagName === "INPUT" || e.target?.tagName === "SELECT") return;
            if (e.code === "Space") e.preventDefault();
            if (!e.repeat) this.emit("key", e);
            this.keys.add(e.code);
        });
        window.addEventListener("keyup", e => this.keys.delete(e.code));
        window.addEventListener("blur", () => { this.keys.clear(); this.triggerDown = false; });
    }
    on(name, fn) { (this.listeners[name] ||= []).push(fn); }
    emit(name, e) { (this.listeners[name] || []).forEach(fn => fn(e)); }
}
