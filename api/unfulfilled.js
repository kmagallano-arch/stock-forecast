const { getAllData, buildUnfulfilledReport } = require('./_lib/data');

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  try {
    const days = req.query.days ? parseInt(req.query.days) : 0;
    const { unfulfilled } = await getAllData();
    res.json({ ...buildUnfulfilledReport(unfulfilled, days), days });
  } catch (e) { res.status(500).json({ error: e.message }); }
};
