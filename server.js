require('dotenv').config();

const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const rankingRoutes = require('./routes/ranking');
const logger = require('./utils/logger');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(helmet());
app.use(compression());
app.use(morgan('dev'));
app.use(express.json({ limit: '10mb' }));

// Routes
app.use('/api/ranking', rankingRoutes);

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'ranking-service',
    version: '1.0.0',
    environment: process.env.NODE_ENV,
    uptime: Math.round(process.uptime()) + 's',
    memory: Math.round(process.memoryUsage().heapUsed / 1024 / 1024) + 'MB',
    timestamp: new Date().toISOString()
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ status: 'error', message: 'Route not found' });
});

// Error handler
app.use((err, req, res, next) => {
  logger.error(`Server Error: ${err.message}`);
  res.status(500).json({ status: 'error', message: err.message });
});

// Start server
app.listen(PORT, () => {
  logger.info('='.repeat(50));
  logger.info(`🚀 Ranking Service Started`);
  logger.info(`   URL: http://localhost:${PORT}`);
  logger.info(`   Health: http://localhost:${PORT}/health`);
  logger.info(`   Environment: ${process.env.NODE_ENV}`);
  logger.info('='.repeat(50));
});

module.exports = app;