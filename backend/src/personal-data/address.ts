import { BadRequestException } from '@nestjs/common'
import { isEmail } from 'class-validator'
import { parsePhoneNumberFromString } from 'libphonenumber-js'
import { Channel } from '../common/channel.enum'
import type { ProblemBody } from '../common/problem/problem.filter'

const MAX_EMAIL_LENGTH = 320

/**
 * An address in the one form it's stored, hashed and compared in: E.164 for phone numbers,
 * trimmed and lower-cased for email. Hashing anything else would silently fail to match.
 *
 * Phone numbers without a country code are read as Canadian. Returns `null` if the value isn't
 * an address on that channel.
 */
export function normaliseAddress(channel: Channel, raw: string): string | null {
  if (channel === Channel.EMAIL) {
    const email = raw.trim().toLowerCase()
    return email.length <= MAX_EMAIL_LENGTH && isEmail(email) ? email : null
  }
  const phone = parsePhoneNumberFromString(raw.trim(), 'CA')
  return phone?.isValid() ? phone.number : null
}

/** Like normaliseAddress, but a value that isn't an address is a 400 naming `field`. */
export function requireAddress(channel: Channel, raw: string, field = 'address'): string {
  const address = normaliseAddress(channel, raw)
  if (address === null) {
    const body: ProblemBody = {
      detail: "The address isn't valid.",
      errors: [
        {
          field,
          message:
            channel === Channel.EMAIL
              ? 'must be an email address'
              : 'must be a phone number, such as +12505550123',
        },
      ],
    }
    throw new BadRequestException(body)
  }
  return address
}

/** An address that's safe to log: enough to tell two apart, not enough to contact anyone. */
export function maskAddress(address: string): string {
  const at = address.indexOf('@')
  if (at > 0) {
    const name = address.slice(0, at)
    return `${name[0]}***${name.length > 1 ? name.at(-1) : ''}${address.slice(at)}`
  }
  return `${address.slice(0, 5)}***${address.slice(-4)}`
}

/** For lookups by address without a channel: email addresses have an @, phone numbers don't. */
export function guessChannel(address: string): Channel {
  return address.includes('@') ? Channel.EMAIL : Channel.SMS
}
