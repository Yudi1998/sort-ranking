const express = require('express');
const router = express.Router();
const rankingService = require('../services/rankingService');
const logger = require('../utils/logger');

// POST /api/ranking/full-process
router.post('/full-process', async (req, res) => {
  try {
    const { tableName, eventId, eventDistanceKm } = req.body;
    
    if (!tableName || !eventId) {
      return res.status(400).json({ status: 'error', message: 'tableName and eventId required' });
    }
    
    logger.info(`API: Full process for ${tableName}`);
    req.setTimeout(1800000); // 30 menit
    
    const result = await rankingService.fullProcess(tableName, eventId, eventDistanceKm || 0);
    
    res.json({
      status: 'success',
      message: `Completed in ${result.totalElapsed}s`,
      data: result
    });
  } catch (error) {
    logger.error(`API Error: ${error.message}`);
    res.status(500).json({ status: 'error', message: error.message });
  }
});

// GET /api/ranking/stats
router.get('/stats', async (req, res) => {
  try {
    const { tableName } = req.query;
    if (!tableName) {
      return res.status(400).json({ status: 'error', message: 'tableName required' });
    }
    
    const stats = await rankingService.getStats(tableName);
    res.json({ status: 'success', data: stats });
  } catch (error) {
    res.status(500).json({ status: 'error', message: error.message });
  }
});

module.exports = router;