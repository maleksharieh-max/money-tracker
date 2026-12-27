// Locks a message so only one phone can open it. This is the same recipe web push uses
// (RFC 8291 and RFC 8188), so one function serves both the push and the stored copy.

export type Lock = { p256dh: string; auth: string }

const utf8 = (s: string) => new TextEncoder().encode(s)

export const toText = (b: ArrayBuffer | Uint8Array): string =>
  btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export const toBytes = (s: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

function join(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}

async function hkdf(secret: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8))
}

const CURVE = { name: 'ECDH', namedCurve: 'P-256' }

/** `fixed` is only for checking this against the published example. */
export async function seal(message: string, to: Lock, fixed?: { keys: CryptoKeyPair; salt: Uint8Array<ArrayBuffer> }): Promise<Uint8Array<ArrayBuffer>> {
  const keys = fixed?.keys ?? ((await crypto.subtle.generateKey(CURVE, true, ['deriveBits'])) as CryptoKeyPair)
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16))
  const theirs = toBytes(to.p256dh)
  const mine = new Uint8Array((await crypto.subtle.exportKey('raw', keys.publicKey)) as ArrayBuffer)
  const theirKey = await crypto.subtle.importKey('raw', theirs, CURVE, false, [])
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: theirKey } as unknown as Parameters<typeof crypto.subtle.deriveBits>[0], keys.privateKey, 256))

  const secret = await hkdf(shared, toBytes(to.auth), join(utf8('WebPush: info\0'), theirs, mine), 32)
  const key = await hkdf(secret, salt, utf8('Content-Encoding: aes128gcm\0') as Uint8Array<ArrayBuffer>, 16)
  const nonce = await hkdf(secret, salt, utf8('Content-Encoding: nonce\0') as Uint8Array<ArrayBuffer>, 12)
  const aes = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt'])
  const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, join(utf8(message), new Uint8Array([2])))
  return join(salt, new Uint8Array([0, 0, 16, 0, mine.length]), mine, new Uint8Array(body))
}

const SIGN = { name: 'ECDSA', namedCurve: 'P-256' }
export type Signer = { publicKey: string; privateKey: JsonWebKey }

/** The relay's own signature, so Apple only takes messages for this app from this relay. */
export async function newSigner(): Promise<Signer> {
  const keys = (await crypto.subtle.generateKey(SIGN, true, ['sign', 'verify'])) as CryptoKeyPair
  return {
    publicKey: toText((await crypto.subtle.exportKey('raw', keys.publicKey)) as ArrayBuffer),
    privateKey: (await crypto.subtle.exportKey('jwk', keys.privateKey)) as JsonWebKey,
  }
}

export async function signFor(endpoint: string, signer: Signer, contact: string, now = Date.now()): Promise<string> {
  const part = (o: object) => toText(utf8(JSON.stringify(o)))
  const head = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: contact })}`
  const key = await crypto.subtle.importKey('jwk', signer.privateKey, SIGN, false, ['sign'])
  const mark = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(head))
  return `vapid t=${head}.${toText(mark)}, k=${signer.publicKey}`
}
