import 'reflect-metadata';
// Loads .env before any other module reads process.env.
import { appConfig } from './config/constants';
import fs from 'node:fs';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Lets Nest run onModuleDestroy (closing DuckDB files) on Ctrl+C.
  app.enableShutdownHooks();

  // The chat UI is served from the same server, so one command runs everything.
  const webFolderExists = fs.existsSync(appConfig.webFolder);
  if (webFolderExists) {
    app.useStaticAssets(appConfig.webFolder);
  } else {
    console.log('Chat UI not built (run npm run build:web); only POST /chat is served');
  }

  await app.listen(appConfig.port);
  console.log(`Server listening on http://localhost:${appConfig.port}`);
}

bootstrap();
