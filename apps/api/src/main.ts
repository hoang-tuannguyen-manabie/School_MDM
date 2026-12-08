import 'reflect-metadata';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.enableCors({
    origin: true,
    credentials: true,
  });
  app.setGlobalPrefix('api/v1');

  const webDistDir = process.env.SCHOOL_MDM_WEB_DIST?.trim();
  if (webDistDir && fs.existsSync(path.join(webDistDir, 'index.html'))) {
    app.useStaticAssets(webDistDir);
    const httpInstance = app.getHttpAdapter().getInstance();
    httpInstance.use((req: Request, res: Response, next: NextFunction) => {
      if (
        req.method === 'GET' &&
        !req.path.startsWith('/api') &&
        !req.path.startsWith('/socket.io')
      ) {
        res.sendFile(path.join(webDistDir, 'index.html'));
        return;
      }
      next();
    });
  }

  const port = Number(process.env.API_PORT ?? 4000);
  const host = process.env.API_HOST ?? '0.0.0.0';
  await app.listen(port, host);
  console.log(`[School MDM API] Running on http://${host}:${port}/api/v1`);
}

void bootstrap();
