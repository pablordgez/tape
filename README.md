# Tape

A music player for Windows that turns your local albums into cassettes in a 3D room. Pick a tape from the shelf, open the case, put it in the deck and press play.

**[Download the latest version](https://github.com/pablordgez/tape/releases/latest)**

![The room: a cassette shelf on the wall, a double deck with speakers, a TV and a desk by the window](docs/screenshots/room.jpg)

There is no track table or main menu. You move around a single room, and the tape you take from the shelf is the same one that turns behind the deck's glass. Tape works offline and only reads your music files: it never moves, changes or deletes them.

## Install

Download one of these from the [releases page](https://github.com/pablordgez/tape/releases/latest):

- **Tape-Setup**: installs Tape on your computer.
- **Tape-Portable**: a single file that runs without installing. It takes longer to open, because it unpacks itself every time.

The files are not signed, so Windows may show a SmartScreen warning. Choose **More info → Run anyway** to continue.

The interface is in English or Spanish, following your system language. You can change it in the settings.

## Getting started

1. Click the shoebox on the left of the desk and choose your music folder, or drop a folder onto the window. Until then, there is a welcome tape to try.
2. On the shelf, click a tape to pick it up, or double-click to play it straight away.
3. Click the case to open it, then click the cassette to take it out.
4. Drag the cassette to the deck, or click the deck, and press **PLAY**.

Tape reads MP3, AAC/M4A, Ogg Vorbis, Opus, FLAC, ALAC, WAV and AIFF. Each album goes on the shortest cassette that fits it, from C-46 to C-120, or on several. Songs are never split.

## Around the room

**Shelf:** type to search, sort by artist, title, year or colour, and drag to slide along.

![The shelf full of cassettes, with the search box and sorting options](docs/screenshots/shelf.jpg)

**In your hand:** drag to turn the case around. The J-card lists the songs on each side, and you can choose one from the list.

![An open case with the J-card on the left and the cassette on the right](docs/screenshots/case.jpg)

**Deck:** the keys, switches and knobs all work. Hold fast-forward while playing to hear the tape rush past. To make a mixtape, put the original in A and a blank tape in B, and press **REC**. No audio files are copied.

![The double cassette deck playing a tape, with VU meters and a volume knob](docs/screenshots/deck.jpg)

**Desk:** decorate the J-card and labels with markers, stickers, a label maker, photos and washi tape. Mixtapes start here too.

![A J-card on the cutting mat, decorated with stickers and an embossed label](docs/screenshots/desk.jpg)

**TV:** six channels that draw whatever is playing.

![An old television showing an oscilloscope](docs/screenshots/tv.jpg)

There is also a Walkman, where you turn the tape over yourself, and a mini mode that stays on top of other windows. The lamps, blinds and clock change the light in the room.

### Deck switches

| Switch | What it does |
| --- | --- |
| Tape type | I, II or IV: from more hiss and softer treble to the cleanest sound. Only applies when Monitor is set to TAPE. |
| Reverse | At the end of a side: 1 stops, 2 continues on side B, ∞ keeps going round. |
| Monitor | CLEAN plays the file as it is. TAPE adds the sound of a cassette. |
| Dubbing | Recording speed: normal or high. |

### Keyboard

| Key | Action |
| --- | --- |
| `1`–`6` | Go to the room, shelf, deck, Walkman, TV or desk |
| Arrows, `Enter` | Choose a tape on the shelf, pick it up, play it |
| `Space` | Play or pause |
| `,` `.` | Previous or next song |
| `F` | Turn the tape over |
| `O` / `E` | Open the case / the deck door |
| `D` | Take the tape to the desk |
| `M` | Mini mode |
| `Esc` | Go back one step |

Some of these can be changed in the settings.

## Privacy

There are no accounts and no tracking. Tape connects to the internet only if you turn on online covers and search for one: it then sends the artist and album title to MusicBrainz. Your library, mixtapes and decorations are stored in `%APPDATA%\Tape Room`.

## Run it from source

You need [Node.js](https://nodejs.org/) 22.13 or newer and [pnpm](https://pnpm.io/) 11.

```sh
git clone https://github.com/pablordgez/tape.git
cd tape
pnpm install
pnpm dev
```

`pnpm test` runs the tests and `pnpm dist` builds the Windows files. Tape is built with Electron, TypeScript and three.js. It has only been tested on Windows. See [docs/development.md](docs/development.md) for how it works and how to rebuild the room.

## License

[MIT](LICENSE). The room uses CC0 materials and models from [Poly Haven](https://polyhaven.com) and CC0 recordings from Freesound, [credited here](room/public/snd/CREDITOS.md). Bundled libraries and fonts keep their own licenses, listed in [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt).
