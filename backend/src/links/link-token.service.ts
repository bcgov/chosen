import { Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * What a link lets its holder do. Stored as one byte in the token, so never renumber these.
 * Only unsubscribe links are signed: confirm, manage and resubscribe links are short-lived and
 * single use, so they're stored as `action_token` rows instead (docs/data-model.md).
 */
export enum LinkPurpose {
  UNSUBSCRIBE = 1,
}

export interface LinkClaims {
  purpose: LinkPurpose
  /** The subscription the link is for. */
  subjectId: string
  /** The subject's token version when the link was made; bumping it cancels the link. */
  tokenVersion: number
}

const FORMAT = 1
const PAYLOAD_BYTES = 23 // format, key version, purpose, 16-byte UUID, 4-byte token version
const SIGNATURE_BYTES = 16
const MIN_KEY_BYTES = 32
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PURPOSES = new Set<number>(Object.values(LinkPurpose).filter((v) => typeof v === 'number'))

/**
 * Signs and checks the tokens in unsubscribe links. They're signed, not stored, because
 * get_recipients would otherwise write a row for every recipient on every send, and they don't
 * expire, because unsubscribe links sit in inboxes for years. A link stops working when the
 * subscription's token version moves on.
 *
 * A token is base64url of 23 bytes of claims and the first 16 bytes of their HMAC-SHA256:
 * 52 characters, short enough for a text message. The purpose is signed with the rest, so a
 * token can never be taken for some other kind of link added later.
 *
 * `LINK_SIGNING_KEYS` holds `version:base64key` pairs, comma-separated, versions 1 to 255,
 * each key at least 32 bytes. New tokens use the highest version; older keys stay so links
 * already sent keep working. Removing a key cancels every link signed with it.
 */
@Injectable()
export class LinkTokenService {
  private readonly keys = new Map<number, Buffer>()
  private readonly currentVersion: number

  constructor(config: ConfigService) {
    for (const entry of config.getOrThrow<string>('LINK_SIGNING_KEYS').split(',')) {
      const [version, key] = parseKeyEntry(entry)
      this.keys.set(version, key)
    }
    this.currentVersion = Math.max(...this.keys.keys())
  }

  sign(claims: LinkClaims): string {
    if (!UUID.test(claims.subjectId)) throw new Error('subjectId must be a UUID')
    const payload = Buffer.alloc(PAYLOAD_BYTES)
    payload.writeUInt8(FORMAT, 0)
    payload.writeUInt8(this.currentVersion, 1)
    payload.writeUInt8(claims.purpose, 2)
    Buffer.from(claims.subjectId.replace(/-/g, ''), 'hex').copy(payload, 3)
    payload.writeUInt32BE(claims.tokenVersion, 19)
    const signature = this.signatureOf(payload, this.currentVersion)
    return Buffer.concat([payload, signature]).toString('base64url')
  }

  /** The claims, or `null` for anything that isn't a token CHOSEN signed with a key it holds. */
  verify(token: string): LinkClaims | null {
    if (!/^[A-Za-z0-9_-]{52}$/.test(token)) return null
    const bytes = Buffer.from(token, 'base64url')
    const payload = bytes.subarray(0, PAYLOAD_BYTES)
    const keyVersion = payload.readUInt8(1)
    if (payload.readUInt8(0) !== FORMAT || !this.keys.has(keyVersion)) return null
    const expected = this.signatureOf(payload, keyVersion)
    if (!timingSafeEqual(expected, bytes.subarray(PAYLOAD_BYTES))) return null
    const purpose = payload.readUInt8(2)
    if (!PURPOSES.has(purpose)) return null
    const hex = payload.subarray(3, 19).toString('hex')
    return {
      purpose: purpose as LinkPurpose,
      subjectId: `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`,
      tokenVersion: payload.readUInt32BE(19),
    }
  }

  private signatureOf(payload: Buffer, keyVersion: number): Buffer {
    const key = this.keys.get(keyVersion)!
    return createHmac('sha256', key).update(payload).digest().subarray(0, SIGNATURE_BYTES)
  }
}

function parseKeyEntry(entry: string): [number, Buffer] {
  const match = /^\s*(\d{1,3}):(\S+)\s*$/.exec(entry)
  const version = Number(match?.[1])
  const key = match?.[2] ? Buffer.from(match[2], 'base64') : undefined
  if (!match || !key || key.length < MIN_KEY_BYTES || version < 1 || version > 255) {
    throw new Error(
      `LINK_SIGNING_KEYS must be comma-separated version:key pairs, versions 1 to 255, each key at least ${MIN_KEY_BYTES} bytes base64-encoded`,
    )
  }
  return [version, key]
}
