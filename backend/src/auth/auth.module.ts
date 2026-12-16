import { Module } from '@nestjs/common'
import { PassportModule } from '@nestjs/passport'
import { ApigwJwtStrategy } from './apigw-jwt.strategy'
import { KeycloakJwtStrategy } from './keycloak-jwt.strategy'

@Module({
  imports: [PassportModule],
  providers: [KeycloakJwtStrategy, ApigwJwtStrategy],
  exports: [PassportModule],
})
export class AuthModule {}
