import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { U } from '../core/shared.js';

const VS = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`;
const DEPTH = `uniform sampler2D tDepth; uniform mat4 uInv; uniform vec2 uNF; float lin(float d){ return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)); } vec3 vpos(vec2 uv){ float d=texture2D(tDepth,uv).r; vec4 p=uInv*vec4(uv*2.0-1.0,d*2.0-1.0,1.0); return p.xyz/p.w; }`;
/** 螢幕空間環境遮蔽：由深度重建位置與法線，半解析度取樣後模糊 */
class AOPass extends Pass {
  constructor(camera, n) {
    super(); this.camera = camera; this.half = new THREE.WebGLRenderTarget(4, 4, { format: THREE.RedFormat, depthBuffer: false });
    this.u = { tDepth: { value: null }, uInv: { value: new THREE.Matrix4() }, uProj: { value: new THREE.Matrix4() }, uNF: { value: new THREE.Vector2() }, uPx: { value: new THREE.Vector2() }, tAO: { value: this.half.texture }, tDiffuse: { value: null } };
    this.ao = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: this.u, vertexShader: VS, fragmentShader: `${DEPTH} uniform mat4 uProj; uniform vec2 uPx; varying vec2 vUv;
      void main(){ float d0=texture2D(tDepth,vUv).r; if(d0>0.99999){ gl_FragColor=vec4(1.0); return; } vec3 p=vpos(vUv); float dist=-p.z; if(dist>320.0){ gl_FragColor=vec4(1.0); return; }
        vec3 a=vpos(vUv+vec2(uPx.x,0.0))-p, b=p-vpos(vUv-vec2(uPx.x,0.0)), c=vpos(vUv+vec2(0.0,uPx.y))-p, e=p-vpos(vUv-vec2(0.0,uPx.y)); vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b, abs(c.z)<abs(e.z)?c:e));
        float R=clamp(dist*0.07,0.3,5.0), j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715))))*6.2832, o=0.0; float sr=R*uProj[1][1]/dist*0.5;
        for(int i=0;i<${n};i++){ float f=(float(i)+0.5)/${n}.0, an=j+float(i)*2.39996; vec2 uv=vUv+vec2(cos(an)*uProj[0][0]/uProj[1][1],sin(an))*sr*sqrt(f); vec3 v=vpos(uv)-p; float l=length(v)+1e-4; o+=max(dot(n,v)/l-0.12,0.0)*smoothstep(R*1.6,R*0.35,l); }
        gl_FragColor=vec4(vec3(pow(clamp(1.0-o/${n}.0*1.75,0.0,1.0),1.35)),1.0); }` }));
    this.mix = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: this.u, vertexShader: VS, fragmentShader: `${DEPTH} uniform sampler2D tAO,tDiffuse; uniform vec2 uPx; varying vec2 vUv;
      void main(){ vec4 c=texture2D(tDiffuse,vUv); float z=lin(texture2D(tDepth,vUv).r), s=0.0, w=0.0; for(int y=-2;y<2;y++) for(int x=-2;x<2;x++){ vec2 q=vUv+(vec2(float(x),float(y))+0.5)*uPx*2.0; float k=exp(-abs(lin(texture2D(tDepth,q).r)-z)*3.0/(0.3+z*0.02)); s+=texture2D(tAO,q).r*k; w+=k; }
        float ao=w>0.01?s/w:1.0; ao=mix(ao,1.0,smoothstep(140.0,320.0,z)); float l=dot(c.rgb,vec3(0.33)); gl_FragColor=vec4(c.rgb*mix(ao,1.0,smoothstep(1.2,3.0,l)),c.a); }` }));
  }
  setSize(w, h) { this.half.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1)); this.u.uPx.value.set(1 / w, 1 / h); }
  render(r, write, read) { const u = this.u, c = this.camera; u.tDepth.value = read.depthTexture; u.tDiffuse.value = read.texture; u.uInv.value.copy(c.projectionMatrixInverse); u.uProj.value.copy(c.projectionMatrix); u.uNF.value.set(c.near, c.far); r.setRenderTarget(this.half); this.ao.render(r); r.setRenderTarget(this.renderToScreen ? null : write); this.mix.render(r); }
}

/** 後製：環境遮蔽、泛光、體積光、速度模糊、底片調色、暗角 */
export class Post {
  constructor(renderer, scene, camera, q) {
    this.r = renderer; this.scene = scene; this.camera = camera; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.96;
    this.c = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: q.touch ? 2 : 4 })); for (const t of [this.c.renderTarget1, this.c.renderTarget2]) { t.depthTexture = new THREE.DepthTexture(4, 4); t.depthTexture.type = THREE.UnsignedIntType; }
    this.c.addPass(new RenderPass(scene, camera)); if (q.tier !== 'low') this.c.addPass((this.ao = new AOPass(camera, q.tier === 'high' ? 14 : 8)));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.2, 0.5, 1.15); this.c.addPass(this.bloom);
    const G = q.touch ? 12 : 24;
    this.fin = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uSunS: { value: new THREE.Vector3() }, uSpeed: { value: 0 }, uAsp: { value: 1 }, uFlash: { value: 0 }, uTint: { value: new THREE.Color(1, 0.8, 0.55) } },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 uSunS,uTint; uniform float uSpeed,uAsp,uFlash; varying vec2 vUv;
        void main(){ vec2 c=vUv-0.5; float r=length(c*vec2(uAsp,1.0)/max(uAsp,1.0))*2.0; vec3 col=texture2D(tDiffuse,vUv).rgb; float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
          if(uSpeed>0.01){ vec3 s=col; float k=uSpeed*0.05*smoothstep(0.35,1.1,r); for(int i=1;i<6;i++) s+=texture2D(tDiffuse,vUv-c*k*(float(i)+j)/5.0).rgb; col=s/6.0; }
          if(uSunS.z>0.0){ vec2 d=(uSunS.xy-vUv)/${G}.0; vec2 p=vUv+d*j; float a=0.0,w=1.0; for(int i=0;i<${G};i++){ vec3 s=texture2D(tDiffuse,p).rgb; a+=max(min(dot(s,vec3(0.33)),5.0)-1.35,0.0)*w; w*=0.94; p+=d; } col+=uTint*a*uSunS.z*0.0055; }
          float l=dot(col,vec3(0.2126,0.7152,0.0722)); col=mix(vec3(l),col,1.04);
          // 底片曲線：暗部偏冷、亮部偏暖，中間調略壓
          col*=mix(vec3(0.94,0.985,1.06),vec3(1.03,1.0,0.94),smoothstep(0.02,0.6,l)); col=pow(max(col,0.0),vec3(1.02));
          col*=1.0-0.26*smoothstep(0.55,1.45,r); col+=uFlash*vec3(1.0,0.75,0.4); col*=0.985+0.03*j; gl_FragColor=vec4(max(col,0.0),1.0); }` });
    this.c.addPass(this.fin); this.c.addPass(new OutputPass()); this.v = new THREE.Vector3(); this.f = new THREE.Vector3();
  }
  size(w, h, dpr) { this.r.setPixelRatio(dpr); this.r.setSize(w, h); this.c.setPixelRatio(dpr); this.c.setSize(w, h); this.bloom.setSize((w * dpr) / 2, (h * dpr) / 2); this.fin.uniforms.uAsp.value = w / h; }
  render(speed, flash) {
    const u = this.fin.uniforms; u.uSpeed.value = speed; u.uFlash.value = flash * 0.35; this.camera.getWorldDirection(this.f); const f = this.f.dot(U.uSun.value);
    this.v.copy(this.camera.position).addScaledVector(U.uSun.value, 1000).project(this.camera); u.uSunS.value.set(this.v.x * 0.5 + 0.5, this.v.y * 0.5 + 0.5, f > 0 ? THREE.MathUtils.smoothstep(f, 0.35, 0.8) * (1 - U.uNight.value * 0.7) : 0); this.c.render();
  }
}
