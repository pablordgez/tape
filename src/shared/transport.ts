import type { TapeDspSettings } from './audio'

export type NativeTransportPhase = 'empty' | 'ready' | 'playing' | 'paused' | 'stopped' | 'ended'

export interface NativeAnalysisFrame {
  waveform: number[]
  leftWaveform: number[]
  rightWaveform: number[]
  spectrum: number[]
  leftRms: number
  rightRms: number
  leftPeak: number
  rightPeak: number
  stereoPhase: number
}

export interface NativeTransportStatus {
  phase: NativeTransportPhase
  currentTrackId?: string
  currentIndex: number
  positionMs: number
  durationMs: number
  queueEndedSequence: number
  outputDeviceId: string
  volume: number
  balance: number
  analysis: NativeAnalysisFrame
}

export interface NativeOutputDevice {
  id: string
  label: string
  isDefault: boolean
}

export interface NativeTransportTrackInput {
  id: string
  dsp?: TapeDspSettings
}
