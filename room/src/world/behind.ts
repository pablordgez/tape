import { BackSide, Color, Mesh, MeshBasicMaterial, PlaneGeometry, BoxGeometry, Group, ShaderMaterial } from 'three'
import type { Lighting } from './lighting'

/** La mitad del cuarto que nunca se ve, solo para los reflejos: paredes, la otra ventana y una lámpara de pie. */
export class Behind {
  readonly group = new Group()
  private walls = new MeshBasicMaterial({ side: BackSide })
  private pane = new ShaderMaterial({
    uniforms: { c: { value: new Color() }, k: { value: 0 } },
    vertexShader: 'varying vec2 u; void main(){u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform vec3 c; uniform float k; varying vec2 u; void main(){ float s=step(.3,fract(u.y*14.)); s*=step(.03,abs(u.x-.5)); gl_FragColor=vec4(c*k*s,1.); }'
  })
  private bulb = new MeshBasicMaterial()
  private soft = new MeshBasicMaterial()

  constructor(private light: Lighting) {
    const box = new Mesh(new BoxGeometry(35, 25, 50), this.walls)
    box.position.set(1.5, 5, 0)
    const pane = new Mesh(new PlaneGeometry(9, 11), this.pane)
    pane.position.set(12, 9, 24); pane.rotation.y = Math.PI
    const bulb = new Mesh(new PlaneGeometry(3.4, 4), this.bulb)
    bulb.position.set(-10, 8, 20); bulb.lookAt(0, 2, 0)
    const soft = new Mesh(new PlaneGeometry(18, 9), this.soft)
    soft.position.set(1, 17, 11); soft.rotation.x = Math.PI / 2
    this.group.add(box, pane, bulb, soft)
    this.group.visible = false
  }

  /** Se llama justo antes de capturar los reflejos. */
  sync() {
    const l = this.light, d = l.day
    const warm = new Color(1, 0.72, 0.46)
    const fill = warm.clone().multiplyScalar(0.10 + l.ambient.value * 0.55).add(d.sky.clone().multiplyScalar(d.si * 0.16)).add(new Color(1, 0.7, 0.45).multiplyScalar(l.lamp.value * 0.07 + l.rack.value * 0.05))
    this.walls.color.copy(fill)
    const u = this.pane.uniforms
    u.c.value.copy(d.sun).lerp(d.sky, 0.5)
    u.k.value = (d.ui * 5 + d.si * 3) * (1 - l.blinds.value * 0.6)
    this.bulb.color.copy(warm).multiplyScalar(1.2 + l.ambient.value * 9)
    this.soft.color.copy(warm).multiplyScalar(l.ambient.value * 2.4)
  }
}
