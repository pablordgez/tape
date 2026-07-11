import ffmpegPath from 'ffmpeg-static'
import { spawnSync } from 'node:child_process'
import { mkdir, rm } from 'node:fs/promises'
import { resolve } from 'node:path'

if (!ffmpegPath) throw new Error('The development-only FFmpeg fixture generator is unavailable.')
const root = resolve('.test-codec-library', 'Silent Codec Corpus')
await rm(resolve('.test-codec-library'), { recursive: true, force: true })
await mkdir(root, { recursive: true })

const formats = [
  { name: '01 MP3.mp3', codec: ['-c:a', 'libmp3lame', '-b:a', '192k'] },
  { name: '02 AAC M4A.m4a', codec: ['-c:a', 'aac', '-b:a', '192k'] },
  { name: '03 Ogg Vorbis.ogg', codec: ['-c:a', 'libvorbis', '-q:a', '5'] },
  { name: '04 Opus.opus', codec: ['-c:a', 'libopus', '-b:a', '128k'] },
  { name: '05 FLAC.flac', codec: ['-c:a', 'flac'] },
  { name: '06 ALAC.m4a', codec: ['-c:a', 'alac'] },
  { name: '07 WAV.wav', codec: ['-c:a', 'pcm_s16le'] },
  { name: '08 AIFF.aiff', codec: ['-c:a', 'pcm_s16be'] },
  { name: '09 Hi-Resolution WAV.wav', codec: ['-c:a', 'pcm_s24le'], sampleRate: 96_000 }
]

for (const [index, format] of formats.entries()) {
  const sampleRate = format.sampleRate ?? 48_000
  const result = spawnSync(ffmpegPath, [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', `anullsrc=r=${sampleRate}:cl=stereo`, '-t', '1.2',
    '-metadata', `title=${format.name.replace(/\.[^.]+$/, '')}`,
    '-metadata', 'artist=Tape Test Lab', '-metadata', 'album_artist=Tape Test Lab',
    '-metadata', 'album=Silent Codec Corpus', '-metadata', `track=${index + 1}`,
    ...format.codec,
    resolve(root, format.name)
  ], { stdio: 'pipe', encoding: 'utf8' })
  if (result.status !== 0) throw new Error(`Could not generate ${format.name}: ${result.stderr || result.error?.message || 'unknown FFmpeg failure'}`)
}

console.log(`Generated ${formats.length} deterministic silent codec fixtures in ${root}`)
