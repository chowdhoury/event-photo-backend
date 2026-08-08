/**
 * Simple SQL migration runner.
 * Reads .sql files from the migrations directory and executes them in order.
 *
 * Usage: node src/db/migrate.js
 */

const fs = require('fs');
const path = require('path');
const { pool } = require('./index');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

async function runMigrations() {
  console.log('Starting database migration...\n');

  // Ensure migrations tracking table exists
  await pool.query(`
    CREATE TABLE IF NOT EXISTS _migrations (
      id SERIAL PRIMARY KEY,
      name VARCHAR(255) UNIQUE NOT NULL,
      executed_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  // Get already-executed migrations
  const { rows: executed } = await pool.query('SELECT name FROM _migrations ORDER BY id');
  const executedNames = new Set(executed.map((r) => r.name));

  // Read migration files sorted by name
  const files = fs.readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  if (files.length === 0) {
    console.log('No migration files found.');
    return;
  }

  let appliedCount = 0;

  for (const file of files) {
    if (executedNames.has(file)) {
      console.log(`  SKIP  ${file} (already applied)`);
      continue;
    }

    const filePath = path.join(MIGRATIONS_DIR, file);
    const sql = fs.readFileSync(filePath, 'utf-8');

    console.log(`  RUN   ${file}...`);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO _migrations (name) VALUES ($1)', [file]);
      await client.query('COMMIT');
      console.log(`  OK    ${file}`);
      appliedCount++;
    } catch (err) {
      await client.query('ROLLBACK');
      console.error(`  FAIL  ${file}`);
      console.error(`        ${err.message}`);
      throw err;
    } finally {
      client.release();
    }
  }

  console.log(`\nMigration complete. ${appliedCount} new migration(s) applied.`);
}

runMigrations()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('\nMigration failed:', err.message);
    process.exit(1);
  });
