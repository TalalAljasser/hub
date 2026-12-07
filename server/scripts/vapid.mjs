// Creates the VAPID key pair that identifies Hub to Apple's and Google's push services.
// The private key goes to .vapid.json (git-ignored) and then into a Worker secret:
//   node scripts/vapid.mjs
//   npx wrangler secret put VAPID_PRIVATE_JWK < .vapid-private.json
import { existsSync, writeFileSync } from 'node:fs'

if (existsSync('.vapid.json')) {
  console.error('.vapid.json already exists; delete it first to make new keys (every device would need to turn reminders on again).')
  process.exit(1)
}
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
const publicKey = Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('base64url')
const { kty, crv, d, x, y } = await crypto.subtle.exportKey('jwk', pair.privateKey)
writeFileSync('.vapid.json', JSON.stringify({ publicKey, privateJwk: { kty, crv, d, x, y } }, null, 2), { mode: 0o600 })
writeFileSync('.vapid-private.json', JSON.stringify({ kty, crv, d, x, y }), { mode: 0o600 })
console.log('Public key (put in wrangler.toml and the app’s .env):')
console.log(publicKey)
