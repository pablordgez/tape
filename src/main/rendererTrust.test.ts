import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'
import { isTrustedRendererUrl } from './rendererTrust'

describe('renderer URL trust boundary', () => {
  const entry = join(process.cwd(), 'out', 'renderer', 'index.html')

  it('accepts only the packaged renderer entry point, including its visualizer query', () => {
    const trusted = pathToFileURL(entry)
    expect(isTrustedRendererUrl(trusted.href, { productionEntryPath: entry })).toBe(true)
    trusted.searchParams.set('surface', 'visualizer')
    expect(isTrustedRendererUrl(trusted.href, { productionEntryPath: entry })).toBe(true)
    expect(isTrustedRendererUrl(pathToFileURL(join(process.cwd(), 'untrusted.html')).href, { productionEntryPath: entry })).toBe(false)
  })

  it('matches the development origin exactly instead of accepting URL prefixes', () => {
    const options = { developmentUrl: 'http://localhost:5173/', productionEntryPath: entry }
    expect(isTrustedRendererUrl('http://localhost:5173/?surface=visualizer', options)).toBe(true)
    expect(isTrustedRendererUrl('http://localhost:5173.evil.example/', options)).toBe(false)
    expect(isTrustedRendererUrl('https://localhost:5173/', options)).toBe(false)
    expect(isTrustedRendererUrl('not a URL', options)).toBe(false)
  })
})
