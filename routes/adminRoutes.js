const express = require('express');
const router = express.Router();
const { getIntelligenceMetrics } = require('../controllers/adminAnalyticsController');
const { protect, admin } = require('../middleware/authMiddleware');

router.route('/intelligence').get(protect, admin, getIntelligenceMetrics);

module.exports = router;
