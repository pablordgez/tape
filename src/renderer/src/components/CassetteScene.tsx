import { ContactShadows, OrbitControls } from '@react-three/drei'
import { Canvas, useFrame, useLoader, useThree, type ThreeEvent } from '@react-three/fiber'
import { CuboidCollider, Physics, RigidBody, interactionGroups, type RapierRigidBody } from '@react-three/rapier'
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { CanvasTexture, Color, DoubleSide, Euler, Mesh, Quaternion, SRGBColorSpace, TextureLoader, Vector2, Vector3 } from 'three'
import type { Album } from '../data/albums'
import { useTapeStore } from '../store/useTapeStore'
import { APP_SKIN_BY_ID } from '../theme'
import { useI18n } from '../i18n'
import { ARTWORK_HEIGHT, ARTWORK_WIDTH, renderArtwork } from '../artwork/renderArtwork'
import type { ArtworkDocument, ArtworkPaperLayer, ArtworkStickerLayer, ArtworkStrokeLayer, ArtworkSurface } from '../domain/mixtape'
import type { StickerAsset } from '../store/useStickerStore'
import type { CaseCraftTool } from './CaseCraftControls'

export type TapePlacement = 'case' | 'held' | 'absent'
export type CaseViewPreset = 'front' | 'back' | 'spine'
type HingeState = 'latched' | 'opening' | 'open' | 'closing'
type TapeMotion = 'seated' | 'handling' | 'held' | 'absent'

interface CassetteSceneProps {
  album: Album
  isOpen: boolean
  tapePlacement: TapePlacement
  viewPreset?: CaseViewPreset
  onToggleCase?: () => void
  craft?: CaseCraftSession
}

export interface CaseCraftSession {
  document: ArtworkDocument
  surface: Extract<ArtworkSurface, 'jcard' | 'case-front'>
  tool: CaseCraftTool
  color: string
  size: number
  selectedLayerId: string | null
  stickers: StickerAsset[]
  onDocument: (document: ArtworkDocument) => void
  onSelect: (layerId: string | null) => void
}

const OPEN_ANGLE = -3.02
const HINGE_MIN_ANGLE = -3.1
const CLOSED_ANGLE = 0
const CASE_WIDTH = 4.42
const CASE_HEIGHT = 2.68
const CASE_SURFACE_Z = 0.42
const CASE_INK_Z = 0.44
const LID_EXTERIOR_DECOR_Z = 0.14
const LID_EXTERIOR_INK_Z = 0.16
const EMPTY_CRAFT: ArtworkDocument = { version: 2, background: '#ffffff', transparent: true, layers: [] }
const craftLayerId = (): string => globalThis.crypto?.randomUUID?.() ?? `craft-${Date.now()}-${Math.random().toString(16).slice(2)}`

function makePaperTexture(layer: ArtworkPaperLayer): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 320
  canvas.height = 200
  const context = canvas.getContext('2d')
  if (context) {
    context.fillStyle = layer.pattern === 'kraft' ? '#b6925f' : layer.color
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.strokeStyle = layer.pattern === 'kraft' ? 'rgba(72,45,22,.18)' : 'rgba(69,91,113,.28)'
    context.lineWidth = 1
    if (layer.pattern === 'lined' || layer.pattern === 'grid') for (let y = 24; y < canvas.height; y += 24) { context.beginPath(); context.moveTo(0, y); context.lineTo(canvas.width, y); context.stroke() }
    if (layer.pattern === 'grid') for (let x = 24; x < canvas.width; x += 24) { context.beginPath(); context.moveTo(x, 0); context.lineTo(x, canvas.height); context.stroke() }
    if (layer.pattern === 'kraft') for (let index = 0; index < 50; index += 1) context.fillRect((index * 71) % 320, (index * 43) % 200, 20 + index % 31, 1)
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

function layerTransform(layer: ArtworkPaperLayer | ArtworkStickerLayer, surfaceZ = CASE_SURFACE_Z): { position: [number, number, number]; scale: [number, number, number] } {
  return {
    position: [((layer.x + layer.width / 2) / ARTWORK_WIDTH - .5) * CASE_WIDTH, (.5 - (layer.y + layer.height / 2) / ARTWORK_HEIGHT) * CASE_HEIGHT, surfaceZ],
    scale: [layer.width / ARTWORK_WIDTH * CASE_WIDTH, layer.height / ARTWORK_HEIGHT * CASE_HEIGHT, 1]
  }
}

type CraftPointerEvent = ThreeEvent<PointerEvent>

function PhysicalPaper({ layer, selected, interactive, surfaceZ, onPointerDown, onPointerMove, onPointerUp }: { layer: ArtworkPaperLayer; selected: boolean; interactive: boolean; surfaceZ?: number; onPointerDown: (event: CraftPointerEvent) => void; onPointerMove: (event: CraftPointerEvent) => void; onPointerUp: (event: CraftPointerEvent) => void }): React.JSX.Element {
  const texture = useMemo(() => makePaperTexture(layer), [layer.color, layer.pattern])
  useEffect(() => () => texture.dispose(), [texture])
  const transform = layerTransform(layer, surfaceZ)
  return <mesh position={transform.position} scale={transform.scale} rotation={[0, 0, -layer.rotation * Math.PI / 180]} raycast={interactive ? Mesh.prototype.raycast : () => null} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}>
    <planeGeometry args={[1, 1]} /><meshStandardMaterial map={texture} transparent={layer.opacity < .999} opacity={layer.opacity} depthWrite roughness={.94} emissive={selected ? '#5a2b18' : '#000000'} emissiveIntensity={selected ? .22 : 0} side={DoubleSide} />
  </mesh>
}

