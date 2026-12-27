// Opens what the relay locked. Only this phone has the key, and it can't be copied out of the browser.
// The matching half is relay/src/seal.ts.

export type Lock = { p256dh: string; auth: string }

export const toText = (b: ArrayBuffer | Uint8Array): string =>
  btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export const toBytes = (s: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
export const randomText = (bytes: number) => toText(crypto.getRandomValues(new Uint8Array(bytes)))

const CURVE = { name: 'ECDH', namedCurve: 'P-256' }

/** A new lock. The relay gets the lock, the key stays here. */
export async function newLock(): Promise<{ lock: Lock; key: CryptoKey }> {
  const pair = await crypto.subtle.generateKey(CURVE, false, ['deriveBits'])
  return { lock: { p256dh: toText(await crypto.subtle.exportKey('raw', pair.publicKey)), auth: randomText(16) }, key: pair.privateKey }
}

async function hkdf(secret: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8))
}

export async function open(sealed: string, lock: Lock, key: CryptoKey): Promise<string> {
  const all = toBytes(sealed)
  const salt = all.slice(0, 16)
  const theirs = all.slice(21, 21 + all[20])
  const body = all.slice(21 + all[20])
  const label = (s: string) => new TextEncoder().encode(s) as Uint8Array<ArrayBuffer>
  const from = await crypto.subtle.importKey('raw', theirs, CURVE, false, [])
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: from }, key, 256))
  const secret = await hkdf(shared, toBytes(lock.auth), new Uint8Array([...label('WebPush: info\0'), ...toBytes(lock.p256dh), ...theirs]), 32)
  const aes = await crypto.subtle.importKey('raw', await hkdf(secret, salt, label('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt'])
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: await hkdf(secret, salt, label('Content-Encoding: nonce\0'), 12) }, aes, body))
  return new TextDecoder().decode(plain.slice(0, plain.lastIndexOf(2)))
}
