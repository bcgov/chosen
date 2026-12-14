import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common'
import { ApiBody, ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger'
import { clientActor, TenantClientRoutes } from '../api-clients/decorators/caller.decorator'
import { CurrentTenant } from '../api-clients/decorators/current-tenant.decorator'
import type { ServiceRequest } from '../api-clients/guards/service-client.guard'
import { ApiProblemResponses } from '../../common/problem/api-problem-responses.decorator'
import type { Tenant } from '../admin/tenants/entities/tenant.entity'
import { ContactsService } from './contacts.service'
import type { Contact } from './entities/contact.entity'
import { SubscriptionPresenter } from './subscription-presenter'
import { ContactListResponseDto } from './schemas/contact-list-response.dto'
import { ContactQueryDto } from './schemas/contact-query.dto'
import { ContactWithSubscriptionsResponseDto } from './schemas/contact-with-subscriptions-response.dto'
import { UnsubscribeAllRequestDto } from './schemas/unsubscribe-all-request.dto'

const CONTACT_ID_PARAM = {
  name: 'contactId',
  description: "The contact's ID, as returned in a subscription's `contactId`.",
  format: 'uuid',
  example: 'b41d7e92-5c3a-4a8b-9e06-1f2a3c4d5e6f',
}

@ApiTags('Contacts')
@TenantClientRoutes()
@Controller({ path: 'contacts', version: '1' })
export class ContactsController {
  constructor(
    private readonly contacts: ContactsService,
    private readonly present: SubscriptionPresenter,
  ) {}

  @Get()
  @ApiOperation({
    operationId: 'findContacts',
    summary: 'Find contacts by address or external subject ID',
    description:
      'Exact matches only. At least one of `address` or `externalSubjectId` is required.',
  })
  @ApiOkResponse({
    description: 'Matching contacts; usually one or none.',
    type: ContactListResponseDto,
  })
  @ApiProblemResponses(400)
  async find(
    @CurrentTenant() tenant: Tenant,
    @Query() query: ContactQueryDto,
  ): Promise<ContactListResponseDto> {
    const contacts = await this.contacts.find(tenant, query)
    return { items: contacts.map((contact) => this.present.contact(contact)) }
  }

  @Get(':contactId')
  @ApiOperation({ operationId: 'getContact', summary: 'Get a contact and all its subscriptions' })
  @ApiParam(CONTACT_ID_PARAM)
  @ApiOkResponse({ description: 'The contact.', type: ContactWithSubscriptionsResponseDto })
  @ApiProblemResponses(404)
  async get(
    @CurrentTenant() tenant: Tenant,
    @Param('contactId', ParseUUIDPipe) id: string,
  ): Promise<ContactWithSubscriptionsResponseDto> {
    return this.withSubscriptions(await this.contacts.get(tenant, id))
  }

  @Post(':contactId/unsubscribe-all')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'unsubscribeContactFromAll',
    summary: "Unsubscribe a contact from all of the tenant's topics",
  })
  @ApiParam(CONTACT_ID_PARAM)
  @ApiBody({ type: UnsubscribeAllRequestDto, required: false })
  @ApiOkResponse({
    description: 'The contact and its subscriptions, now unsubscribed.',
    type: ContactWithSubscriptionsResponseDto,
  })
  @ApiProblemResponses(400, 404)
  async unsubscribeAll(
    @CurrentTenant() tenant: Tenant,
    @Param('contactId', ParseUUIDPipe) id: string,
    @Body() body: UnsubscribeAllRequestDto,
    @Req() request: ServiceRequest,
  ): Promise<ContactWithSubscriptionsResponseDto> {
    const contact = await this.contacts.unsubscribeAll(tenant, id, {
      recordedBy: clientActor(request),
      actor: body?.actor,
      reason: body?.reason,
    })
    return this.withSubscriptions(contact)
  }

  private withSubscriptions(contact: Contact): ContactWithSubscriptionsResponseDto {
    return {
      ...this.present.contact(contact),
      subscriptions: contact.subscriptions.map((s) => this.present.subscription(s)),
    }
  }
}
