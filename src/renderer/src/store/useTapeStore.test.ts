import { beforeEach, describe, expect, it } from 'vitest'
import { useTapeStore } from './useTapeStore'

const resetStore = (): void => {
  useTapeStore.setState({
    view: 'collection',
    inspectedAlbumId: null,
    inspectedVolume: 1,
    openCaseAlbumId: null,
    heldAlbumId: null,
    heldVolume: 1,
    deckAlbumId: null,
    deckVolume: 1,
    deckMixtapeId: null,
    deckDoorOpen: false,
    side: 'A',
    transport: 'stopped',
    playbackVolume: 0.82,
    playbackBalance: 0,
    directionMode: 'auto-reverse',
    visualizerMode: 'oscilloscope',
    visualizerStaticBackground: false,
    visualizerPalette: 'ember',
    visualizerIntensity: 0.82,
    scopeZoom: 1,
    visualizerFps: 60,
    deckSkin: 'brushed-silver',
    deckTrim: 'chrome',
    deckIllumination: 'amber',
    deckDecal: 'none',
    deckWear: 0.08,
    savedDeckPreset: null,
    savedCasePreset: null,
    outputDeviceId: 'default',
    shortcuts: { previousTrack: 'KeyJ', playPause: 'KeyK', nextTrack: 'KeyL', resetCounter: 'Digit0' }
  })
}

