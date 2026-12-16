import { Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto'

const ALGORITHM = 'aes-256-gcm'
const NONCE_BYTES = 12
const TAG_BYTES = 16
const KEY_BYTES = 32

export interface Encrypted {
  value: Buffer
  keyVersion: number
}

/**
 * Encrypts personal data (addresses, external subject IDs) before it's written, and makes the
 * lookup hashes that let CHOSEN match it without decrypting. Follows Notify's
 * encryption.service.ts: AES-256-GCM with a fresh 12-byte nonce for every value, stored as
 * nonce, then tag, then ciphertext. Here they're bytes for a `bytea` column rather than base64.
 *
 * Keys come from the environment (an OpenShift secret), never the repo or the database:
 * - `PII_ENCRYPTION_KEYS`: one or more `version:base64key` pairs, comma-separated, each key 32
 *   bytes. New values use the highest version; older ones stay so rows written with them can
 *   still be read while they're re-encrypted. Each row records its key version.
 * - `PII_HASH_KEY`: base64, at least 32 bytes. Long-lived: changing it means recalculating
 *   every hash.
 *
 * The service refuses to start without valid keys: a pod that can't read the data it holds, or
 * that hashes with the wrong key and so finds no one, is worse than one that won't start.
 */
@Injectable()
export class PiiCryptoService {
  private readonly keys = new Map<number, Buffer>()
  private readonly currentVersion: number
  private readonly hashKey: Buffer

  constructor(config: ConfigService) {
    for (const entry of config.getOrThrow<string>('PII_ENCRYPTION_KEYS').split(',')) {
      const [version, key] = parseKeyEntry(entry)
      this.keys.set(version, key)
    }
    this.currentVersion = Math.max(...this.keys.keys())
    this.hashKey = Buffer.from(config.getOrThrow<string>('PII_HASH_KEY'), 'base64')
    if (this.hashKey.length < KEY_BYTES) {
      throw new Error(`PII_HASH_KEY must be at least ${KEY_BYTES} bytes, base64-encoded`)
    }
  }

  encrypt(plaintext: string): Encrypted {
    const key = this.keyFor(this.currentVersion)
    const nonce = randomBytes(NONCE_BYTES)
    const cipher = createCipheriv(ALGORITHM, key, nonce)
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
    return {
      value: Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]),
      keyVersion: this.currentVersion,
    }
  }

  /** Throws if the value was altered: GCM's tag checks it. */
  decrypt(value: Buffer, keyVersion: number): string {
    const decipher = createDecipheriv(
      ALGORITHM,
      this.keyFor(keyVersion),
      value.subarray(0, NONCE_BYTES),
    )
    decipher.setAuthTag(value.subarray(NONCE_BYTES, NONCE_BYTES + TAG_BYTES))
    return Buffer.concat([
      decipher.update(value.subarray(NONCE_BYTES + TAG_BYTES)),
      decipher.final(),
    ]).toString('utf8')
  }

  /** HMAC-SHA256 as hex. Give it the normalised value, or it won't match the stored hash. */
  hash(normalised: string): string {
    return createHmac('sha256', this.hashKey).update(normalised, 'utf8').digest('hex')
  }

  private keyFor(version: number): Buffer {
    const key = this.keys.get(version)
    if (!key) {
      throw new Error(`No encryption key with version ${version} is configured`)
    }
    return key
  }
}

function parseKeyEntry(entry: string): [number, Buffer] {
  const match = /^\s*(\d+):(\S+)\s*$/.exec(entry)
  const key = match?.[2] ? Buffer.from(match[2], 'base64') : undefined
  if (!match || !key || key.length !== KEY_BYTES) {
    throw new Error(
      `PII_ENCRYPTION_KEYS must be comma-separated version:key pairs, each key ${KEY_BYTES} bytes base64-encoded`,
    )
  }
  return [Number(match[1]), key]
}
