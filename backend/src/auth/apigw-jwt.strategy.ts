import { Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { PassportStrategy } from '@nestjs/passport'
import { passportJwtSecret } from 'jwks-rsa'
import { ExtractJwt, Strategy } from 'passport-jwt'
import type { KeycloakToken } from './keycloak-token'
import { APIGW_JWT } from './keycloak-token'

/**
 * Verifies a service's token from BC Gov SSO's `apigw` realm: the client-credentials tokens
 * tenant apps and Notify get for the credentials CHOSEN issued them. It checks the signature,
 * expiry, issuer (APIGW_ISSUER) and audience (APIGW_AUDIENCE, CHOSEN's gateway in this
 * environment, e.g. `ap-gw-a88e8-default-dev`).
 *
 * Kong has already checked the token; CHOSEN checks it again so a request that somehow avoids
 * the gateway is still refused. Who the caller is comes afterwards, from the `azp` claim (see
 * ServiceClientGuard).
 *
 * As with KeycloakJwtStrategy, both settings are required with no fallback, and
 * APIGW_JWKS_URI is for local development only.
 */
@Injectable()
export class ApigwJwtStrategy extends PassportStrategy(Strategy, APIGW_JWT) {
  constructor(config: ConfigService) {
    const issuer = config.getOrThrow<string>('APIGW_ISSUER')
    super({
      secretOrKeyProvider: passportJwtSecret({
        cache: true,
        rateLimit: true,
        jwksRequestsPerMinute: 5,
        jwksUri: config.get<string>('APIGW_JWKS_URI') || `${issuer}/protocol/openid-connect/certs`,
      }),
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      issuer,
      audience: config.getOrThrow<string>('APIGW_AUDIENCE'),
      algorithms: ['RS256'],
    })
  }

  validate(payload: KeycloakToken): KeycloakToken {
    return payload
  }
}
