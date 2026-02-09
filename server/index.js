require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const apiRoutes = require('./routes/api');
const { startCacheRefresh } = require('./services/cache');

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());
app.use('/api', apiRoutes);

if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, '..', 'build')));
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'build', 'index.html'));
  });
}

const server = app.listen(PORT, () => {
  console.log(`\n  Stock Forecast Dashboard`);
  console.log(`  API: http://localhost:${PORT}/api`);
  console.log(`  Data source: Google Sheets\n`);
  startCacheRefresh();
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.log(`Port ${PORT} busy, trying ${PORT + 1}...`);
    app.listen(PORT + 1, () => {
      console.log(`\n  Stock Forecast Dashboard`);
      console.log(`  API: http://localhost:${PORT + 1}/api\n`);
      startCacheRefresh();
    });
  }
});