function PhysicalSticker({ layer, selected, interactive, surfaceZ, onPointerDown, onPointerMove, onPointerUp }: { layer: ArtworkStickerLayer; selected: boolean; interactive: boolean; surfaceZ?: number; onPointerDown: (event: CraftPointerEvent) => void; onPointerMove: (event: CraftPointerEvent) => void; onPointerUp: (event: CraftPointerEvent) => void }): React.JSX.Element {
  const texture = useLoader(TextureLoader, layer.dataUrl)
  texture.colorSpace = SRGBColorSpace
  const transform = layerTransform(layer, surfaceZ)
  const borderScale = 1 + layer.borderWidth / Math.max(1, layer.width)
  return <group position={transform.position} rotation={[0, 0, -layer.rotation * Math.PI / 180]} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}>
    <mesh position={[0, 0, -.006]} scale={[transform.scale[0] * borderScale, transform.scale[1] * borderScale, 1]} raycast={interactive ? Mesh.prototype.raycast : () => null}><planeGeometry args={[1, 1]} /><meshStandardMaterial color={selected ? '#f3a36f' : layer.borderColor} transparent opacity={layer.opacity} roughness={.82} side={DoubleSide} /></mesh>
    <mesh scale={transform.scale} raycast={interactive ? Mesh.prototype.raycast : () => null}><planeGeometry args={[1, 1]} /><meshStandardMaterial map={texture} transparent opacity={layer.opacity} roughness={.72} side={DoubleSide} /></mesh>
  </group>
}

function drawLiveStrokeSegment(context: CanvasRenderingContext2D, stroke: ArtworkStrokeLayer, fromPoint: number): void {
  const x1 = stroke.points[Math.max(0, fromPoint - 2)] ?? stroke.points[0] ?? 0
  const y1 = stroke.points[Math.max(1, fromPoint - 1)] ?? stroke.points[1] ?? 0
  const x2 = stroke.points[fromPoint] ?? x1 + .01
  const y2 = stroke.points[fromPoint + 1] ?? y1 + .01
  context.save()
  context.globalAlpha = stroke.opacity
  context.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : stroke.tool === 'marker' ? 'multiply' : 'source-over'
  context.strokeStyle = stroke.color
  context.lineWidth = stroke.size
  context.lineCap = stroke.tool === 'marker' ? 'square' : 'round'
  context.lineJoin = 'round'
  context.beginPath()
  context.moveTo(x1, y1)
  context.lineTo(x2, y2)
  context.stroke()
  context.restore()
}

function CraftStrokeSurface({ document: artwork, surface, craft, position, hitRef }: {
  document: ArtworkDocument
  surface: Extract<ArtworkSurface, 'jcard' | 'case-front'>
  craft?: CaseCraftSession
  position: [number, number, number]
  hitRef: RefObject<Mesh | null>
}): React.JSX.Element {
  const drawing = useRef<ArtworkStrokeLayer | null>(null)
  const drawingBase = useRef<ArtworkDocument | null>(null)
  const canvas = useMemo(() => {
    const target = window.document.createElement('canvas')
    target.width = ARTWORK_WIDTH
    target.height = ARTWORK_HEIGHT
    return target
  }, [])
  const texture = useMemo(() => {
    const target = new CanvasTexture(canvas)
    target.colorSpace = SRGBColorSpace
    return target
  }, [canvas])

  useEffect(() => {
    let active = true
    const strokes: ArtworkDocument = { ...artwork, transparent: true, layers: artwork.layers.filter((layer) => layer.kind === 'stroke') }
    void renderArtwork(canvas, strokes, surface).then(() => { if (active) texture.needsUpdate = true })
    return () => { active = false }
  }, [artwork, canvas, surface, texture])
  useEffect(() => () => texture.dispose(), [texture])

  return <mesh ref={hitRef} position={position} userData={{ craftSurface: surface }} raycast={craft && craft.surface !== surface ? () => null : Mesh.prototype.raycast}
    onPointerDown={(event) => {
      if (!craft) return
      event.stopPropagation()
      if (craft.tool === 'select') { craft.onSelect(null); return }
      if (craft.tool === 'orbit') return
      if (!event.uv) return
      ;(event.target as unknown as { setPointerCapture: (pointerId: number) => void }).setPointerCapture(event.pointerId)
      const point = [event.uv.x * ARTWORK_WIDTH, (1 - event.uv.y) * ARTWORK_HEIGHT]
      const stroke: ArtworkStrokeLayer = { id: craftLayerId(), kind: 'stroke', name: craft.tool === 'eraser' ? 'Eraser stroke' : craft.tool === 'marker' ? 'Marker stroke' : 'Fine pen stroke', tool: craft.tool, color: craft.color, size: craft.size, points: point, opacity: craft.tool === 'marker' ? .78 : 1, visible: true, surface }
      drawing.current = stroke
      drawingBase.current = craft.document
      const context = canvas.getContext('2d')
      if (context) drawLiveStrokeSegment(context, stroke, 0)
      texture.needsUpdate = true
      craft.onSelect(stroke.id)
    }}
    onPointerMove={(event) => {
      const stroke = drawing.current
      if (!stroke || !event.uv) return
      const fromPoint = stroke.points.length
      stroke.points.push(event.uv.x * ARTWORK_WIDTH, (1 - event.uv.y) * ARTWORK_HEIGHT)
      const context = canvas.getContext('2d')
      if (context) drawLiveStrokeSegment(context, stroke, fromPoint)
      texture.needsUpdate = true
    }}
    onPointerUp={(event) => {
      const stroke = drawing.current
      const base = drawingBase.current
      ;(event.target as unknown as { releasePointerCapture: (pointerId: number) => void }).releasePointerCapture(event.pointerId)
      drawing.current = null
      drawingBase.current = null
      if (stroke && base && craft) craft.onDocument({ ...base, version: 2, layers: [...base.layers, { ...stroke, points: [...stroke.points] }] })
    }}
    onPointerCancel={() => { drawing.current = null; drawingBase.current = null }}
  >
    <planeGeometry args={[CASE_WIDTH, CASE_HEIGHT]} />
    <meshBasicMaterial map={texture} transparent depthWrite={false} opacity={craft ? 1 : .96} side={DoubleSide} />
  </mesh>
}

