import { Controller, Get } from '@nestjs/common'
import { HealthCheck, HealthCheckService, TypeOrmHealthIndicator } from '@nestjs/terminus'
import { Public } from './common/decorators/public.decorator'

@Public()
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly db: TypeOrmHealthIndicator,
  ) {}

  /** Readiness: the pod can serve requests, which needs the database. */
  @Get()
  @HealthCheck()
  check() {
    return this.health.check([() => this.db.pingCheck('database')])
  }

  /**
   * Liveness: the process is up. It deliberately doesn't check the database, so an outage
   * there takes pods out of service (readiness) instead of restarting them all.
   */
  @Get('live')
  live() {
    return { status: 'ok' }
  }
}
