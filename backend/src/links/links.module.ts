import { Module } from '@nestjs/common'
import { LinkTokenService } from './link-token.service'
import { LinksService } from './links.service'

@Module({
  providers: [LinkTokenService, LinksService],
  exports: [LinkTokenService, LinksService],
})
export class LinksModule {}
