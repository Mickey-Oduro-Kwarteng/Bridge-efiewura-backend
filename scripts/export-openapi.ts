/**
 * Writes the OpenAPI (Swagger) spec to docs/openapi.json so the frontend can build against it
 * without running the API. Needs the database from .env (the app boots but serves nothing).
 *
 *   npm run openapi
 */
import 'reflect-metadata';
import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { SwaggerModule } from '@nestjs/swagger';
import { createApp, swaggerConfig } from '../src/bootstrap';
import { loadConfig } from '../src/config/app-config';
import { loadDotEnv } from '../src/config/dotenv';

async function main() {
  loadDotEnv();
  const config = loadConfig({ ...process.env, NODE_ENV: process.env.NODE_ENV ?? 'development', RUN_MIGRATIONS: 'false' } as Record<string, string>);
  const app = await createApp(config);
  await app.init();
  const doc = SwaggerModule.createDocument(app, swaggerConfig());
  const out = join(__dirname, '..', 'docs', 'openapi.json');
  mkdirSync(join(__dirname, '..', 'docs'), { recursive: true });
  writeFileSync(out, JSON.stringify(doc, null, 2) + '\n');
  const ops = Object.values(doc.paths).reduce((n, p) => n + Object.keys(p).length, 0);
  console.log(`wrote ${out} (${ops} endpoints)`);
  await app.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
