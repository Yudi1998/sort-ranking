const mysql = require('mysql2/promise');
const logger = require('../utils/logger');

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'sportic1_result',
  waitForConnections: true,
  connectionLimit: parseInt(process.env.DB_CONNECTION_LIMIT) || 10,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0,
  connectTimeout: 10000,
  acquireTimeout: 10000,
  timeout: 60000
});

// Test connection
pool.getConnection()
  .then(conn => {
    logger.info(`✅ MySQL connected: ${process.env.DB_NAME}`);
    conn.release();
  })
  .catch(err => {
    logger.error(`❌ MySQL failed: ${err.message}`);
  });

module.exports = pool;