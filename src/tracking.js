import { PoseLandmarker } from "@mediapipe/tasks-vision";
import wasmLoaderPath from "../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url";
import wasmBinaryPath from "../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url";

// Webcam pointed at the PLAYER (put it under/next to the projected image, facing you).
// Tracks shoulders to work out:
//   lane    : -1 / 0 / +1: you stepped or leaned left / center / right (from your point of view)
//   ducking : shoulders dropped well below your standing height, OR you vanished (hid behind the couch)
// Calibrate (T) while standing in your normal play spot.

const MODEL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task";
const SETTINGS_KEY = "room-arcade-tracking";

export class BodyTracker {
    constructor(preview) {
        this.preview = preview;
        this.pctx = preview.getContext("2d");
        this.video = Object.assign(document.createElement("video"), { muted: true, playsInline: true, autoplay: true });
        this.enabled = false; this.status = "off";
        this.lane = 0; this.ducking = false; this.present = false;
        this.base = null; this.calib = null;
        this.sm = null; this.lastSeen = 0; this.lastVideoTime = -1; this.lm = null;
        this.settings = { duck: 0.6, lean: 0.8 };
        try { Object.assign(this.settings, JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}")); } catch (e) { /* ignore */ }
    }
    saveSettings() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch (e) { /* ignore */ } }
    get calibrated() { return !!this.base; }

