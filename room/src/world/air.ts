/** El aire del cuarto: polvo que flota en el rayo de sol, vapor del café y lluvia en el cristal. */
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Group, Mesh, PlaneGeometry, Points, ShaderMaterial } from 'three'
import type { Lighting } from './lighting'

const NOISE = 'float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);} '

export class Air {
  readonly group = new Group()
  private dust: ShaderMaterial
  private steam: ShaderMaterial
  private glass: ShaderMaterial
  private pane: Mesh
  rain = 0
  private wet = 0

  constructor(private light: Lighting) {
    const N = 420, p = new Float32Array(N * 3), s = new Float32Array(N)
    for (let i = 0; i < N; i++) { p.set([-13 + Math.random() * 25, Math.random() * 11, -1.6 + Math.random() * 11], i * 3); s[i] = Math.random() }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(p, 3)); g.setAttribute('s', new BufferAttribute(s, 1))
    this.dust = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { t: { value: 0 }, c: { value: new Color() }, k: { value: 0 }, px: { value: 1000 } },
      vertexShader: /* glsl */ `attribute float s; uniform float t, px; varying float a;
        void main(){ vec3 q=position; q.x+=sin(t*.07+s*40.)*1.1; q.y=mod(q.y+t*(.03+.05*s)+sin(t*.2+s*20.)*.2,11.); q.z+=cos(t*.06+s*31.)*.9;
          vec4 m=viewMatrix*vec4(q,1.); gl_Position=projectionMatrix*m; gl_PointSize=clamp(px*(.010+.016*s)/-m.z,1.,9.);
          // solo brilla dentro del haz que entra por la otra ventana
          float d=q.y-(q.z*.33+4.2+q.x*.02); a=(.35+.65*sin(t*.8+s*60.)*sin(t*.31+s*17.))*smoothstep(5.2,1.,abs(d))*smoothstep(1.2,3.,-m.z); }`,
      fragmentShader: 'uniform vec3 c; uniform float k; varying float a; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(c*k*max(a,0.)*smoothstep(.5,.0,d),1.); }'
    })
    const pts = new Points(g, this.dust)
    pts.frustumCulled = false
    this.steam = new ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, c: { value: new Color() } },
      vertexShader: 'varying vec2 u; void main(){u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `${NOISE} uniform float t; uniform vec3 c; varying vec2 u; void main(){ vec2 p=u; p.x+=(n(vec2(u.y*2.6-t*.32,3.))-.5)*.55*u.y; float w=mix(.10,.26,u.y); float b=smoothstep(w,.0,abs(p.x-.5)); float f=n(vec2(p.x*5.,u.y*4.-t*.55))*n(vec2(p.x*9.+4.,u.y*7.-t*.8)); gl_FragColor=vec4(c, b*f*smoothstep(.0,.16,u.y)*smoothstep(1.,.35,u.y)*.55); }`
    })
    const st = new Mesh(new PlaneGeometry(0.85, 1.7), this.steam)
    st.position.set(7.35, 1.6, -1.5); st.rotation.y = 0.05
    this.glass = new ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, k: { value: 0 }, c: { value: new Color() }, d: { value: new Color() } },
      vertexShader: 'varying vec2 u; void main(){u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `${NOISE} uniform float t,k; uniform vec3 c,d; varying vec2 u;
        vec3 drops(vec2 p,float s,float v){ p*=s; p.y+=t*v*.25; vec2 id=floor(vec2(p.x,p.y*.5)); float r=h(id); p.y+=t*v*(.4+r)*.35*step(.35,r); id=floor(vec2(p.x,p.y*.5)); r=h(id+7.); vec2 f=vec2(fract(p.x),fract(p.y*.5))-.5; f.y*=2.; f.x+=(r-.5)*.5+.05*sin(p.y*9.+r*20.); float z=.05+.13*r*step(.45,h(id+3.)); float b=smoothstep(z,z*.55,length(f*vec2(1.,.8))); float tr=smoothstep(z*.55,.0,abs(f.x))*step(0.,f.y)*smoothstep(1.,.0,f.y)*step(.6,r)*.35; return vec3(max(b,tr),f/z); }
        void main(){ vec3 a=drops(u,13.,1.),b=drops(u+3.7,24.,.7),e=drops(u+9.1,46.,.25); float m=max(a.x,max(b.x,e.x)); vec2 q=a.x>b.x?a.yz:b.yz; float hi=smoothstep(.2,-.8,q.y)*.9; vec3 col=mix(d,c,clamp(.35+hi-q.y*.4,0.,1.)); float fog=.10*n(u*5.)*k; gl_FragColor=vec4(col, max(m*.72*k, fog)); }`
    })
    this.pane = new Mesh(new PlaneGeometry(5.3, 7.1), this.glass)
    this.pane.position.set(11.4, 6.85, -3.36)
    this.group.add(pts, st, this.pane)
  }

  update(dt: number, t: number, height: number) {
    const d = this.light.day, l = this.light
    this.wet += (this.rain - this.wet) * (1 - Math.exp(-dt * 0.6))
    this.dust.uniforms.t.value = this.steam.uniforms.t.value = this.glass.uniforms.t.value = t
    this.dust.uniforms.px.value = height * 1.7
    this.dust.uniforms.c.value.copy(d.sun)
    this.dust.uniforms.k.value = (0.05 + 0.55 * d.ui) * (1 - 0.7 * l.blinds.value) * (1 - 0.6 * l.hush.value) + 0.05 * l.lamp.value
    this.steam.uniforms.c.value.setRGB(0.5, 0.46, 0.42).multiplyScalar(0.25 + l.lamp.value * 0.8 + d.si * 0.25)
    this.pane.visible = this.wet > 0.01
    this.glass.uniforms.k.value = this.wet
    this.glass.uniforms.c.value.copy(d.horizon).lerp(d.sky, 0.5).multiplyScalar(0.5 + d.si * 0.7)
    this.glass.uniforms.d.value.copy(d.zenith).multiplyScalar(0.35)
  }
}
