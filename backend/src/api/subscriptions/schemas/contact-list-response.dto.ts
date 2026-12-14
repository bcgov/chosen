import { ApiProperty, ApiSchema } from '@nestjs/swagger'
import { ContactResponseDto } from './contact-response.dto'

@ApiSchema({ name: 'ContactList', description: 'All of the contacts that match.' })
export class ContactListResponseDto {
  @ApiProperty({ description: 'The contacts that match.', type: [ContactResponseDto] })
  items!: ContactResponseDto[]
}