function appearancePalette(album: Album): readonly [string, string, string] {
  return album.appearance
    ? [album.appearance.primaryColor, album.appearance.secondaryColor, album.appearance.paperColor]
    : album.palette
}

function makeArtworkTexture(album: Album): CanvasTexture {
  const palette = appearancePalette(album)
  const canvas = document.createElement('canvas')
  canvas.width = 1100
  canvas.height = 700
  const ctx = canvas.getContext('2d')
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  if (!ctx) return texture

  const drawLabel = (): void => {
    const gradient = ctx.createLinearGradient(0, 0, 1100, 700)
    gradient.addColorStop(0, palette[0])
    gradient.addColorStop(0.72, palette[1])
    gradient.addColorStop(1, '#0c0b0a')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 1100, 700)
    ctx.globalAlpha = 0.2
    for (let index = -4; index < 18; index += 1) {
      ctx.fillStyle = index % 2 ? palette[2] : '#fff'
      ctx.fillRect(index * 84, 0, 24, 700)
    }
    ctx.globalAlpha = 1
  }

  const drawTypography = (): void => {
    ctx.fillStyle = 'rgba(10, 9, 8, 0.62)'
    ctx.fillRect(48, 430, 1004, 220)
    ctx.strokeStyle = palette[2]
    ctx.lineWidth = 5
    ctx.strokeRect(34, 34, 1032, 632)
    ctx.fillStyle = palette[2]
    const titleFamily = album.appearance?.typography === 'mono' ? 'monospace' : 'serif'
    ctx.font = '600 30px monospace'
    ctx.fillText(album.catalog, 74, 94)
    ctx.font = `700 74px ${titleFamily}`
    ctx.fillText(album.title.toUpperCase().slice(0, 24), 74, 532)
    ctx.font = '500 29px monospace'
    ctx.fillText(album.artist.toUpperCase().slice(0, 38), 78, 602)
    const wear = album.appearance?.wear ?? 0
    if (wear > 0) {
      ctx.globalAlpha = wear * 0.32
      ctx.strokeStyle = '#f4eddd'
      ctx.lineWidth = 2
      for (let index = 0; index < Math.round(wear * 28); index += 1) {
        const y = 30 + ((index * 97) % 630)
        ctx.beginPath(); ctx.moveTo((index * 173) % 1040, y); ctx.lineTo(Math.min(1100, ((index * 173) % 1040) + 80 + index * 3), y + 4); ctx.stroke()
      }
      ctx.globalAlpha = 1
    }
  }

  const draw = async (): Promise<void> => {
    drawLabel()
    const imageUrl = album.appearance?.customImageUrl ?? album.artworkUrl
    const mode = album.appearance?.imageMode ?? 'artwork'
    if (imageUrl && album.appearance?.imageMode !== 'none') {
      const image = new Image()
      image.crossOrigin = 'anonymous'
      await new Promise<void>((resolve) => {
        image.onload = () => resolve()
        image.onerror = () => resolve()
        image.src = imageUrl
      })
      if (image.naturalWidth > 0) {
      const destination = mode === 'full-bleed' || mode === 'behind-text'
        ? { x: 0, y: 0, width: canvas.width, height: canvas.height }
        : mode === 'bordered'
          ? { x: 92, y: 70, width: 916, height: 286 }
          : { x: 60, y: 38, width: 980, height: 350 }
      if (mode === 'bordered') {
        ctx.fillStyle = palette[2]
        ctx.fillRect(60, 38, 980, 350)
      }
      const contain = mode === 'fit' || mode === 'bordered'
      const imageRatio = image.width / image.height
      const destinationRatio = destination.width / destination.height
      if (contain) {
        const width = imageRatio > destinationRatio ? destination.width : destination.height * imageRatio
        const height = imageRatio > destinationRatio ? destination.width / imageRatio : destination.height
        ctx.drawImage(image, destination.x + (destination.width - width) / 2, destination.y + (destination.height - height) / 2, width, height)
      } else {
        const sourceWidth = imageRatio > destinationRatio ? image.height * destinationRatio : image.width
        const sourceHeight = imageRatio > destinationRatio ? image.height : image.width / destinationRatio
        ctx.drawImage(image, (image.width - sourceWidth) / 2, (image.height - sourceHeight) / 2, sourceWidth, sourceHeight, destination.x, destination.y, destination.width, destination.height)
      }
      }
    }
    if (mode !== 'full-bleed' || !imageUrl) drawTypography()
    if (album.appearance?.craft) {
      const overlay = document.createElement('canvas')
      overlay.width = ARTWORK_WIDTH
      overlay.height = ARTWORK_HEIGHT
      await renderArtwork(overlay, { ...album.appearance.craft, layers: album.appearance.craft.layers.filter((layer) => layer.kind !== 'paper' && layer.kind !== 'sticker' && layer.kind !== 'stroke') }, 'jcard')
      ctx.drawImage(overlay, 0, 0, canvas.width, canvas.height)
    }
    texture.needsUpdate = true
  }
  void draw()
  return texture
}

