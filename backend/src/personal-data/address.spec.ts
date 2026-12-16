import { BadRequestException } from '@nestjs/common'
import { Channel } from '../common/channel.enum'
import { maskAddress, normaliseAddress, requireAddress } from './address'

describe('normaliseAddress', () => {
  it.each([
    ['+12505550123', '+12505550123'],
    ['250-555-0123', '+12505550123'],
    ['(250) 555 0123', '+12505550123'],
    ['1 250 555 0123', '+12505550123'],
    ['  +1 250.555.0123 ', '+12505550123'],
  ])('writes the phone number %j as %j', (raw, expected) => {
    expect(normaliseAddress(Channel.SMS, raw)).toBe(expected)
  })

  it.each(['12345', 'not a number', '+1 000 000 0000', 'person@example.com'])(
    'refuses %j as a phone number',
    (raw) => {
      expect(normaliseAddress(Channel.SMS, raw)).toBeNull()
    },
  )

  it('trims and lower-cases email addresses', () => {
    expect(normaliseAddress(Channel.EMAIL, '  Person@Example.COM ')).toBe('person@example.com')
  })

  it.each(['person', 'person@', '+12505550123', `${'a'.repeat(310)}@example.com`])(
    'refuses %j as an email address',
    (raw) => {
      expect(normaliseAddress(Channel.EMAIL, raw)).toBeNull()
    },
  )
})

describe('requireAddress', () => {
  it('names the field in the 400', () => {
    try {
      requireAddress(Channel.SMS, 'nope')
      expect.unreachable()
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException)
      expect((error as BadRequestException).getResponse()).toMatchObject({
        errors: [{ field: 'address' }],
      })
    }
  })
})

describe('maskAddress', () => {
  it('keeps enough to tell addresses apart, not enough to use them', () => {
    expect(maskAddress('+12505550123')).toBe('+1250***0123')
    expect(maskAddress('person@example.com')).toBe('p***n@example.com')
    expect(maskAddress('p@example.com')).toBe('p***@example.com')
  })
})
