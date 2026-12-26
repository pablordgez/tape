# Tape

Un cuarto con tus cintas. Tape convierte tu música local en casetes que se cogen de la estantería, se abren, se meten en la pletina y suenan.

No hay pantallas ni menús principales: hay **una sola habitación en 3D** y una cámara que se mueve por ella. La cinta que sacas de la balda es el mismo objeto que luego gira tras el cristal de la pletina.

## Ponerlo en marcha

Necesitas Node 22.13 o posterior y pnpm 11.

```sh
pnpm install
node node_modules/electron/install.js   # solo si pnpm no descargó Electron
pnpm dev
```

`pnpm package` deja la aplicación en `release/room/win-unpacked` y `pnpm dist` crea el instalador (sin firmar).

Los datos viven en `%APPDATA%/Tape Room`, aparte de los de la versión anterior. Tape **solo lee** tus archivos de música.

## Qué se puede hacer

| Sitio | |
|---|---|
| **Caja de zapatos** | Clic, o suelta una carpeta en la ventana, para añadir música. |
| **Estantería** | Arrastra para deslizar las baldas, escribe para buscar, clic para coger, doble clic para ponerla del tirón. |
| **En la mano** | Arrastra para girarla, clic para abrir la caja, clic en el casete para sacarlo. Gira un eje y rebobinas con un lápiz. |
| **Pletina doble** | Arrastra el casete hasta la puerta, o haz clic en el aparato con él en la mano. Si eliges una canción de la otra cara, la cinta sale, gira y vuelve a entrar. La rueda del volumen se gira por el borde; las pequeñas se deslizan arriba y abajo; todas admiten la rueda del ratón y, con un clic, abren un panel. Teclas, palancas y mandos son de verdad: mantén FF mientras suena y oirás pasar la cinta. |
| **Grabar** | Original en la A, mixtape en la B y REC. Solo se guardan canciones enteras y no se copia ningún archivo. |
| **Walkman** | Va por su cuenta y al acabar la cara te toca a ti darle la vuelta. |
| **Tele** | Seis canales que dibujan lo que suena. Doble clic en la pantalla para pegarte a ella. |
| **Mesa** | Cintas vírgenes, rotuladores, pegatinas, rotuladora, fotos y cinta adhesiva sobre la carátula y las etiquetas. |
| **Flexo, aplique, persiana, reloj** | Cambian la luz del cuarto. La ventana sigue la hora real salvo que digas otra cosa. |
| **Manual** (naranja, sobre el tablero) | Carpetas, sonido, pintura, acabado de los aparatos, calidad, accesibilidad y teclado. |

Cada cinta recuerda dónde se quedó bobinada. Las duraciones son las de verdad (C-46 a C-120): un disco va a la cinta más corta que lo admite, o a varias, y nunca se parte una canción.

### Teclado

`1`–`6` van a cada sitio. En la estantería, las flechas eligen, `Intro` coge y otro `Intro` pone. `Espacio` reproduce o pausa, `,` y `.` cambian de canción, `F` da la vuelta, `E` abre la pletina, `O` abre la caja, `D` lleva a la mesa, `M` pasa al modo mini y `Esc` deshace el último paso. Casi todas se pueden cambiar en el manual.

## Formatos

MP3, AAC/M4A, Ogg Vorbis, Opus, FLAC, WAV, AIFF y ALAC. Con el monitor en CLEAN y si la frecuencia de muestreo coincide con la de la salida, el cabezal entrega las muestras de la fuente sin tocarlas; el volumen y los tonos se aplican después.

## Cómo está hecho

```
desktop/    Electron: ventana, protocolo tape://, escaneo en un hilo aparte, SQLite
room/src/
  world/    escenario, luz por grupos, materiales, cámara, cielo, aire
  tape/     reglas de la cinta, imprenta de carátulas y el objeto 3D
  shelf/  hifi/  tv/  bench/     cada rincón del cuarto
  audio/    decodificador (worker), cabezal (worklet), ruidos mecánicos y ambiente
  house.ts  el ritual: quién tiene cada cinta y qué pasa al tocarla
  ui/       lo que flota: aparatitos de plástico, primos del Walkman
shared/     tipos comunes
workshop/   modelos del cuarto en Python para Blender, y el horneado de la luz
tools/      capturas, recorrido automático, música de prueba, icono
```

**El sonido es una cinta.** El cabezal lee PCM en una posición que avanza a la velocidad del motor. El tono que sube al arrancar, el frenazo de la pausa y el chillido del avance rápido salen de ahí.

**Los ruidos son grabaciones.** Pletinas, cajas, interruptores y papel de verdad, recortados e igualados por `workshop/sounds.mjs`. Cada golpe tiene varias tomas y nunca suena la misma dos veces seguidas.

**La luz está horneada por grupos.** Cycles calcula el rebote de cada lámpara por separado y lo guarda en un canal; la app los mezcla y tiñe en vivo, con sombras directas en tiempo real encima.

### Rehacer el cuarto

Los modelos ya vienen generados. Para cambiarlos hacen falta Blender 5.3 y ffmpeg:

```sh
pnpm assets:fetch     # materiales CC0 de Poly Haven
pnpm assets:build     # modela, hornea y empaqueta (con `blender` en el PATH)
pnpm assets:sounds    # descarga, recorta e iguala los ruidos
```

## Pruebas

```sh
pnpm test                      # reglas, agrupado, base de datos, decodificadores y cabezal
node tools/make-library.mjs    # música y carátulas inventadas en .work/musica (necesita ffmpeg)
pnpm build && pnpm e2e         # recorrido completo con ratón y teclado, fuera de pantalla y sin sonido
```

`TAPE_EXE=ruta/a/Tape.exe pnpm e2e` hace el mismo recorrido sobre la aplicación empaquetada.

## Créditos

Planta, flexo, maderas, pared, suelo y telas: [Poly Haven](https://polyhaven.com) (CC0). Tipografías de Fontsource (OFL). Ruidos y ambientes: grabaciones CC0 de Freesound, con sus autores en [CREDITOS.md](room/public/snd/CREDITOS.md). Carátulas opcionales: MusicBrainz y Cover Art Archive. Todo lo demás, incluida la música de bienvenida, se genera con el código de este repositorio.
