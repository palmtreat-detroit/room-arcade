import * as THREE from "three";

// PlayStation-1 style rendering:
//  1. vertex snapping: vertices snap to a coarse screen grid, so geometry "wobbles" when it moves
//  2. affine texture mapping: textures interpolate without perspective correction, so they warp/swim
//  3. low internal resolution (default 240 lines) upscaled with nearest-neighbour, no antialiasing
//  4. 15-bit colour (5 bits per channel) with a 4x4 ordered dither
//  5. nearest-filtered, low-res textures (see psxTexture)
// Must be installed before any material compiles.

export const PSX = { lines: 240 };

export function installPsxShaders() {
    const C = THREE.ShaderChunk;
    // snap to a grid matching the internal resolution (half-res in NDC units)
    const gy = (PSX.lines / 2).toFixed(1);
    const gx = (PSX.lines / 2 * (innerWidth / innerHeight)).toFixed(1);
    C.project_vertex += /* glsl */`
        {
            vec2 psxGrid = vec2(${gx}, ${gy});
            vec4 p = gl_Position;
            if (p.w > 0.05) p.xy = floor(p.xy / p.w * psxGrid + 0.5) / psxGrid * p.w;
            gl_Position = p;
        }
        #ifdef USE_MAP
            vPsxW = gl_Position.w;
            vMapUv *= vPsxW;
        #endif
    `;
    // default for shaders that use uv_vertex without project_vertex (sprites)
    C.uv_vertex += `\n#ifdef USE_MAP\n vPsxW = 1.0;\n#endif\n`;
    C.uv_pars_vertex += `\n#ifdef USE_MAP\n varying float vPsxW;\n#endif\n`;
    C.uv_pars_fragment += `\n#ifdef USE_MAP\n varying float vPsxW;\n#endif\n`;
    C.map_fragment = C.map_fragment.replace("texture2D( map, vMapUv )", "texture2D( map, vMapUv / vPsxW )");
}

// low-res, nearest filtered texture
export function psxTexture(t, size = 64) {
    const img = t.image;
    if (img && img.width > size) { // downsample the canvas: chunky texels
        const c = document.createElement("canvas");
        c.width = size; c.height = Math.max(1, Math.round(img.height * size / img.width));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        t.image = c; t.needsUpdate = true;
    }
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.anisotropy = 1;
    return t;
}

const BLIT_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const BLIT_FS = /* glsl */`
    uniform sampler2D tex; uniform vec2 res; uniform float bits; uniform float dither;
    uniform float dark, nv, flare, time;
    varying vec2 vUv;
    float bayer(vec2 p){
        int x = int(mod(p.x, 4.0)), y = int(mod(p.y, 4.0));
        int i = x + y * 4;
        int m[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);
        return float(m[i]) / 16.0 - 0.5;
    }
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + floor(time * 30.0) * 7.31) * 43758.5453); }
    void main(){
        vec2 px = floor(vUv * res);
        vec3 c = texture2D(tex, (px + 0.5) / res).rgb;   // linear HDR
        #ifdef TONE_MAPPING
            c = toneMapping(c);
        #endif
        c = sRGBTransferOETF(vec4(c, 1.0)).rgb;
        float L = dot(c, vec3(0.299, 0.587, 0.114));
        // power cut: crush everything except bright highlights (muzzle flashes, explosions)
        vec3 darkC = c * 0.06 + max(c - 0.72, 0.0) * 2.8;
        c = mix(c, darkC, dark);
        // night-vision goggles: amplified green phosphor, grain, scanlines, binocular vignette
        if (nv > 0.0) {
            float l = L * 1.5 + 0.05;
            l += (hash(px) - 0.5) * 0.24;
            l *= 0.82 + 0.18 * mod(px.y, 2.0);
            vec2 q = vUv * 2.0 - 1.0; q.x *= res.x / res.y;
            float tube = min(length(q - vec2(-0.42, 0.0)), length(q + vec2(-0.42, 0.0)));
            l *= smoothstep(1.02, 0.78, tube);
            l += flare;
            vec3 g = vec3(0.22, 1.0, 0.32) * l + vec3(0.7, 1.0, 0.7) * max(l - 0.9, 0.0) * 1.5;
            c = mix(c, g, nv);
        }
        float levels = pow(2.0, bits) - 1.0;
        c += bayer(px) * dither / levels;
        c = floor(c * levels + 0.5) / levels;
        gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`;

export class PsxPost {
    constructor(renderer) {
        this.renderer = renderer;
        this.enabled = true;
        this.rt = new THREE.WebGLRenderTarget(4, 4, {
            minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true,
            type: THREE.HalfFloatType,
        });
        this.u = {
            tex: { value: this.rt.texture }, res: { value: new THREE.Vector2() }, bits: { value: 5 }, dither: { value: 1 },
            dark: { value: 0 }, nv: { value: 0 }, flare: { value: 0 }, time: { value: 0 },
        };
        this.mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: BLIT_VS, fragmentShader: BLIT_FS, depthTest: false, depthWrite: false });
        this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
        this.quad.frustumCulled = false;
        this.scene = new THREE.Scene(); this.scene.add(this.quad);
        this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    }
    resize() {
        // PSX on: 240-line target. PSX off: full-res target (still used for darkness / night vision)
        const h = this.enabled ? PSX.lines : innerHeight, w = Math.round(h * innerWidth / innerHeight);
        this.rt.setSize(w, h);
        this.u.res.value.set(w, h);
        this.u.bits.value = this.enabled ? 5 : 8;
        this.u.dither.value = this.enabled ? 1 : 0;
    }
    setEnabled(on) { this.enabled = on; this.resize(); }
    // run draw() into the target, then post-process to screen
    render(draw) {
        const r = this.renderer, u = this.u;
        if (!this.enabled && u.dark.value <= 0.001 && u.nv.value <= 0.001) { r.setRenderTarget(null); draw(); return; }
        r.setRenderTarget(this.rt);
        draw();
        r.setRenderTarget(null);
        r.render(this.scene, this.cam);
    }
}
