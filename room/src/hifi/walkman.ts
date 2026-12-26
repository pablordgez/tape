/** El reproductor de bolsillo. Descansa en el tablero y viene a la mano cuando se usa. */
import { CanvasTexture, Group, Matrix4, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3, MeshBasicMaterial } from 'three'
import { Body } from '../core/body'
import type { Hands } from '../core/hands'
import { Spring } from '../core/motion'
import type { Engine } from '../audio/engine'
import { FONTS } from '../tape/look'
import type { CameraRig } from '../world/camera'
import { clearPlastic } from '../world/materials'
import type { Room } from '../world/room'
import { canvas } from '../world/textures'
import type { Place } from '../world/views'
import type { Player } from './player'

const KEYS = ['play', 'stop', 'rew', 'ff', 'eject'] as const
const REST = { p: new Vector3(2.38, 0.185, 1.95), q: new Quaternion().setFromRotationMatrix(new Matrix4().makeRotationY(0.22).multiply(new Matrix4().makeRotationX(-Math.PI / 2))) }

export class Walkman {
  readonly root = new Group()
  readonly body: Body
  readonly door = new Spring(0, 1.8, 0.6)
  readonly seat = new Object3D()
  private keys = new Map<string, { o: Object3D; s: Spring; x: number }>()
  readonly pressed = new Set<string>()
  held = false
  private led: MeshStandardMaterial

  constructor(private room: Room, private player: Player, private engine: Engine, private rig: CameraRig) {
    const w = room.get('walkman')
    this.root.add(w)
    w.position.set(0, 0, 0)
    this.body = new Body(this.root)
    this.body.place(REST.p, REST.q)
    this.body.feel(1.5, 0.9)
    this.seat.position.set(-0.07, 0.10, -0.012)
    this.seat.rotation.z = -Math.PI / 2
    w.add(this.seat)
    const g = room.mesh('wm_doorglass')
    g.material = clearPlastic({ opacity: 0.14, color: 0x5b6a72, roughness: 0.06 }) as unknown as MeshStandardMaterial
    g.renderOrder = 6
    for (const k of KEYS) { const o = room.get('wm_' + k); this.keys.set(k, { o, s: new Spring(0, 7, 0.6), x: o.position.x }) }
    this.led = (room.mesh('wm_led').material as MeshStandardMaterial).clone()
    room.mesh('wm_led').material = this.led
    // rótulos del frontal
    const [c, q] = canvas(900, 210)
    q.fillStyle = '#23252b'; (q as any).fontStretch = 'extra-expanded'; q.font = `850 74px ${FONTS.archivo.css}`; q.textBaseline = 'middle'; q.fillText('TAPE', 120, 78)
    ;(q as any).fontStretch = 'normal'; q.font = `600 34px ${FONTS.archivo.css}`; q.fillText('WM-7  PERSONAL STEREO', 120, 146); q.fillText('VOL', 540, 60)
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8
    const m = new Mesh(new PlaneGeometry(0.88, 0.205), new MeshBasicMaterial({ map: t, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }))
    m.position.set(0, -0.565, 0.1362)
    w.add(m)
  }

  bind(hands: Hands, place: () => Place, go: (p: Place) => void, foley: Engine['foley'], t: (k: string) => string, key: (k: string, phase: 'down' | 'up') => void) {
    const near = () => place() === 'walkman'
    hands.add({ on: [this.root, this.room.get('headphones')], when: () => !near() && place() !== 'bench' && place() !== 'tv', label: () => t(this.loose() ? 'door.put' : 'go.walkman'), hover: (o) => o && foley.play('tick', 0.4), up: (_g, tap) => { if (tap) { foley.play('handle'); if (!this.give()) go('walkman') } } })
    for (const k of KEYS) hands.add({ on: this.keys.get(k)!.o, when: near, priority: 3, label: () => t('key.' + k), down: () => { this.pressed.add(k); foley.play('wmKey'); key(k, 'down') }, up: () => { this.pressed.delete(k); key(k, 'up') } })
    let from = { x: 0, y: 0 }
    hands.add({ on: this.root, when: near, cursor: 'grab', label: () => (this.loose() ? t('door.put') : null), up: (_g, tap) => { if (tap) this.give() }, down: () => { from = { ...this.turn } }, drag: (g) => { this.turn.x = from.x + g.tx * 0.006; this.turn.y = Math.max(-0.9, Math.min(0.9, from.y + g.ty * 0.005)) }, double: () => { this.turn = { x: 0, y: 0 } } })
  }
  private turn = { x: 0, y: 0 }
  /** Si hay un casete en la mano, y cómo meterlo aquí. */
  loose = () => false
  give = () => false

  hold(on: boolean) {
    if (on === this.held) return
    this.held = on
    if (on) {
      const e = new Quaternion(), a = new Vector3()
      this.turn = { x: -0.18, y: -0.12 }
      this.body.chase((p, q) => {
        this.rig.hand(p, 0.22, 0.02, 3.6)
        q.copy(this.rig.quaternion).multiply(e.setFromAxisAngle(a.set(0, 1, 0), this.turn.x)).multiply(e.setFromAxisAngle(a.set(1, 0, 0), this.turn.y))
      })
    } else void this.body.to(REST.p, REST.q)
  }

  update(dt: number, hub: { l: number; r: number } | null) {
    const p = this.player, on = p.active === 'W', m = p.motion
    this.body.step(dt)
    this.room.get('wm_door').rotation.y = -Math.max(0, this.door.step(dt)) * 1.75
    for (const [k, s] of this.keys) {
      s.s.target = this.pressed.has(k) ? 1 : on && ((k === 'play' && ['play', 'pause', 'cue', 'review'].includes(m)) || (k === 'ff' && (m === 'ff' || m === 'cue')) || (k === 'rew' && (m === 'rew' || m === 'review'))) ? 0.7 : 0
      s.o.position.x = s.x - Math.max(-0.1, s.s.step(dt)) * 0.035
    }
    const run = on && m !== 'stop'
    this.led.emissive.set(0xff2a12); this.led.emissiveIntensity = run ? 3 : 0
    if (hub) { this.room.get('wm_spindleL').rotation.z = hub.l; this.room.get('wm_spindleR').rotation.z = hub.r }
  }
  openDoor() { this.door.target = 1; this.player.bays.W.open = true; this.engine.foley.play('doorOpen', 0.7, 1.22) }
  closeDoor() { if (!this.door.target) return; this.door.target = 0; this.player.bays.W.open = false; this.engine.foley.play('doorClose', 0.7, 1.2) }
}