function makeCassetteLabelTexture(album: Album): CanvasTexture | null {
  const craft = album.appearance?.craft
  if (!craft) return null
  const canvas = document.createElement('canvas')
  canvas.width = ARTWORK_WIDTH
  canvas.height = ARTWORK_HEIGHT
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  void renderArtwork(canvas, craft, 'label-a').then(() => { texture.needsUpdate = true })
  return texture
}

function CameraPreset({ view, isOpen, reducedMotion }: { view: CaseViewPreset; isOpen: boolean; reducedMotion: boolean }): null {
  const { camera, controls } = useThree()
  const initialized = useRef(false)
  const animationStarted = useRef(0)
  const startPosition = useRef(new Vector3())
  const startTarget = useRef(new Vector3())
  const destinationPosition = useRef(new Vector3())
  const destinationTarget = useRef(new Vector3())
  useEffect(() => {
    const openOffset = isOpen ? -2.4 : 0
    const distance = isOpen ? 15.5 : 9.5
    const positions: Record<CaseViewPreset, readonly [number, number, number]> = {
      front: [openOffset, 0.2, distance],
      back: [openOffset, 0.2, -distance],
      spine: [isOpen ? -13 : -9.5, 0.2, 0]
    }
    const orbit = controls as { target?: Vector3; update?: () => void } | null
    destinationPosition.current.set(...positions[view])
    destinationTarget.current.set(openOffset, 0, 0)
    if (!initialized.current || reducedMotion) {
      camera.position.copy(destinationPosition.current)
      orbit?.target?.copy(destinationTarget.current)
      camera.lookAt(destinationTarget.current)
      camera.updateProjectionMatrix()
      orbit?.update?.()
      initialized.current = true
      animationStarted.current = 0
      return
    }
    startPosition.current.copy(camera.position)
    startTarget.current.copy(orbit?.target ?? new Vector3())
    animationStarted.current = performance.now()
  }, [camera, controls, isOpen, reducedMotion, view])
  useFrame(() => {
    if (!animationStarted.current) return
    const progress = Math.min(1, (performance.now() - animationStarted.current) / 720)
    const eased = 1 - (1 - progress) ** 3
    const orbit = controls as { target?: Vector3; update?: () => void } | null
    camera.position.lerpVectors(startPosition.current, destinationPosition.current, eased)
    orbit?.target?.lerpVectors(startTarget.current, destinationTarget.current, eased)
    camera.lookAt(orbit?.target ?? destinationTarget.current)
    orbit?.update?.()
    if (progress >= 1) animationStarted.current = 0
  })
  return null
}

