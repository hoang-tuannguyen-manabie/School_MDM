import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ApplicationsModule } from './applications/applications.module';
import { AuthModule } from './auth/auth.module';
import { CommandsModule } from './commands/commands.module';
import { validateApiEnvironment } from './config/env.validation';
import { DashboardModule } from './dashboard/dashboard.module';
import { DatabaseModule } from './database/database.module';
import { DevicesModule } from './devices/devices.module';
import { HealthController } from './health/health.controller';
import { MdmModule } from './mdm/mdm.module';
import { PoliciesModule } from './policies/policies.module';
import { RealtimeModule } from './realtime/realtime.module';
import { SchoolModule } from './school/school.module';
import { SessionsModule } from './sessions/sessions.module';

const envFilePaths = [
  process.env.SCHOOL_MDM_USER_ENV_PATH,
  process.env.SCHOOL_MDM_BUNDLED_ENV_PATH,
  '../../.env',
  '../.env',
  '.env',
].filter((p): p is string => Boolean(p));

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: envFilePaths,
      validate: validateApiEnvironment,
    }),
    DatabaseModule,
    AuthModule,
    SchoolModule,
    MdmModule,
    DevicesModule,
    CommandsModule,
    ApplicationsModule,
    PoliciesModule,
    RealtimeModule,
    SessionsModule,
    DashboardModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
