import { Global, Module } from '@nestjs/common'
import { PiiCryptoService } from './pii-crypto.service'

/** Global, so every module that touches personal data uses the same keys. */
@Global()
@Module({
  providers: [PiiCryptoService],
  exports: [PiiCryptoService],
})
export class PersonalDataModule {}
