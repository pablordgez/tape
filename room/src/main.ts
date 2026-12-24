import './style.css'
import { ticker } from './core/motion'
import { Lighting } from './world/lighting'
import { Room } from './world/room'
import { Stage } from './world/stage'
import { pending } from './world/textures'
import { Window } from './world/window'
import { VIEWS } from './world/views'

async function boot() {
  const [room, light] = await Promise.all([Room.load(), fetch('models/light.json').then((r) => r.json())])
  const lighting = new Lighting(light)
  const stage = new Stage(document.querySelector('#room')!, lighting)
  const win = new Window(lighting)
  stage.scene.add(room.root, win.group)
  await Promise.all(pending)
  stage.rig.go(VIEWS.room, true)
  const fit = () => stage.resize(innerWidth, innerHeight)
  addEventListener('resize', fit)
  fit()
  addEventListener('pointermove', (e) => stage.rig.pointer((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2))
  let last = performance.now()
  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    ticker.tick(dt)
    lighting.update(dt)
    win.update(dt, ticker.time)
    stage.render(dt, ticker.time)
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  Object.assign(window, { __tape: { stage, lighting, room, win, VIEWS, ticker } })
}
void boot()