function CassetteBody({ album, placement, reducedMotion, onMotion }: {
  album: Album
  placement: Exclude<TapePlacement, 'absent'>
  reducedMotion: boolean
  onMotion: (motion: TapeMotion) => void
}): React.JSX.Element {
  const palette = appearancePalette(album)
  const body = useRef<RapierRigidBody>(null)
  const lastMotion = useRef<TapeMotion>('handling')
  const target = placement === 'held' ? new Vector3(0, -2.55, 1.5) : new Vector3(0, -0.02, 0.54)
  const targetAngle = placement === 'held' ? 0.12 : 0
  const quaternion = useMemo(() => new Quaternion(), [])
  const euler = useMemo(() => new Euler(), [])
  const labelTexture = useMemo(() => makeCassetteLabelTexture(album), [album])

  useEffect(() => () => labelTexture?.dispose(), [labelTexture])

  useEffect(() => {
    lastMotion.current = 'handling'
    onMotion('handling')
  }, [placement, onMotion])

  useFrame((_state, delta) => {
    const rigid = body.current
    if (!rigid) return
    const step = Math.min(delta, 1 / 30)
    if (reducedMotion) {
      rigid.setTranslation(target, true)
      quaternion.setFromEuler(new Euler(targetAngle, 0, 0))
      rigid.setRotation(quaternion, true)
      rigid.setLinvel({ x: 0, y: 0, z: 0 }, true)
      rigid.setAngvel({ x: 0, y: 0, z: 0 }, true)
    } else {
      const current = rigid.translation()
      const velocity = rigid.linvel()
      rigid.applyImpulse({
        x: ((target.x - current.x) * 12 - velocity.x * 4.6) * step,
        y: ((target.y - current.y) * 12 - velocity.y * 4.6) * step,
        z: ((target.z - current.z) * 12 - velocity.z * 4.6) * step
      }, true)
      const rotation = rigid.rotation()
      quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w)
      const angle = euler.setFromQuaternion(quaternion, 'XYZ').x
      rigid.applyTorqueImpulse({ x: ((targetAngle - angle) * 3.8 - rigid.angvel().x * 1.5) * step, y: 0, z: 0 }, true)
    }
    const current = rigid.translation()
    const settled = Math.hypot(target.x - current.x, target.y - current.y, target.z - current.z) < 0.035 && rigid.linvel().y ** 2 < 0.015
    const nextMotion: TapeMotion = settled ? (placement === 'held' ? 'held' : 'seated') : 'handling'
    if (nextMotion !== lastMotion.current) {
      lastMotion.current = nextMotion
      onMotion(nextMotion)
    }
  })

  return (
    <RigidBody ref={body} colliders={false} position={[0, -0.02, 0.54]} gravityScale={0} linearDamping={2.6} angularDamping={3.4} enabledRotations={[true, false, false]}>
      <CuboidCollider args={[1.67, 1.02, 0.14]} mass={0.12} collisionGroups={interactionGroups([1], [])} />
      <group scale={0.9} onPointerDown={(event) => {
        event.stopPropagation()
        if (!reducedMotion) body.current?.applyImpulse({ x: 0.035, y: -0.08, z: 0.1 }, true)
      }}>
        <mesh castShadow><boxGeometry args={[3.72, 2.28, 0.3]} /><meshPhysicalMaterial color="#282823" roughness={0.38} metalness={0.08} clearcoat={0.4} /></mesh>
        <mesh position={[0, 0.16, 0.16]}><planeGeometry args={[3.28, 1.26]} /><meshStandardMaterial color={palette[2]} roughness={0.72 + (album.appearance?.wear ?? 0) * 0.18} /></mesh>
        {labelTexture ? <mesh position={[0, 0.16, 0.168]}><planeGeometry args={[3.28, 1.26]} /><meshStandardMaterial map={labelTexture} transparent roughness={0.76} /></mesh> : null}
        <mesh position={[0, -0.73, 0.17]}><boxGeometry args={[2.05, 0.35, 0.04]} /><meshStandardMaterial color={palette[0]} roughness={0.66} /></mesh>
        {[-1.02, 1.02].map((x) => <group key={x} position={[x, 0.14, 0.195]}><mesh><circleGeometry args={[0.42, 48]} /><meshStandardMaterial color="#121210" roughness={0.3} /></mesh><mesh position={[0, 0, 0.012]}><ringGeometry args={[0.16, 0.29, 12]} /><meshStandardMaterial color="#ded7c6" roughness={0.52} /></mesh></group>)}
        <mesh position={[0, 0.12, 0.21]}><boxGeometry args={[1.15, 0.42, 0.025]} /><meshPhysicalMaterial color="#7b4b32" transparent opacity={0.46} roughness={0.24} /></mesh>
        {([[-1.58, 0.91], [1.58, 0.91], [-1.58, -0.91], [1.58, -0.91]] as const).map(([x, y]) => <mesh key={`${x}:${y}`} position={[x, y, 0.19]}><circleGeometry args={[0.065, 20]} /><meshStandardMaterial color="#070706" /></mesh>)}
      </group>
    </RigidBody>
  )
}

function HingedLid({ isOpen, reducedMotion, onState, onToggle, onAngle, children }: {
  isOpen: boolean
  reducedMotion: boolean
  onState: (state: HingeState) => void
  onToggle?: () => void
  onAngle?: (angle: number) => void
  children?: ReactNode
}): React.JSX.Element {
  const body = useRef<RapierRigidBody>(null)
  const lastState = useRef<HingeState>(isOpen ? 'open' : 'latched')
  const pointerOrigin = useRef<{ x: number; y: number } | null>(null)
  const angle = useRef(isOpen ? OPEN_ANGLE : CLOSED_ANGLE)
  const angularVelocity = useRef(0)
  const quaternion = useMemo(() => new Quaternion(), [])

  useEffect(() => {
    const next = isOpen ? 'opening' : 'closing'
    lastState.current = next
    onState(next)
  }, [isOpen, onState])

  useFrame((_state, delta) => {
    const rigid = body.current
    if (!rigid) return
    const target = isOpen ? OPEN_ANGLE : CLOSED_ANGLE
    if (reducedMotion) {
      angle.current = target
      angularVelocity.current = 0
      quaternion.setFromEuler(new Euler(0, target, 0))
      rigid.setNextKinematicRotation(quaternion)
    } else {
      const step = Math.min(delta, 1 / 30)
      const acceleration = (target - angle.current) * 34 - angularVelocity.current * 10.8
      angularVelocity.current += acceleration * step
      angle.current = Math.max(HINGE_MIN_ANGLE, Math.min(CLOSED_ANGLE, angle.current + angularVelocity.current * step))
      if ((angle.current === CLOSED_ANGLE && angularVelocity.current > 0) || (angle.current === HINGE_MIN_ANGLE && angularVelocity.current < 0)) angularVelocity.current = 0
      quaternion.setFromEuler(new Euler(0, angle.current, 0))
      rigid.setNextKinematicRotation(quaternion)
    }
    onAngle?.(angle.current)
    const settled = Math.abs(target - angle.current) < 0.018 && Math.abs(angularVelocity.current) < 0.045
    const next: HingeState = settled ? (isOpen ? 'open' : 'latched') : (isOpen ? 'opening' : 'closing')
    if (next !== lastState.current) {
      lastState.current = next
      onState(next)
    }
  })

  return (
    <RigidBody ref={body} type="kinematicPosition" colliders={false} position={[-2.43, 0, 0.76]}>
      <CuboidCollider args={[2.43, 1.55, 0.08]} position={[2.43, 0, 0]} mass={0.16} collisionGroups={interactionGroups([0], [])} />
      <group position={[2.43, 0, 0]}>
        <mesh
          castShadow
          onPointerDown={(event) => {
            pointerOrigin.current = { x: event.nativeEvent.clientX, y: event.nativeEvent.clientY }
          }}
          onPointerUp={(event) => {
            const origin = pointerOrigin.current
            pointerOrigin.current = null
            if (!origin) return
            const distance = Math.hypot(event.nativeEvent.clientX - origin.x, event.nativeEvent.clientY - origin.y)
            if (distance < 6) onToggle?.()
          }}
          onPointerCancel={() => { pointerOrigin.current = null }}
        ><boxGeometry args={[4.86, 3.1, 0.16]} /><meshPhysicalMaterial color="#eeeae0" transparent opacity={0.2} roughness={0.12} transmission={0.78} depthWrite={false} /></mesh>
        {[-2.28, 2.28].map((x) => <mesh key={x} position={[x, 0, 0.02]}><boxGeometry args={[0.14, 2.82, 0.2]} /><meshPhysicalMaterial color="#d9d6cc" transparent opacity={0.38} roughness={0.2} /></mesh>)}
        {[-1.34, 1.34].map((y) => <mesh key={y} position={[0, y, 0.02]}><boxGeometry args={[4.54, 0.11, 0.2]} /><meshPhysicalMaterial color="#d9d6cc" transparent opacity={0.36} roughness={0.2} /></mesh>)}
        {[-1.02, 1.02].map((y) => <mesh key={`lid-hinge-${y}`} position={[-2.4, y, 0.02]}><cylinderGeometry args={[0.13, 0.13, 0.58, 20]} /><meshPhysicalMaterial color="#c7c8c3" transparent opacity={0.76} roughness={0.23} transmission={0.18} /></mesh>)}
        {[-0.72, 0.72].map((y) => <mesh key={`lid-latch-${y}`} position={[2.3, y, -0.08]}><boxGeometry args={[0.24, 0.22, 0.22]} /><meshPhysicalMaterial color="#d7d6cf" transparent opacity={0.66} roughness={0.24} transmission={0.22} /></mesh>)}
        {children}
      </group>
    </RigidBody>
  )
}

