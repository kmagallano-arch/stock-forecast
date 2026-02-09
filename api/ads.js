const { getAllData, buildAdReport } = require('./_lib/data');

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  try {
    const days = req.query.days ? parseInt(req.query.days) : 0;
    const { hyros, conversion } = await getAllData();
    res.json({ ...buildAdReport(hyros, conversion, days), days });
  } catch (e) { res.status(500).json({ error: e.message }); }
};
