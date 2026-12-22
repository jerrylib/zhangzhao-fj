import { Module } from '@nestjs/common'
import { HealthController } from './modules/health/health.controller'
import { DiscoveryController } from './modules/discovery/discovery.controller'
import { AdminController } from './modules/admin/admin.controller'
import { AdminStore } from './modules/admin/admin.store'

const demo = process.env.npm_lifecycle_event === 'dev' && process.env.NODE_ENV !== 'production'
  && (!process.env.HOST || process.env.HOST === '127.0.0.1')
const demoControllers = demo ? [require('./modules/demo-auth.controller').DemoAuthController] : []

@Module({
  controllers: [HealthController, DiscoveryController, AdminController, ...demoControllers],
  providers: [AdminStore],
})
export class AppModule {}
