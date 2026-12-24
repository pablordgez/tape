/** Mensajes entre el cuarto, el hilo decodificador y el cabezal. */
export interface Seg { track: string; url: string; start: number; end: number }

/** Segundos por trozo de PCM. */
export const CHUNK = 0.5

export interface PcmChunk { seg: number; idx: number; rate: number; l: Float32Array; r: Float32Array }

/** cuarto → cabezal */
export type HeadCommand =
  | { t: 'port'; port: MessagePort }
  | { t: 'load'; gen: number; segs: Seg[]; length: number; pos: number }
  | { t: 'unload' }
  | { t: 'motor'; speed: number; tau: number; audible: boolean }
  | { t: 'wind'; to: number; time: number }
  | { t: 'pos'; pos: number }
  | { t: 'tape'; on: boolean; type: 1 | 2 | 4; hiss: number; wow: number; sat: number }

/** cabezal → cuarto */
export type HeadEvent =
  | { t: 'tick'; pos: number; speed: number; l: number; r: number; pl: number; pr: number; starving: boolean }
  | { t: 'arrived' }
  | { t: 'end'; which: 'start' | 'end' }

/** cabezal ↔ decodificador */
export type FeedRequest = { t: 'load'; gen: number; segs: Seg[] } | { t: 'want'; gen: number; pos: number; dir: number; speed: number } | { t: 'unload' }
export type FeedReply = { t: 'pcm'; gen: number; c: PcmChunk } | { t: 'drop'; gen: number; keys: number[] }
export const keyOf = (seg: number, idx: number) => seg * 100000 + idx
