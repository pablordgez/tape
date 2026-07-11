import { pathToFileURL } from 'node:url'

export interface RendererTrustOptions {
  developmentUrl?: string
  productionEntryPath: string
}

export function isTrustedRendererUrl(candidateUrl: string, options: RendererTrustOptions): boolean {
  try {
    const candidate = new URL(candidateUrl)
    if (options.developmentUrl) {
      const development = new URL(options.developmentUrl)
      return ['http:', 'https:'].includes(candidate.protocol) && candidate.origin === development.origin
    }

    const production = new URL(pathToFileURL(options.productionEntryPath).href)
    return candidate.protocol === 'file:'
      && candidate.host === production.host
      && candidate.pathname === production.pathname
  } catch {
    return false
  }
}
