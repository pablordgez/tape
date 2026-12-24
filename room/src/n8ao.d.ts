declare module 'n8ao' {
  import { Pass } from 'postprocessing'
  import { Camera, Scene } from 'three'
  export class N8AOPostPass extends Pass {
    constructor(scene: Scene, camera: Camera, w?: number, h?: number)
    configuration: Record<string, unknown>
    setQualityMode(q: string): void
  }
}
