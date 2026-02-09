const express = require('express');
const router = express.Router();
const { getStockReport, getUnfulfilledReport, getAdReport, getRestockAnalysis, getDashboardSummary, getLastRefresh, refreshAllData, getRawData } = require('../services/cache');

router.get('/summary', (req, res) => res.json(getDashboardSummary()));

router.get('/stock', (req, res) => {
  let report = getStockReport();
  const { status, search } = req.query;
  if (status) report = report.filter(p => p.status === status);
  if (search) { const q = search.toLowerCase(); report = report.filter(p => p.productName?.toLowerCase().includes(q) || p.masterSku?.toLowerCase().includes(q) || p.dcpSku?.toLowerCase().includes(q)); }
  res.json({ data: report, total: report.length });
});

router.get('/unfulfilled', (req, res) => res.json(getUnfulfilledReport()));
router.get('/ads', (req, res) => res.json(getAdReport()));

router.get('/restock', (req, res) => {
  let data = getRestockAnalysis();
  if (req.query.urgency) data = data.filter(a => a.restockUrgency === req.query.urgency);
  res.json({
    data, total: data.length,
    summary: { totalSuggestedQty: data.reduce((s, a) => s + a.suggestedOrderQty, 0), totalEstimatedCost: data.reduce((s, a) => s + a.estimatedCost, 0), criticalCount: data.filter(a => a.restockUrgency === 'critical').length },
  });
});

router.get('/status', (req, res) => res.json({ lastRefresh: getLastRefresh(), uptime: process.uptime() }));
router.post('/refresh', async (req, res) => { try { await refreshAllData(); res.json({ success: true }); } catch (e) { res.status(500).json({ error: e.message }); } });
router.get('/raw/:tab', (req, res) => { const d = getRawData(req.params.tab); res.json({ tab: req.params.tab, count: d.length, data: d.slice(0, 50) }); });

module.exports = router;
