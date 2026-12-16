import { ConfigService } from '@nestjs/config'
import { PiiCryptoService } from './pii-crypto.service'

const key = (byte: number) => Buffer.alloc(32, byte).toString('base64')
const HASH_KEY = key(9)

function service(keys: string, hashKey = HASH_KEY) {
  return new PiiCryptoService(
    new ConfigService({ PII_ENCRYPTION_KEYS: keys, PII_HASH_KEY: hashKey }),
  )
}

describe('PiiCryptoService', () => {
  it('decrypts what it encrypts, with a fresh nonce each time', () => {
    const crypto = service(`1:${key(1)}`)
    const a = crypto.encrypt('+12505550123')
    const b = crypto.encrypt('+12505550123')
    expect(a.value.equals(b.value)).toBe(false)
    expect(a.value.toString('utf8')).not.toContain('2505550123')
    expect(crypto.decrypt(a.value, a.keyVersion)).toBe('+12505550123')
  })

  it('refuses a value that was altered', () => {
    const crypto = service(`1:${key(1)}`)
    const { value, keyVersion } = crypto.encrypt('person@example.com')
    value[value.length - 1] = value.at(-1)! ^ 0xff
    expect(() => crypto.decrypt(value, keyVersion)).toThrow()
  })

  it('encrypts with the newest key and still reads values written with an older one', () => {
    const old = service(`1:${key(1)}`).encrypt('person@example.com')
    const rotated = service(`1:${key(1)},2:${key(2)}`)
    expect(rotated.encrypt('x').keyVersion).toBe(2)
    expect(rotated.decrypt(old.value, 1)).toBe('person@example.com')
    expect(() => rotated.decrypt(old.value, 3)).toThrow(/version 3/)
  })

  it('hashes the same value the same way, and different values differently', () => {
    const crypto = service(`1:${key(1)}`)
    expect(crypto.hash('+12505550123')).toBe(crypto.hash('+12505550123'))
    expect(crypto.hash('+12505550123')).not.toBe(crypto.hash('+12505550124'))
    expect(crypto.hash('+12505550123')).toMatch(/^[0-9a-f]{64}$/)
    // The hash depends on the key, so a leaked hash can't be matched against guesses without it.
    expect(service(`1:${key(1)}`, key(8)).hash('+12505550123')).not.toBe(
      crypto.hash('+12505550123'),
    )
  })

  it.each([
    ['no version', key(1)],
    ['a short key', `1:${Buffer.alloc(16).toString('base64')}`],
    ['an empty list', ''],
  ])('refuses to start with %s in PII_ENCRYPTION_KEYS', (_case, keys) => {
    expect(() => service(keys)).toThrow(/PII_ENCRYPTION_KEYS/)
  })

  it('refuses to start with a short hash key', () => {
    expect(() => service(`1:${key(1)}`, Buffer.alloc(16).toString('base64'))).toThrow(
      /PII_HASH_KEY/,
    )
  })
})
