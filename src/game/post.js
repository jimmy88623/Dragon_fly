import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { U } from '../core/shared.js';

/** 後製：泛光、體積光、速度徑向模糊、調色、暗角 */
export class Post {
  constructor(renderer, scene, camera, q) {
    this.r = renderer; this.scene = scene; this.camera = camera;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92;
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: q.touch ? 2 : 4 });
    this.c = new EffectComposer(renderer, rt);
    this.c.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.55, 1.0); this.c.addPass(this.bloom);
    this.fin = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uSunS: { value: new THREE.Vector3() }, uSpeed: { value: 0 }, uAsp: { value: 1 }, uFlash: { value: 0 }, uTint: { value: new THREE.Color(1, 0.8, 0.55) } },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 uSunS,uTint; uniform float uSpeed,uAsp,uFlash; varying vec2 vUv;
        void main(){
          vec2 c=vUv-0.5; float r=length(c*vec2(uAsp,1.0)/max(uAsp,1.0))*2.0;
          vec3 col=texture2D(tDiffuse,vUv).rgb;
          float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
          if(uSpeed>0.01){ vec3 s=col; float k=uSpeed*0.055*smoothstep(0.35,1.1,r); for(int i=1;i<6;i++) s+=texture2D(tDiffuse,vUv-c*k*(float(i)+j)/5.0).rgb; col=s/6.0; }
          if(uSunS.z>0.0){ vec2 d=(uSunS.xy-vUv)/${q.touch ? '12.0' : '24.0'}; vec2 p=vUv+d*j; float a=0.0,w=1.0; for(int i=0;i<${q.touch ? 12 : 24};i++){ vec3 s=texture2D(tDiffuse,p).rgb; a+=max(min(dot(s,vec3(0.33)),5.0)-1.25,0.0)*w; w*=0.94; p+=d; } col+=uTint*a*uSunS.z*0.0075; }
          float l=dot(col,vec3(0.2126,0.7152,0.0722)); col=mix(vec3(l),col,1.2);
          col*=1.0-0.34*smoothstep(0.55,1.45,r); col+=uFlash*vec3(1.0,0.75,0.4);
          gl_FragColor=vec4(max(col,0.0),1.0); }` });
    this.c.addPass(this.fin); this.c.addPass(new OutputPass());
    this.v = new THREE.Vector3(); this.f = new THREE.Vector3();
  }
  size(w, h, dpr) { this.r.setPixelRatio(dpr); this.r.setSize(w, h); this.c.setPixelRatio(dpr); this.c.setSize(w, h); this.bloom.setSize((w * dpr) / 2, (h * dpr) / 2); this.fin.uniforms.uAsp.value = w / h; }
  render(speed, flash) {
    const u = this.fin.uniforms; u.uSpeed.value = speed; u.uFlash.value = flash * 0.45;
    this.camera.getWorldDirection(this.f); const f = this.f.dot(U.uSun.value);
    this.v.copy(this.camera.position).addScaledVector(U.uSun.value, 1000).project(this.camera);
    u.uSunS.value.set(this.v.x * 0.5 + 0.5, this.v.y * 0.5 + 0.5, f > 0 ? THREE.MathUtils.smoothstep(f, 0.35, 0.8) * (1 - U.uNight.value * 0.7) : 0);
    this.c.render();
  }
}
