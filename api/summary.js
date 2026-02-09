const { getAllData, buildStockReport, buildUnfulfilledReport, buildAdReport, buildRestockAnalysis, getDateRange } = require('./_lib/data');

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  try {
    const days = req.query.days ? parseInt(req.query.days) : 0;
    const { stock, hyros, conversion, unfulfilled } = await getAllData();
    const stockReport = buildStockReport(stock, unfulfilled, days);
    const unfReport = buildUnfulfilledReport(unfulfilled, days);
    const adReport = buildAdReport(hyros, conversion, days);
    const restock = buildRestockAnalysis(stockReport, adReport, unfulfilled);

    const s = stockReport;
    res.json({
      lastRefresh: new Date().toISOString(), days,
      dateRanges: { stock: getDateRange(stock), adspend: getDateRange(conversion), adsConversion: getDateRange(hyros) },
      stockSummary: {
        totalProducts: s.length, outOfStock: s.filter(p => p.status === 'out_of_stock').length,
        critical: s.filter(p => p.status === 'critical').length, low: s.filter(p => p.status === 'low').length,
        warning: s.filter(p => p.status === 'warning').length, healthy: s.filter(p => p.status === 'healthy').length,
        totalStockInHand: s.reduce((sum, p) => sum + p.stocksInHand, 0), totalEffective: s.reduce((sum, p) => sum + p.effectiveStock, 0),
      },
      unfulfilledSummary: { totalOrders: unfReport.totalOrders, totalItems: unfReport.totalItems, total3plus: unfReport.total3plus, total7plus: unfReport.total7plus },
      restockSummary: {
        criticalItems: restock.filter(r => r.restockUrgency === 'critical').length, highItems: restock.filter(r => r.restockUrgency === 'high').length,
        totalSuggestedQty: restock.reduce((sum, r) => sum + r.suggestedOrderQty, 0), totalSuggestedCost: restock.reduce((sum, r) => sum + r.estimatedCost, 0),
      },
      adSummary: adReport.totals || {},
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
};
