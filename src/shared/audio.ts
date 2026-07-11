export type TapeDspType = 'typeI' | 'typeIi' | 'typeIv'

export interface TapeDspSettings {
  tapeType: TapeDspType
  saturation: number
  hiss: number
  wowFlutter: number
  headCharacter: number
  stereoImperfection: number
}

export const DEFAULT_TAPE_DSP: TapeDspSettings = {
  tapeType: 'typeIi',
  saturation: 0.42,
  hiss: 0.22,
  wowFlutter: 0.18,
  headCharacter: 0.3,
  stereoImperfection: 0.16
}