function CaseObject({ album, isOpen, tapePlacement, craft, reducedMotion, onHingeState, onTapeMotion, onToggleCase, onHingeAngle }: CassetteSceneProps & {
  reducedMotion: boolean
  onHingeState: (state: HingeState) => void
  onTapeMotion: (state: TapeMotion) => void
  onHingeAngle: (angle: number) => void
}): React.JSX.Element {
  const appearance = album.appearance
  const artworkTexture = useMemo(() => makeArtworkTexture(album), [album.id, album.title, album.artist, album.catalog, album.artworkUrl, appearance?.primaryColor, appearance?.secondaryColor, appearance?.paperColor, appearance?.customImageUrl, appearance?.imageMode, appearance?.typography, appearance?.wear])
  const jcardSurface = useRef<Mesh>(null)
  const caseFrontSurface = useRef<Mesh>(null)
  const draggingBase = useRef<ArtworkDocument | null>(null)
  const draggingLayer = useRef<ArtworkPaperLayer | ArtworkStickerLayer | null>(null)
  const { camera, gl, raycaster } = useThree()
  useEffect(() => () => artworkTexture.dispose(), [artworkTexture])

  const movePhysicalLayer = (event: CraftPointerEvent): void => {
    const layer = draggingLayer.current
    if (!craft || !layer) return
    const surface = layer.surface === 'case-front' ? caseFrontSurface.current : jcardSurface.current
    if (!surface) return
    raycaster.ray.copy(event.ray)
    const hit = raycaster.intersectObject(surface, false)[0]
    if (!hit?.uv) return
    const centerX = hit.uv.x * ARTWORK_WIDTH
    const centerY = (1 - hit.uv.y) * ARTWORK_HEIGHT
    const moved = {
      ...layer,
      x: Math.max(-layer.width / 2, Math.min(ARTWORK_WIDTH - layer.width / 2, centerX - layer.width / 2)),
      y: Math.max(-layer.height / 2, Math.min(ARTWORK_HEIGHT - layer.height / 2, centerY - layer.height / 2))
    } as ArtworkPaperLayer | ArtworkStickerLayer
    draggingLayer.current = moved
    const transform = layerTransform(moved, moved.surface === 'case-front' ? LID_EXTERIOR_DECOR_Z : CASE_SURFACE_Z)
    event.eventObject.position.set(...transform.position)
  }

  const startPhysicalLayer = (event: CraftPointerEvent, layer: ArtworkPaperLayer | ArtworkStickerLayer): void => {
    if (!craft) return
    event.stopPropagation()
    ;(event.target as unknown as { setPointerCapture: (pointerId: number) => void }).setPointerCapture(event.pointerId)
    draggingBase.current = craft.document
    draggingLayer.current = { ...layer }
    craft.onSelect(layer.id)
  }

  const finishPhysicalLayer = (event: CraftPointerEvent): void => {
    ;(event.target as unknown as { releasePointerCapture: (pointerId: number) => void }).releasePointerCapture(event.pointerId)
    const base = draggingBase.current
    const moved = draggingLayer.current
    draggingBase.current = null
    draggingLayer.current = null
    if (!craft || !base || !moved) return
    craft.onDocument({ ...base, layers: base.layers.map((candidate) => candidate.id === moved.id ? moved : candidate) })
  }

  useEffect(() => {
    if (!craft) return undefined
    const canvas = gl.domElement
    const over = (event: globalThis.DragEvent): void => { event.preventDefault(); if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy' }
    const drop = (event: globalThis.DragEvent): void => {
      event.preventDefault()
      const surfaces = [craft.surface === 'case-front' ? caseFrontSurface.current : jcardSurface.current].filter((surface): surface is Mesh => Boolean(surface))
      if (!surfaces.length || !event.dataTransfer) return
      const bounds = canvas.getBoundingClientRect()
      const pointer = new Vector2((event.clientX - bounds.left) / bounds.width * 2 - 1, -((event.clientY - bounds.top) / bounds.height * 2 - 1))
      raycaster.setFromCamera(pointer, camera)
      const hit = raycaster.intersectObjects(surfaces, false)[0]
      if (!hit?.uv) return
      const targetSurface = hit.object.userData.craftSurface === 'case-front' ? 'case-front' : 'jcard'
      const centerX = hit.uv.x * ARTWORK_WIDTH
      const centerY = (1 - hit.uv.y) * ARTWORK_HEIGHT
      const pattern = event.dataTransfer.getData('application/x-tape-paper') as ArtworkPaperLayer['pattern']
      let layer: ArtworkPaperLayer | ArtworkStickerLayer | undefined
      if (['plain', 'lined', 'grid', 'kraft'].includes(pattern)) {
        layer = { id: craftLayerId(), kind: 'paper', name: `${pattern} paper`, pattern, color: pattern === 'kraft' ? '#b6925f' : '#f2e9cf', x: centerX - 180, y: centerY - 110, width: 360, height: 220, rotation: -2, opacity: 1, visible: true, surface: targetSurface }
      } else {
        const asset = craft.stickers.find((sticker) => sticker.id === event.dataTransfer?.getData('application/x-tape-sticker'))
        if (asset) layer = { id: craftLayerId(), kind: 'sticker', name: `Sticker: ${asset.name}`, dataUrl: asset.dataUrl, shape: 'die-cut', borderColor: '#f5f0df', borderWidth: 10, x: centerX - 130, y: centerY - 90, width: 260, height: 180, rotation: -3, opacity: 1, visible: true, surface: targetSurface }
      }
      if (!layer) return
      craft.onDocument({ ...craft.document, version: 2, layers: [...craft.document.layers, layer] })
      craft.onSelect(layer.id)
    }
    canvas.addEventListener('dragover', over)
    canvas.addEventListener('drop', drop)
    return () => { canvas.removeEventListener('dragover', over); canvas.removeEventListener('drop', drop) }
  }, [camera, craft, gl, raycaster])
  return (
    <>
      <group>
        <mesh castShadow receiveShadow><boxGeometry args={[4.8, 3.05, 0.48]} /><meshPhysicalMaterial color="#c9c7bc" transparent opacity={0.27} roughness={0.2} transmission={0.42} depthWrite={false} /></mesh>
        <mesh position={[0, 0, 0.27]}><planeGeometry args={[CASE_WIDTH, CASE_HEIGHT]} /><meshStandardMaterial map={artworkTexture} roughness={0.78} /></mesh>
        <CraftStrokeSurface document={craft?.document ?? album.appearance?.craft ?? EMPTY_CRAFT} surface="jcard" craft={craft} position={[0, 0, CASE_INK_Z]} hitRef={jcardSurface} />
        {[-1.47, 1.47].map((y) => <mesh key={`tray-horizontal-${y}`} position={[0, y, 0.39]} castShadow><boxGeometry args={[4.86, 0.16, 0.3]} /><meshPhysicalMaterial color="#dddcd5" transparent opacity={0.56} roughness={0.18} transmission={0.32} /></mesh>)}
        {[-2.35, 2.35].map((x) => <mesh key={`tray-vertical-${x}`} position={[x, 0, 0.39]} castShadow><boxGeometry args={[0.16, 2.82, 0.3]} /><meshPhysicalMaterial color="#dddcd5" transparent opacity={0.54} roughness={0.18} transmission={0.34} /></mesh>)}
        <mesh position={[-2.26, 0, 0.48]} castShadow><boxGeometry args={[0.26, 2.96, 0.3]} /><meshPhysicalMaterial color="#bfc0bb" transparent opacity={0.68} roughness={0.24} transmission={0.22} /></mesh>
        {[-0.72, 0.72].map((y) => <mesh key={`tray-latch-${y}`} position={[2.18, y, 0.58]}><boxGeometry args={[0.3, 0.28, 0.14]} /><meshStandardMaterial color="#d8d6cf" transparent opacity={0.72} roughness={0.28} /></mesh>)}
      </group>
      {(craft?.document ?? album.appearance?.craft)?.layers.filter((layer): layer is ArtworkPaperLayer | ArtworkStickerLayer => (layer.surface ?? 'jcard') === 'jcard' && layer.visible && (layer.kind === 'paper' || layer.kind === 'sticker')).map((layer) => {
        const handlers = {
          selected: craft?.selectedLayerId === layer.id,
          interactive: craft?.tool === 'select' && craft.surface === 'jcard',
          onPointerDown: (event: CraftPointerEvent) => startPhysicalLayer(event, layer),
          onPointerMove: movePhysicalLayer,
          onPointerUp: finishPhysicalLayer
        }
        if (layer.kind === 'paper') return <PhysicalPaper key={layer.id} layer={layer} {...handlers} />
        if (layer.kind === 'sticker') return <PhysicalSticker key={layer.id} layer={layer} {...handlers} />
        return null
      })}
      {tapePlacement !== 'absent' ? <CassetteBody album={album} placement={tapePlacement} reducedMotion={reducedMotion} onMotion={onTapeMotion} /> : null}
      <HingedLid isOpen={isOpen} reducedMotion={reducedMotion} onState={onHingeState} onToggle={onToggleCase} onAngle={onHingeAngle}>
        <CraftStrokeSurface document={craft?.document ?? album.appearance?.craft ?? EMPTY_CRAFT} surface="case-front" craft={craft} position={[0, 0, LID_EXTERIOR_INK_Z]} hitRef={caseFrontSurface} />
        {(craft?.document ?? album.appearance?.craft)?.layers.filter((layer): layer is ArtworkPaperLayer | ArtworkStickerLayer => layer.surface === 'case-front' && layer.visible && (layer.kind === 'paper' || layer.kind === 'sticker')).map((layer) => {
          const handlers = {
            selected: craft?.selectedLayerId === layer.id,
            interactive: craft?.tool === 'select' && craft.surface === 'case-front',
            surfaceZ: LID_EXTERIOR_DECOR_Z,
            onPointerDown: (event: CraftPointerEvent) => startPhysicalLayer(event, layer),
            onPointerMove: movePhysicalLayer,
            onPointerUp: finishPhysicalLayer
          }
          if (layer.kind === 'paper') return <PhysicalPaper key={layer.id} layer={layer} {...handlers} />
          if (layer.kind === 'sticker') return <PhysicalSticker key={layer.id} layer={layer} {...handlers} />
          return null
        })}
      </HingedLid>
    </>
  )
}

export function CassetteScene(props: CassetteSceneProps): React.JSX.Element {
  const { t } = useI18n()
  const container = useRef<HTMLDivElement>(null)
  const reducedMotion = useTapeStore((state) => state.reducedMotion)
  const lowGraphics = useTapeStore((state) => state.lowGraphics)
  const appSkin = useTapeStore((state) => state.appSkin)
  const sceneSkin = APP_SKIN_BY_ID[appSkin]
  const [hingeState, setHingeState] = useState<HingeState>(props.isOpen ? 'open' : 'latched')
  const [tapeMotion, setTapeMotion] = useState<TapeMotion>(props.tapePlacement === 'absent' ? 'absent' : props.tapePlacement === 'held' ? 'held' : 'seated')
  useEffect(() => { if (props.tapePlacement === 'absent') setTapeMotion('absent') }, [props.tapePlacement])
  return (
    <div ref={container} className="case-canvas" aria-label={t('case.rotatable', { title: props.album.title })} data-case-view={props.viewPreset ?? 'front'} data-craft-active={props.craft ? 'true' : 'false'} data-craft-tool={props.craft?.tool ?? 'none'} data-craft-physical-count={props.album.appearance?.craft?.layers.filter((layer) => layer.kind === 'paper' || layer.kind === 'sticker').length ?? 0} data-craft-stroke-count={props.album.appearance?.craft?.layers.filter((layer) => layer.kind === 'stroke').length ?? 0} data-craft-case-stroke-count={props.album.appearance?.craft?.layers.filter((layer) => layer.kind === 'stroke' && layer.surface === 'case-front').length ?? 0} data-hinge-angle={props.isOpen ? OPEN_ANGLE : CLOSED_ANGLE} data-hinge-axis="left-spine" data-hinge-state={hingeState} data-tape-motion={tapeMotion}>
      <Canvas camera={{ position: [4.8, 2.7, 7.5], fov: 38 }} dpr={lowGraphics ? 1 : [1, 1.75]} gl={{ antialias: !lowGraphics }}>
        <color attach="background" args={[new Color(sceneSkin.signal.background)]} />
        <ambientLight intensity={1.55} />
        <directionalLight position={[4, 6, 7]} intensity={3.4} castShadow />
        <directionalLight position={[-5, -2, 3]} intensity={1.2} color={sceneSkin.signal.accent} />
        <Suspense fallback={null}>
          <Physics gravity={[0, 0, 0]} timeStep={lowGraphics ? 1 / 30 : 1 / 60} interpolate={!lowGraphics}>
            <CaseObject {...props} reducedMotion={reducedMotion} onHingeState={setHingeState} onTapeMotion={setTapeMotion} onHingeAngle={(angle) => { if (container.current) container.current.dataset.hingeAngle = angle.toFixed(3) }} />
          </Physics>
        </Suspense>
        {!lowGraphics ? <ContactShadows position={[0, -3.25, 0]} opacity={0.56} scale={10} blur={2.6} far={6} /> : null}
        <OrbitControls makeDefault enabled={!props.craft || props.craft.tool === 'orbit'} enableDamping dampingFactor={0.07} enablePan={false} minDistance={4.6} maxDistance={24} minPolarAngle={0.05} maxPolarAngle={Math.PI - 0.05} />
        <CameraPreset view={props.viewPreset ?? 'front'} isOpen={props.isOpen} reducedMotion={reducedMotion} />
      </Canvas>
      <span className="drag-hint">{props.craft ? props.craft.tool === 'orbit' ? 'DRAG TO ROTATE · SCROLL TO ZOOM' : 'DRAW ON THE SELECTED SURFACE · MOVE COMMITS ON RELEASE' : t('case.dragHint')}</span>
    </div>
  )
}
