import * as THREE from 'three';
import { EffectComposer } from './EffectComposer.js';
import { RenderPass } from './RenderPass.js';
import { UnrealBloomPass } from './UnrealBloomPass.js';
import { ShaderPass } from './ShaderPass.js';
import { OutputPass } from './OutputPass.js';

const HorrorShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uFear: { value: 0 },
    uDamage: { value: 0 },
    uGlitch: { value: 0 },
    uTint: { value: new THREE.Vector3(1.02, 1.0, 0.88) },
    uTexelSize: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    uSharpen: { value: 0 },
    uVignette: { value: 0.52 },
    uGrain: { value: 0.045 },
    uContrast: { value: 1.08 }
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uFear;
    uniform float uDamage;
    uniform float uGlitch;
    uniform vec3 uTint;
    uniform vec2 uTexelSize;
    uniform float uSharpen;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uContrast;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 uv = vUv;

      // Subtle VHS/interference horizontal glitch slices (gentle outside grab_eat so silhouettes stay crisp!)
      if (uGlitch > 0.14) {
        float slice = floor(uv.y * 42.0 + uTime * 10.0);
        float rnd = rand(vec2(slice, floor(uTime * 18.0)));
        float amp = uGlitch > 0.62 ? 0.068 : 0.016;
        if (rnd > (uGlitch > 0.62 ? 0.76 : 0.86)) {
          uv.x += (rnd - 0.90) * amp * uGlitch;
        }
      }

      // Chromatic aberration scales with fear, damage & glitch
      vec2 center = uv - 0.5;
      float dist = length(center);
      float ca = (0.0008 + uFear * 0.0042 + uDamage * 0.007 + uGlitch * 0.008) * dist * 2.0;

      float r = texture2D(tDiffuse, uv + center * ca).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, uv - center * ca).b;
      vec3 col = vec3(r, g, b);

      // Lightweight CAS-inspired sharpening: cross taps estimate local detail
      // and attenuate sharpening at high-contrast edges to limit halos.
      if (uSharpen > 0.001) {
        vec3 n0 = texture2D(tDiffuse, uv + vec2(uTexelSize.x, 0.0)).rgb;
        vec3 n1 = texture2D(tDiffuse, uv - vec2(uTexelSize.x, 0.0)).rgb;
        vec3 n2 = texture2D(tDiffuse, uv + vec2(0.0, uTexelSize.y)).rgb;
        vec3 n3 = texture2D(tDiffuse, uv - vec2(0.0, uTexelSize.y)).rgb;
        vec3 nAvg = (n0 + n1 + n2 + n3) * 0.25;
        float centerLuma = dot(col, vec3(0.299, 0.587, 0.114));
        float loLuma = min(centerLuma, min(min(dot(n0, vec3(0.299, 0.587, 0.114)), dot(n1, vec3(0.299, 0.587, 0.114))), min(dot(n2, vec3(0.299, 0.587, 0.114)), dot(n3, vec3(0.299, 0.587, 0.114)))));
        float hiLuma = max(centerLuma, max(max(dot(n0, vec3(0.299, 0.587, 0.114)), dot(n1, vec3(0.299, 0.587, 0.114))), max(dot(n2, vec3(0.299, 0.587, 0.114)), dot(n3, vec3(0.299, 0.587, 0.114)))));
        float adaptive = clamp(1.0 - (hiLuma - loLuma) * 2.0, 0.25, 1.0);
        vec3 loColor = min(col, min(min(n0, n1), min(n2, n3)));
        vec3 hiColor = max(col, max(max(n0, n1), max(n2, n3)));
        col = clamp(col + (col - nAvg) * (uSharpen * 0.5 * adaptive), loColor, hiColor);
      }

      // Subtle scanlines
      float scan = 1.0 - (sin(uv.y * 920.0 + uTime * 10.0) * 0.018);
      col *= scan;

      // Stage color grading + contrast
      col *= uTint;
      col = (col - 0.5) * uContrast + 0.5;
      col = max(col, vec3(0.0));

      // Film / camera grain
      float grain = (rand(uv + fract(uTime * 1.37)) - 0.5) * (uGrain + uFear * 0.055);
      col += grain;

      // Vignette + intense crimson attack pulse (double heartbeat + impulse wash)
      float beat = pow(max(0.0, sin(uTime * 11.2)), 4.0) + 0.55 * pow(max(0.0, sin(uTime * 11.2 - 0.95)), 6.0);
      float dangerVig = clamp(uDamage * (0.45 + beat * 0.35) + max(0.0, uFear - 0.35) * 0.32 * (0.5 + beat * 0.5), 0.0, 1.0);
      float vig = smoothstep(0.92 - dangerVig * 0.24, 0.22 - dangerVig * 0.06, dist * (1.1 + uVignette * 0.55));
      vec3 edgeColor = mix(vec3(0.0), vec3(0.76, 0.03, 0.04), clamp(dangerVig * 1.15, 0.0, 1.0));
      col = mix(edgeColor, col, clamp(vig, 0.0, 1.0));
      // Subtle crimson flash across whole frame on attack/bite impact
      col = mix(col, vec3(0.82, 0.05, 0.06), clamp(uDamage * (0.20 + beat * 0.14), 0.0, 0.36));

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `
};

export class PostFX {
  constructor(renderer, scene, camera, width, height) {
    this.renderer = renderer;
    this.composer = new EffectComposer(renderer);
    this.renderPass = new RenderPass(scene, camera);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.16, 0.42, 1.18);
    this.horrorPass = new ShaderPass(HorrorShader);
    this.outputPass = new OutputPass();
    this.visualOptions = {};
    this.horrorPass.uniforms.uTexelSize.value.set(1 / Math.max(1, width), 1 / Math.max(1, height));

    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.horrorPass);
    this.composer.addPass(this.outputPass);

    this.enabled = true;
    this.glitchAmount = 0;
  }

  setSceneCamera(scene, camera) {
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
  }

  setQuality(quality) {
    if (quality === 'low') {
      this.enabled = false;
      this.bloomPass.enabled = false;
    } else if (quality === 'medium') {
      this.enabled = true;
      this.bloomPass.enabled = false;
      this.horrorPass.uniforms.uGrain.value = 0.03;
    } else if (quality === 'high') {
      this.enabled = true;
      this.bloomPass.enabled = true;
      this.bloomPass.strength = 0.16;
      this.horrorPass.uniforms.uGrain.value = 0.042;
    } else {
      this.enabled = true;
      this.bloomPass.enabled = true;
      this.bloomPass.strength = 0.22;
      this.horrorPass.uniforms.uGrain.value = 0.048;
    }
    this._applyVisualOverrides();
  }

  setStageMood(stageNum) {
    const u = this.horrorPass.uniforms;
    if (stageNum === 2) {
      u.uTint.value.set(0.86, 1.01, 1.05); // cold poolrooms teal
      u.uContrast.value = 1.08;
      u.uVignette.value = 0.48;
    } else if (stageNum === 3) {
      u.uTint.value.set(1.06, 0.90, 0.88); // grim rusty bunker
      u.uContrast.value = 1.15;
      u.uVignette.value = 0.65;
    } else if (stageNum === 0) {
      u.uTint.value.set(1.02, 0.96, 0.88); // cinematic menu
      u.uContrast.value = 1.1;
      u.uVignette.value = 0.58;
    } else {
      u.uTint.value.set(1.04, 1.0, 0.82); // sickly backrooms yellow
      u.uContrast.value = 1.1;
      u.uVignette.value = 0.52;
    }
    this._applyVisualOverrides();
  }

  /**
   * Ajusta efeitos visuais em escala normalizada [0, 1]. Opções omitidas
   * mantêm os valores atuais; contraste .5 é neutro. `sharpen` usa CAS-like
   * não neural. Ex.: setVisualOptions({ sharpen: 0.2, bloom: 0.4 }).
   */
  setVisualOptions(options = {}) {
    if (!options || typeof options !== 'object') return;
    const keys = ['sharpen', 'bloom', 'contrast', 'grain', 'vignette'];
    for (const key of keys) {
      const value = options[key];
      if (typeof value === 'number' && Number.isFinite(value)) {
        this.visualOptions[key] = THREE.MathUtils.clamp(value, 0, 1);
      }
    }
    this._applyVisualOverrides();
  }

  _applyVisualOverrides() {
    const opts = this.visualOptions;
    const u = this.horrorPass.uniforms;
    if (opts.sharpen !== undefined) u.uSharpen.value = opts.sharpen * 0.8;
    if (opts.bloom !== undefined) this.bloomPass.strength = opts.bloom * 0.8;
    if (opts.contrast !== undefined) u.uContrast.value = 1.0 + (opts.contrast - 0.5) * 0.5;
    if (opts.grain !== undefined) u.uGrain.value = opts.grain * 0.09;
    if (opts.vignette !== undefined) u.uVignette.value = opts.vignette;
  }

  triggerGlitch(strength = 0.85) {
    this.glitchAmount = Math.max(this.glitchAmount, strength);
  }

  resize(width, height) {
    const pixelRatio = this.renderer.getPixelRatio();
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.horrorPass.uniforms.uTexelSize.value.set(1 / Math.max(1, width * pixelRatio), 1 / Math.max(1, height * pixelRatio));
  }

  render(dt, time, fear = 0, damage = 0) {
    const safeDt = Number.isFinite(dt) ? dt : 0.016;
    const safeTime = Number.isFinite(time) ? time : 0;
    this.glitchAmount = Math.max(0, this.glitchAmount - safeDt * 1.9);
    const u = this.horrorPass.uniforms;
    u.uTime.value = safeTime;
    u.uFear.value = fear;
    u.uDamage.value = damage;
    u.uGlitch.value = this.glitchAmount;

    if (this.enabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.renderPass.scene, this.renderPass.camera);
    }
  }
}
