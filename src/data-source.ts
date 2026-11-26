// Used by the TypeORM CLI: npm run migration:generate -- src/migrations/Name
import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { loadDotEnv } from './config/dotenv';
import { ENTITIES } from './entities';
import { MIGRATIONS } from './migrations';

loadDotEnv();

export default new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  entities: ENTITIES,
  migrations: MIGRATIONS,
});
