import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import { initDatabase, seedPostgresData } from '../lib/db';

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('ERROR: DATABASE_URL is required in .env to seed PostgreSQL.');
    process.exit(1);
  }
  await initDatabase();
  await seedPostgresData();
  console.log('PostgreSQL database initialized and seeded cleanly.');
  process.exit(0);
}

main().catch((err) => {
  console.error('Seed error:', err);
  process.exit(1);
});
