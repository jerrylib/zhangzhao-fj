import { Module } from '@nestjs/common'
import { HealthController } from './modules/health/health.controller'
import { DiscoveryController } from './modules/discovery/discovery.controller'
import { AdminController } from './modules/admin/admin.controller'
import { AdminStore } from './modules/admin/admin.store'
import { MemberController } from './modules/member.controller'
import { MemberSms } from './modules/member-sms'
import { MemberPhones } from './modules/member-phones'
import { TrainingController } from './modules/training.controller'
import { PublisherController } from './modules/publisher.controller'

@Module({
  controllers: [HealthController, DiscoveryController, AdminController, MemberController, TrainingController, PublisherController],
  providers: [AdminStore, MemberSms, MemberPhones],
})
export class AppModule {}
