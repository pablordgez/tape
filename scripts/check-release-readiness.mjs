const platform = process.argv.find((value) => value.startsWith('--platform='))?.slice('--platform='.length) ?? process.platform
const supported = new Set(['win32', 'darwin', 'linux'])

if (!supported.has(platform)) throw new Error(`Unsupported release platform: ${platform}`)

const required = ['TAPE_UPDATE_URL']
if (platform === 'win32') required.push('CSC_LINK', 'CSC_KEY_PASSWORD')
if (platform === 'darwin') required.push('CSC_LINK', 'CSC_KEY_PASSWORD', 'APPLE_ID', 'APPLE_APP_SPECIFIC_PASSWORD', 'APPLE_TEAM_ID')

const missing = required.filter((name) => !process.env[name]?.trim())
if (missing.length) throw new Error(`Release environment is incomplete for ${platform}: ${missing.join(', ')}`)

const update = new URL(process.env.TAPE_UPDATE_URL)
if (update.protocol !== 'https:' || update.username || update.password || update.search || update.hash) {
  throw new Error('TAPE_UPDATE_URL must be a credential-free HTTPS directory URL without a query or fragment.')
}

if (platform === 'darwin' && !/^[A-Z0-9]{10}$/.test(process.env.APPLE_TEAM_ID)) {
  throw new Error('APPLE_TEAM_ID must be a ten-character Apple Developer Team ID.')
}

console.log(`Protected release inputs are present and structurally valid for ${platform}. Secret values were not printed.`)
