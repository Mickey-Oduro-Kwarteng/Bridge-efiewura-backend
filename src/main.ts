import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { createApp } from './bootstrap';
import { loadConfig } from './config/app-config';
import { loadDotEnv } from './config/dotenv';

async function main() {
  loadDotEnv();
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    // A config mistake should read as one clear line, not a stack trace.
    console.error(JSON.stringify({ level: 60, msg: 'invalid configuration', error: (err as Error).message }));
    process.exit(1);
  }
  const app = await createApp(config);
  await app.listen(config.port);
  new Logger('Bootstrap').log({ msg: 'started', url: `http://localhost:${config.port}/api/v1`, env: config.env, swagger: config.swagger });
}

void main();
