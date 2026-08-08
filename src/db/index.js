const { Pool } = require('pg');
const config = require('../config');

// Check if database host is local or remote to enable SSL accordingly
const isRemoteDb =
  config.databaseUrl &&
  !config.databaseUrl.includes('localhost') &&
  !config.databaseUrl.includes('127.0.0.1') &&
  !config.databaseUrl.includes('postgres:5432');

const pool = new Pool({
  connectionString: config.databaseUrl,
  ...(isRemoteDb ? { ssl: { rejectUnauthorized: false } } : {}),
});

pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL pool error:', err);
  process.exit(-1);
});

/**
 * Execute a parameterized SQL query.
 * @param {string} text - SQL query with $1, $2, ... placeholders
 * @param {Array} params - Parameter values
 * @returns {Promise<import('pg').QueryResult>}
 */
async function query(text, params) {
  const start = Date.now();
  const result = await pool.query(text, params);
  const duration = Date.now() - start;

  if (config.nodeEnv === 'development' && duration > 100) {
    console.log(`Slow query (${duration}ms):`, text.substring(0, 80));
  }

  return result;
}

/**
 * Get a client from the pool for transactions.
 * Caller must release the client when done.
 * @returns {Promise<import('pg').PoolClient>}
 */
async function getClient() {
  return pool.connect();
}

module.exports = { pool, query, getClient };
