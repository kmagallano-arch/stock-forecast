const { getAllData, buildStockReport } = require('./_lib/data');

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  try {
    const days = req.query.days ? parseInt(req.query.days) : 0;
    const { stock, unfulfilled } = await getAllData();
    let report = buildStockReport(stock, unfulfilled, days);
    const { status, search } = req.query;
    if (status) report = report.filter(p => p.status === status);
    if (search) {
      const q = search.toLowerCase();
      report = report.filter(p => p.productName?.toLowerCase().includes(q) || p.masterSku?.toLowerCase().includes(q) || p.dcpSku?.toLowerCase().includes(q));
    }
    res.json({ data: report, total: report.length, days });
  } catch (e) { res.status(500).json({ error: e.message }); }
};