describe('physical tape state', () => {
  beforeEach(resetStore)

  it('moves one cassette from its case into the deck', () => {
    const store = useTapeStore.getState()
    store.inspectAlbum('album-1')
    useTapeStore.getState().openCase()
    useTapeStore.getState().takeOut()
    useTapeStore.getState().insertIntoDeck()

    expect(useTapeStore.getState()).toMatchObject({ view: 'player', heldAlbumId: 'album-1', deckAlbumId: null, deckDoorOpen: false })
    useTapeStore.getState().openDeckDoor()
    useTapeStore.getState().placeHeldTape()
    useTapeStore.getState().closeDeckDoor()

    expect(useTapeStore.getState()).toMatchObject({
      view: 'player',
      inspectedAlbumId: 'album-1',
      heldAlbumId: null,
      deckAlbumId: 'album-1',
      side: 'A',
      transport: 'stopped'
    })
  })

  it('keeps the selected album volume with the physical cassette', () => {
    const store = useTapeStore.getState()
    store.inspectAlbum('album-1')
    useTapeStore.getState().selectInspectedVolume(2)
    useTapeStore.getState().openCase()
    useTapeStore.getState().takeOut()
    expect(useTapeStore.getState()).toMatchObject({ heldAlbumId: 'album-1', heldVolume: 2 })

    useTapeStore.getState().insertIntoDeck()
    useTapeStore.getState().openDeckDoor()
    useTapeStore.getState().placeHeldTape()
    expect(useTapeStore.getState()).toMatchObject({ deckAlbumId: 'album-1', deckVolume: 2 })

    useTapeStore.getState().eject()
    useTapeStore.getState().eject()
    expect(useTapeStore.getState()).toMatchObject({ inspectedVolume: 2, heldVolume: 2 })
  })

  it('keeps navigation independent while a tape is loaded', () => {
    useTapeStore.setState({ deckAlbumId: 'album-1', view: 'player', transport: 'playing' })
    useTapeStore.getState().navigate('collection')

    expect(useTapeStore.getState()).toMatchObject({
      view: 'collection',
      deckAlbumId: 'album-1',
      transport: 'playing'
    })
  })

  it('requires the transport to stop before ejecting', () => {
    useTapeStore.setState({ deckAlbumId: 'album-1', view: 'player', transport: 'playing' })
    useTapeStore.getState().eject()
    expect(useTapeStore.getState().deckAlbumId).toBe('album-1')

    useTapeStore.getState().stop()
    useTapeStore.getState().eject()
    expect(useTapeStore.getState()).toMatchObject({ deckAlbumId: 'album-1', deckDoorOpen: true })
    useTapeStore.getState().eject()
    expect(useTapeStore.getState()).toMatchObject({
      view: 'player',
      deckAlbumId: null,
      heldAlbumId: 'album-1',
      inspectedAlbumId: 'album-1',
      deckDoorOpen: true
    })
  })

  it('switches between curated deck models without disturbing the loaded tape', () => {
    useTapeStore.setState({ deckAlbumId: 'album-1', deckModel: 'hifi' })
    useTapeStore.getState().setDeckModel('portable')

    expect(useTapeStore.getState()).toMatchObject({ deckModel: 'portable', deckAlbumId: 'album-1' })
    useTapeStore.getState().setDeckSkin('midnight')
    expect(useTapeStore.getState()).toMatchObject({ deckSkin: 'midnight', deckAlbumId: 'album-1' })
    useTapeStore.getState().setDeckModel('terminal')
    useTapeStore.getState().setDeckSkin('cyberdeck')
    expect(useTapeStore.getState()).toMatchObject({ deckModel: 'terminal', deckSkin: 'cyberdeck', deckAlbumId: 'album-1' })
  })

  it('persists a workspace skin independently from deck hardware choices', () => {
    useTapeStore.setState({ deckSkin: 'midnight', appSkin: 'studio' })
    useTapeStore.getState().setAppSkin('retrofuturist')
    expect(useTapeStore.getState()).toMatchObject({ appSkin: 'retrofuturist', deckSkin: 'midnight' })
  })

  it('saves and restores bounded deck cosmetics without changing transport state', () => {
    useTapeStore.setState({ deckAlbumId: 'album-1', transport: 'playing' })
    useTapeStore.getState().applyDeckCosmetics({ skin: 'field-orange', trim: 'brass', illumination: 'blue', decal: 'service', wear: 2 })
    useTapeStore.getState().saveDeckPreset()
    useTapeStore.getState().applyDeckCosmetics({ skin: 'midnight', trim: 'black', illumination: 'green', decal: 'bolt', wear: 0 })
    useTapeStore.getState().applyDeckCosmetics(useTapeStore.getState().savedDeckPreset!)
    expect(useTapeStore.getState()).toMatchObject({ deckSkin: 'field-orange', deckTrim: 'brass', deckIllumination: 'blue', deckDecal: 'service', deckWear: 1, deckAlbumId: 'album-1', transport: 'playing' })
  })

  it('saves a reusable bounded case appearance without album-specific data', () => {
    useTapeStore.getState().saveCasePreset({
      presetId: 'custom', primaryColor: '#123456', secondaryColor: '#abcdef', paperColor: '#fedcba',
      imageMode: 'bordered', typography: 'mono', wear: 2
    })
    expect(useTapeStore.getState().savedCasePreset).toEqual({
      primaryColor: '#123456', secondaryColor: '#abcdef', paperColor: '#fedcba',
      imageMode: 'bordered', typography: 'mono', wear: 1
    })
  })

  it('loads and ejects a handmade blank tape through the studio', () => {
    useTapeStore.getState().loadMixtape('mix-1')
    expect(useTapeStore.getState()).toMatchObject({ view: 'player', deckMixtapeId: 'mix-1', deckAlbumId: null })

    useTapeStore.getState().eject()
    expect(useTapeStore.getState()).toMatchObject({ deckMixtapeId: 'mix-1', deckDoorOpen: true })
    useTapeStore.getState().eject()
    expect(useTapeStore.getState()).toMatchObject({ view: 'mixtape', deckMixtapeId: null })
  })

  it('locks playback while the deck door is open', () => {
    useTapeStore.setState({ deckAlbumId: 'album-1', deckDoorOpen: true, transport: 'stopped' })
    useTapeStore.getState().play()
    expect(useTapeStore.getState().transport).toBe('stopped')

    useTapeStore.getState().closeDeckDoor()
    useTapeStore.getState().play()
    expect(useTapeStore.getState().transport).toBe('playing')
  })

  it('clamps persisted playback calibration and stores a direction mode', () => {
    useTapeStore.getState().setPlaybackVolume(2)
    useTapeStore.getState().setPlaybackBalance(-2)
    useTapeStore.getState().setDirectionMode('repeat')
    expect(useTapeStore.getState()).toMatchObject({ playbackVolume: 1, playbackBalance: -1, directionMode: 'repeat' })
  })

  it('persists visualizer presentation controls and clamps intensity and scope zoom', () => {
    useTapeStore.getState().setVisualizerMode('classic')
    useTapeStore.getState().setVisualizerPalette('phosphor')
    useTapeStore.getState().setVisualizerIntensity(4)
    useTapeStore.getState().setScopeZoom(12)
    useTapeStore.getState().setVisualizerFps(24)
    expect(useTapeStore.getState()).toMatchObject({
      visualizerMode: 'classic',
      visualizerPalette: 'phosphor',
      visualizerIntensity: 1,
      scopeZoom: 8,
      visualizerFps: 24
    })
    useTapeStore.getState().setVisualizerIntensity(0)
    useTapeStore.getState().setScopeZoom(0)
    expect(useTapeStore.getState().visualizerIntensity).toBe(0.1)
    expect(useTapeStore.getState().scopeZoom).toBe(1)
  })

  it('stores a bounded preferred output device', () => {
    useTapeStore.getState().setOutputDeviceId('usb-dac')
    expect(useTapeStore.getState().outputDeviceId).toBe('usb-dac')
    useTapeStore.getState().setOutputDeviceId('')
    expect(useTapeStore.getState().outputDeviceId).toBe('default')
  })

  it('remaps transport shortcuts without creating ambiguous duplicate keys', () => {
    useTapeStore.getState().setShortcut('playPause', 'Space')
    expect(useTapeStore.getState().shortcuts.playPause).toBe('Space')
    useTapeStore.getState().setShortcut('nextTrack', 'Space')
    expect(useTapeStore.getState().shortcuts).toMatchObject({ nextTrack: 'Space', playPause: 'KeyL' })
    useTapeStore.getState().resetShortcuts()
    expect(useTapeStore.getState().shortcuts).toMatchObject({ previousTrack: 'KeyJ', playPause: 'KeyK', nextTrack: 'KeyL', resetCounter: 'Digit0' })
  })
})
