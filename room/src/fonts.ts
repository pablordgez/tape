import '@fontsource/m-plus-rounded-1c/latin-500.css'
import '@fontsource/m-plus-rounded-1c/latin-700.css'
import '@fontsource/m-plus-rounded-1c/latin-800.css'
import '@fontsource-variable/archivo/wdth.css'
import '@fontsource-variable/fraunces/index.css'
import '@fontsource/bebas-neue/400.css'
import '@fontsource/abril-fatface/400.css'
import '@fontsource/righteous/400.css'
import '@fontsource/monoton/400.css'
import '@fontsource/shrikhand/400.css'
import '@fontsource/audiowide/400.css'
import '@fontsource/courier-prime/700.css'
import '@fontsource/permanent-marker/400.css'
import '@fontsource/reenie-beanie/400.css'
import '@fontsource/nothing-you-could-do/400.css'
import '@fontsource/dseg7-classic/700.css'
import { FONTS } from './tape/look'

/** El canvas no espera a las fuentes: hay que traerlas antes de imprimir nada. */
export async function loadFonts() {
  const all = Object.values(FONTS).map((f) => `${f.weight} 20px ${f.css}`)
  all.push("500 20px 'Archivo Variable'", "700 20px 'DSEG7 Classic'")
  await Promise.all(all.map((f) => document.fonts.load(f, 'AÁñ0').catch(() => [])))
}
