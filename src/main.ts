import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { createApp } from './bootstrap';
import { loadConfig } from './config/app-config';
import { loadDotEnv } from './config/dotenv';

async function main() {
  loadDotEnv();
  const config = loadConfig();
  const app = await createApp(config);
  await app.listen(config.port);
  Logger.log(`Gatehouse API on http://localhost:${config.port}/api/v1  (docs: /api/docs)`, 'Bootstrap');
}

void main();
