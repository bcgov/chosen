import { createHmac } from 'node:crypto'
import type { ConfigService } from '@nestjs/config'
import { LinkPurpose, LinkTokenService } from './link-token.service'

const KEY_1 = Buffer.alloc(32, 1).toString('base64')
const KEY_2 = Buffer.alloc(32, 2).toString('base64')
const SUBSCRIPTION = '7c9e2a41-0b3d-4e6f-8a15-2d4c6b8e0f31'

const service = (keys: string) =>
  new LinkTokenService({ getOrThrow: () => keys } as unknown as ConfigService)

const unsubscribe = { purpose: LinkPurpose.UNSUBSCRIBE, subjectId: SUBSCRIPTION, tokenVersion: 3 }

describe('LinkTokenService', () => {
  it('signs a 52-character URL-safe token that verifies to the same claims', () => {
    const tokens = service(`1:${KEY_1}`)
    const token = tokens.sign(unsubscribe)
    expect(token).toMatch(/^[A-Za-z0-9_-]{52}$/)
    expect(tokens.verify(token)).toEqual(unsubscribe)
  })

  it('refuses a token with any byte changed', () => {
    const tokens = service(`1:${KEY_1}`)
    const bytes = Buffer.from(tokens.sign(unsubscribe), 'base64url')
    for (let i = 0; i < bytes.length; i++) {
      const tampered = Buffer.from(bytes)
      tampered[i] = tampered[i]! ^ 1
      expect(tokens.verify(tampered.toString('base64url'))).toBeNull()
    }
  })

  it('refuses a token signed with a key it does not hold', () => {
    const token = service(`1:${KEY_2}`).sign(unsubscribe)
    expect(service(`1:${KEY_1}`).verify(token)).toBeNull()
  })

  it('keeps verifying links signed with an older key, and signs new ones with the newest', () => {
    const old = service(`1:${KEY_1}`).sign(unsubscribe)
    const rotated = service(`1:${KEY_1},2:${KEY_2}`)
    expect(rotated.verify(old)).toEqual(unsubscribe)
    expect(service(`2:${KEY_2}`).verify(rotated.sign(unsubscribe))).toEqual(unsubscribe)
  })

  it('refuses a correctly signed token for a purpose it does not sign', () => {
    const payload = Buffer.from(
      Buffer.from(service(`1:${KEY_1}`).sign(unsubscribe), 'base64url').subarray(0, 23),
    )
    payload[2] = 2
    const signature = createHmac('sha256', Buffer.from(KEY_1, 'base64'))
      .update(payload)
      .digest()
      .subarray(0, 16)
    const token = Buffer.concat([payload, signature]).toString('base64url')
    expect(service(`1:${KEY_1}`).verify(token)).toBeNull()
  })

  it.each([
    ['', 'empty'],
    ['not-a-token', 'too short'],
    ['A'.repeat(52), 'the right length but not signed'],
    ['A'.repeat(51) + '=', 'not base64url'],
  ])('refuses %j (%s)', (token) => {
    expect(service(`1:${KEY_1}`).verify(token)).toBeNull()
  })

  it.each([
    ['nothing', ''],
    ['a key without a version', KEY_1],
    ['a short key', `1:${Buffer.alloc(16).toString('base64')}`],
    ['version 0', `0:${KEY_1}`],
    ['version 256', `256:${KEY_1}`],
  ])('refuses to start with %s', (_case, keys) => {
    expect(() => service(keys)).toThrow(/LINK_SIGNING_KEYS/)
  })

  it('refuses to sign for a subject that is not a UUID', () => {
    expect(() => service(`1:${KEY_1}`).sign({ ...unsubscribe, subjectId: 'x' })).toThrow()
  })
})
