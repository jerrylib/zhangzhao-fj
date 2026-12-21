import { Module } from '@nestjs/common'
import { HealthController } from './modules/health/health.controller'
import { DiscoveryController } from './modules/discovery/discovery.controller'

@Module({
  controllers: [HealthController, DiscoveryController],
})
export class AppModule {}
