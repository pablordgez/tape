/** Contrato entre el proceso principal y el cuarto. Tiempos en segundos. */

export interface Track {
  id: string
  title: string
  artist: string
  album: string
  albumArtist: string
  duration: number
  no: number
  disc: number
  codec: string
  sampleRate: number
  bits?: number
  channels: number
  /** El archivo ya no está donde estaba. */
  missing?: boolean
}

export interface Album {
  id: string
  title: string
  artist: string
  year?: number
  genre?: string
  /** URL tape://art/... de la carátula vigente, si hay. */
  art?: string
  /** Colores dominantes de la carátula (#rrggbb), de más a menos presencia. */
  palette?: string[]
  tracks: Track[]
  addedAt: number
  /** Agrupado por carpeta porque las etiquetas no bastaban. */
  loose?: boolean
}

export type TapeLength = 46 | 60 | 74 | 90 | 100 | 110 | 120
export const TAPE_LENGTHS: readonly TapeLength[] = [46, 60, 74, 90, 100, 110, 120]

export interface Mixtape {
  id: string
  title: string
  length: TapeLength
  a: string[]
  b: string[]
  createdAt: number
  updatedAt: number
}

/** Pieza pegada, escrita o dibujada sobre una superficie. Coordenadas en milímetros. */
export type Piece =
  | { id: string; kind: 'ink'; tool: 'marker' | 'pen' | 'chalk'; color: string; size: number; pts: number[] }
  | { id: string; kind: 'sticker'; sheet: string; x: number; y: number; rot: number; scale: number }
  | { id: string; kind: 'photo'; src: string; cut: 'square' | 'round' | 'polaroid'; x: number; y: number; rot: number; scale: number; ratio: number }
  | { id: string; kind: 'dymo'; text: string; color: string; x: number; y: number; rot: number; scale: number }
  | { id: string; kind: 'text'; text: string; font: string; color: string; x: number; y: number; rot: number; scale: number }
  | { id: string; kind: 'washi'; color: string; pattern: number; x: number; y: number; rot: number; scale: number; len: number }

export type Surface = 'card' | 'labelA' | 'labelB'
export type CardStyle = 'auto' | 'art' | 'band' | 'bleed' | 'type' | 'stripes' | 'grid' | 'jp' | 'blank' | 'lines'
export type ShellStyle = 'black' | 'white' | 'smoke' | 'clear' | 'color' | 'glitter' | 'metal'
export type LabelStyle = 'auto' | 'classic' | 'chrome' | 'stripe' | 'print' | 'blank'

export interface Look {
  card: CardStyle
  label: LabelStyle
  shell: ShellStyle
  /** Colores: principal, acento, papel. */
  colors: [string, string, string]
  font: string
  wear: number
  tray: 'clear' | 'black' | 'white' | 'color'
  pieces: Partial<Record<Surface, Piece[]>>
}

/** Dónde quedó bobinada una cinta: las cintas de verdad no se rebobinan solas. */
export interface Wound { side: 'a' | 'b'; pos: number }

export interface TapeState {
  look?: Look
  wound?: Wound
  plays?: number
  lastPlayed?: number
}

export interface Folder { path: string; tracks: number; missing?: boolean }

export interface LibrarySnapshot {
  albums: Album[]
  mixtapes: Mixtape[]
  /** Por id de cinta: aspecto, posición, reproducciones. */
  tapes: Record<string, TapeState>
  folders: Folder[]
  settings: Settings
}

export interface ScanProgress { phase: 'walk' | 'read' | 'done' | 'cancelled'; done: number; total: number; added: number; current?: string }

export interface Settings {
  lang: 'auto' | 'es' | 'en'
  volume: number
  balance: number
  bass: number
  treble: number
  tapeSound: boolean
  tapeType: 1 | 2 | 4
  hiss: number
  wow: number
  saturation: number
  reverse: 'one' | 'both' | 'loop'
  foley: number
  ambience: 'off' | 'rain' | 'night' | 'room'
  ambienceVolume: number
  output: string
  hour: 'auto' | number
  lamp: boolean
  rack: boolean
  ambient: number
  blinds: number
  /** Cuánto está recogida la persiana de la ventana. */
  raise: number
  wall: string
  gear: 'silver' | 'black' | 'champagne'
  quality: 'auto' | 'low' | 'medium' | 'high'
  reducedMotion: 'auto' | 'on' | 'off'
  calmLights: boolean
  bigText: boolean
  ritual: 'full' | 'quick'
  channel: number
  sort: 'artist' | 'title' | 'year' | 'added' | 'color'
  online: boolean
  welcomed: boolean
  /** La cinta de bienvenida sigue en la estantería. */
  welcome: boolean
  keys: Partial<Record<string, string>>
}

export const DEFAULT_SETTINGS: Settings = {
  lang: 'auto', volume: 0.7, balance: 0, bass: 0, treble: 0,
  tapeSound: false, tapeType: 2, hiss: 0.35, wow: 0.3, saturation: 0.4, reverse: 'both',
  foley: 0.7, ambience: 'off', ambienceVolume: 0.35, output: 'default',
  hour: 'auto', lamp: true, rack: true, ambient: 0.35, blinds: 0.15, raise: 0.55, wall: '#2f5c5c', gear: 'silver',
  quality: 'auto', reducedMotion: 'auto', calmLights: false, bigText: false, ritual: 'full',
  channel: 0, sort: 'artist', online: false, welcomed: false, welcome: true, keys: {}
}

export interface ArtCandidate { id: string; thumb: string; full: string; title: string; artist: string; year?: string; score: number; page: string }

export interface DesktopApi {
  platform: string
  load(): Promise<LibrarySnapshot>
  addFolders(): Promise<LibrarySnapshot | null>
  addPaths(paths: string[]): Promise<LibrarySnapshot | null>
  removeFolder(path: string): Promise<LibrarySnapshot>
  rescan(): Promise<LibrarySnapshot>
  cancelScan(): Promise<void>
  saveSettings(s: Partial<Settings>): Promise<void>
  saveTape(id: string, s: TapeState): Promise<void>
  saveMixtape(m: Mixtape): Promise<void>
  deleteMixtape(id: string): Promise<void>
  /** Copia una imagen al almacén privado y devuelve su URL. */
  importImage(): Promise<{ url: string; ratio: number } | null>
  setArt(albumId: string, source: 'file' | 'original'): Promise<Album | null>
  searchArt(albumId: string): Promise<ArtCandidate[]>
  applyArt(albumId: string, c: ArtCandidate): Promise<Album | null>
  reveal(trackId: string): Promise<void>
  window(cmd: 'minimize' | 'maximize' | 'close' | 'fullscreen' | 'mini'): Promise<boolean>
  pathFor(f: File): string
  onScan(cb: (p: ScanProgress) => void): () => void
  onLibrary(cb: (s: LibrarySnapshot) => void): () => void
  onWindow(cb: (s: { mini: boolean; fullscreen: boolean; maximized: boolean }) => void): () => void
}
