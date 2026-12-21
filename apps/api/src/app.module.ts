import { Module } from '@nestjs/common'
import { HealthController } from './modules/health/health.controller'
import { DiscoveryController } from './modules/discovery/discovery.controller'
import { AdminController } from './modules/admin/admin.controller'
import { AdminStore } from './modules/admin/admin.store'

@Module({
  controllers: [HealthController, DiscoveryController, AdminController],
  providers: [AdminStore],
})
export class AppModule {}
