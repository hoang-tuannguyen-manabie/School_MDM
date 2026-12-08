import { Global, Module } from '@nestjs/common';
import { SchoolModule } from '../school/school.module';
import { RealtimeGateway } from './realtime.gateway';

@Global()
@Module({
  imports: [SchoolModule],
  providers: [RealtimeGateway],
  exports: [RealtimeGateway],
})
export class RealtimeModule {}
