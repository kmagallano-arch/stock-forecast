const { getAllData, buildStockReport, buildAdReport, buildRestockAnalysis } = require('./_lib/data');

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  try {
    const days = req.query.days ? parseInt(req.query.days) : 0;
    const { stock, hyros, conversion, unfulfilled } = await getAllData();
    // Stock uses latest snapshot (no date filter on stock itself)
    // But adspend + conversion ARE filtered by days
    const stockReport = buildStockReport(stock, unfulfilled, 0);
    const adReport = buildAdReport(hyros, conversion, days);
    let data = buildRestockAnalysis(stockReport, adReport, unfulfilled);
    if (req.query.urgency) data = data.filter(a => a.restockUrgency === req.query.urgency);
    res.json({
      data, total: data.length, days,
      summary: {
        totalSuggestedQty: data.reduce((s, a) => s + a.suggestedOrderQty, 0),
        totalEstimatedCost: data.reduce((s, a) => s + a.estimatedCost, 0),
        criticalCount: data.filter(a => a.restockUrgency === 'critical').length,
      },
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
};