    async listCameras() {
        let cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === "videoinput");
        return cams;
    }

    async enable(deviceId) {
        this.disable();
        if (!navigator.mediaDevices?.getUserMedia) { this.status = "no camera API (use Chrome on localhost)"; return false; }
        try {
            const video = { width: { ideal: 640 }, height: { ideal: 480 } };
            if (deviceId) video.deviceId = { exact: deviceId };
            this.stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
            this.video.srcObject = this.stream;
            await this.video.play();
        } catch (e) {
            console.error(e); this.status = "camera failed: " + e.name; return false;
        }
        if (!this.pose) {
            this.status = "loading body model…";
            try {
                this.pose = await PoseLandmarker.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
                    baseOptions: { modelAssetPath: MODEL, delegate: "GPU" },
                    runningMode: "VIDEO", numPoses: 1,
                    minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
                });
            } catch (e) {
                console.error(e); this.status = "body model failed to load (needs internet the first time)"; return false;
            }
        }
        this.enabled = true;
        this.status = "tracking: stand in your spot and press T to calibrate";
        return true;
    }

    disable() {
        this.stream?.getTracks().forEach(t => t.stop());
        this.stream = null; this.video.srcObject = null;
        this.enabled = false; this.status = "off";
        this.lane = 0; this.ducking = false; this.present = false;
    }

    calibrate() { this.calib = { n: 0, x: 0, y: 0, w: 0 }; this.status = "calibrating: stand still…"; }

    update(now) {
        if (!this.enabled || !this.pose || this.video.readyState < 2) return;
        if (this.video.currentTime === this.lastVideoTime) return;
        this.lastVideoTime = this.video.currentTime;
        let res;
        try { res = this.pose.detectForVideo(this.video, now); } catch (e) { return; }
        const vw = this.video.videoWidth, vh = this.video.videoHeight;
        const lm = res.landmarks?.[0];
        this.lm = lm || null;
        const ls = lm?.[11], rs = lm?.[12];
        const ok = ls && rs && (ls.visibility ?? 1) > 0.5 && (rs.visibility ?? 1) > 0.5;
        if (ok) {
            const cur = { x: (ls.x + rs.x) / 2 * vw, y: (ls.y + rs.y) / 2 * vh, w: Math.hypot((ls.x - rs.x) * vw, (ls.y - rs.y) * vh) };
            if (!this.sm) this.sm = { ...cur };
            const a = 0.5; // smoothing
            this.sm.x += (cur.x - this.sm.x) * a; this.sm.y += (cur.y - this.sm.y) * a; this.sm.w += (cur.w - this.sm.w) * a * 0.3;
            this.present = true; this.lastSeen = now;
            if (this.calib) {
                const c = this.calib; c.n++; c.x += cur.x; c.y += cur.y; c.w += cur.w;
                if (c.n >= 20) {
                    this.base = { x: c.x / c.n, y: c.y / c.n, w: c.w / c.n };
                    this.calib = null; this.status = "tracking ✓ calibrated";
                }
            }
            // goggles gesture: a wrist raised to the face
            const nose = lm[0];
            const near = [lm[15], lm[16]].some(wr => wr && (wr.visibility ?? 1) > 0.5 && nose &&
                Math.hypot((wr.x - nose.x) * vw, (wr.y - nose.y) * vh) < cur.w * 0.55);
            if (near && !this.handAtFace && now - (this.lastGesture || 0) > 1200) { this.lastGesture = now; this.onGoggles?.(); }
            this.handAtFace = near;
            if (this.base) {
                const s = this.settings, w = this.base.w;
                const drop = (this.sm.y - this.base.y) / w;     // +: lower than standing
                const dx = (this.base.x - this.sm.x) / w;       // camera faces you, so image-left is your right
                this.drop = drop; this.dx = dx;
                this.ducking = this.ducking ? drop > s.duck * 0.7 : drop > s.duck;
                const enter = s.lean, exit = s.lean * 0.7;
                if (this.lane === 0) this.lane = dx > enter ? 1 : dx < -enter ? -1 : 0;
                else if (this.lane === 1 && dx < exit) this.lane = dx < -enter ? -1 : 0;
                else if (this.lane === -1 && dx > -exit) this.lane = dx > enter ? 1 : 0;
            }
        } else {
            this.present = false;
            // gone from view for a moment = you ducked behind something
            if (this.base && now - this.lastSeen > 250) this.ducking = true;
        }
        if (this.preview.classList.contains("on")) this.drawPreview();
    }

    drawPreview() {
        const c = this.pctx, W = this.preview.width, H = this.preview.height;
        const vw = this.video.videoWidth || 640, vh = this.video.videoHeight || 480;
        c.save();
        c.translate(W, 0); c.scale(-1, 1); // mirror so it moves like a mirror
        c.drawImage(this.video, 0, 0, W, H);
        const sx = W / vw, sy = H / vh;
        if (this.lm) {
            c.fillStyle = "#3cf";
            for (const i of [0, 11, 12, 13, 14, 15, 16, 23, 24]) {
                const p = this.lm[i]; if (!p) continue;
                c.beginPath(); c.arc(p.x * W, p.y * H, 4, 0, 7); c.fill();
            }
            const ls = this.lm[11], rs = this.lm[12];
            c.strokeStyle = "#3cf"; c.lineWidth = 3;
            c.beginPath(); c.moveTo(ls.x * W, ls.y * H); c.lineTo(rs.x * W, rs.y * H); c.stroke();
        }
        if (this.base) {
            const b = this.base, s = this.settings;
            c.strokeStyle = "rgba(255,255,0,.8)"; c.lineWidth = 1.5; c.setLineDash([6, 4]);
            const duckY = (b.y + b.w * s.duck) * sy;
            c.beginPath(); c.moveTo(0, duckY); c.lineTo(W, duckY); c.stroke();
            for (const k of [-1, 1]) { const x = (b.x + k * b.w * s.lean) * sx; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
            c.setLineDash([]);
        }
        c.restore();
        c.font = "bold 16px system-ui"; c.textAlign = "left";
        const label = !this.base ? (this.calib ? "CALIBRATING…" : "PRESS T TO CALIBRATE") :
            (this.ducking ? "DUCKING" : "STANDING") + "  " + (["◀ LEFT", "CENTER", "RIGHT ▶"][this.lane + 1]);
        c.fillStyle = "rgba(0,0,0,.6)"; c.fillRect(0, H - 26, W, 26);
        c.fillStyle = this.ducking ? "#4f8" : "#fff"; c.fillText(label, 8, H - 8);
    }
}
