import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { JwtAuthGuard } from './auth.guard';
import { AuthRepositoryPort, InMemoryAuthRepository } from './auth.repository';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';
import { PostgresAuthRepository } from './postgres-auth.repository';
import { TokenService } from './token.service';

@Module({
  controllers: [AuthController],
  providers: [
    PasswordService,
    TokenService,
    AuthService,
    JwtAuthGuard,
    InMemoryAuthRepository,
    PostgresAuthRepository,
    {
      provide: AuthRepositoryPort,
      useExisting: PostgresAuthRepository,
    },
  ],
  exports: [AuthService, TokenService, PasswordService, JwtAuthGuard, AuthRepositoryPort],
})
export class AuthModule {}
