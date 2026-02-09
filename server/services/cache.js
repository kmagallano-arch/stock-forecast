const NodeCache = require('node-cache');
const cron = require('node-cron');
const { fetchAllSheetData, normalizeStockData, normalizeHyrosData, normalizeConversionData, normalizeUnfulfilledData, parseNum } = require('./sheets');

const cache = new NodeCache({ stdTTL: 1200, checkperiod: 120 });

async function refreshAllData() {
  console.log(`\n[Cache] Refresh started at ${new Date().toISOString()}`);
  const t = Date.now();
  try {
    const raw = await fetchAllSheetData();
    const stockData = normalizeStockData(raw.stock || []);
    const hyrosData = normalizeHyrosData(raw.hyros || []);
    const conversionData = normalizeConversionData(raw.conversion || []);
    const unfulfilledData = normalizeUnfulfilledData(raw.unfulfilled || []);

    cache.set('stock_data', stockData);
    cache.set('hyros_data', hyrosData);
    cache.set('conversion_data', conversionData);
    cache.set('unfulfilled_data', unfulfilledData);

    buildStockReport();
    buildUnfulfilledReport();
    buildAdReport();
    buildRestockAnalysis();

    cache.set('last_refresh', new Date().toISOString());
    console.log(`[Cache] Done in ${((Date.now() - t) / 1000).toFixed(1)}s — Stock: ${stockData.length}, Hyros: ${hyrosData.length}, Conv: ${conversionData.length}, Unfulfilled: ${unfulfilledData.length}\n`);
  } catch (e) { console.error('[Cache] Error:', e.message); }
}

function buildStockReport() {
  const stockData = cache.get('stock_data') || [];
  const unfulfilledData = cache.get('unfulfilled_data') || [];

  const unfulfilledBySku = {};
  const unfulfilledByName = {};
  for (const item of unfulfilledData) {
    if (item.masterSku) { const k = item.masterSku.toLowerCase().trim(); unfulfilledBySku[k] = (unfulfilledBySku[k] || 0) + item.quantity; }
    if (item.friendlyName) { const k = item.friendlyName.toLowerCase().trim(); unfulfilledByName[k] = (unfulfilledByName[k] || 0) + item.quantity; }
    if (item.productName) { const k = item.productName.toLowerCase().trim(); unfulfilledByName[k] = (unfulfilledByName[k] || 0) + item.quantity; }
  }

  const report = stockData.map(item => {
    const smLow = (item.masterSku || '').toLowerCase().trim();
    const dcpLow = (item.dcpSku || '').toLowerCase().trim();
    const nameLow = (item.productName || '').toLowerCase().trim();
    let unfulfilled = unfulfilledBySku[smLow] || unfulfilledBySku[dcpLow] || unfulfilledByName[nameLow] || 0;
    const effectiveStock = Math.max(0, item.stocksInHand - unfulfilled);
    const threshold = 50;
    let status = 'healthy';
    if (effectiveStock <= 0) status = 'out_of_stock';
    else if (effectiveStock <= threshold * 0.3) status = 'critical';
    else if (effectiveStock <= threshold * 0.7) status = 'low';
    else if (effectiveStock <= threshold) status = 'warning';

    return { ...item, unfulfilledQty: unfulfilled, effectiveStock, status };
  });

  const so = { out_of_stock: 0, critical: 1, low: 2, warning: 3, healthy: 4 };
  report.sort((a, b) => so[a.status] - so[b.status]);
  cache.set('stock_report', report);
  return report;
}

function buildUnfulfilledReport() {
  const data = cache.get('unfulfilled_data') || [];
  const bySku = {}; const byStore = {};
  const over3days = data.filter(i => i.daysUnfulfilled >= 3);
  const over7days = data.filter(i => i.daysUnfulfilled >= 7);

  for (const item of data) {
    const key = item.friendlyName || item.masterSku || 'UNMAPPED';
    if (!bySku[key]) bySku[key] = {
      masterSku: item.masterSku, friendlyName: item.friendlyName,
      productName: item.productName || item.friendlyName,
      totalQuantity: 0, qty3plus: 0, qty7plus: 0,
      byStore: {}, byCountry: {},
    };
    bySku[key].totalQuantity += item.quantity;
    if (item.daysUnfulfilled >= 3) bySku[key].qty3plus += item.quantity;
    if (item.daysUnfulfilled >= 7) bySku[key].qty7plus += item.quantity;
    if (item.store) bySku[key].byStore[item.store] = (bySku[key].byStore[item.store] || 0) + item.quantity;
    if (item.country) bySku[key].byCountry[item.country] = (bySku[key].byCountry[item.country] || 0) + item.quantity;

    const store = item.store || 'Unknown';
    if (!byStore[store]) byStore[store] = { store, totalQuantity: 0, qty3plus: 0, qty7plus: 0, orderCount: 0 };
    byStore[store].totalQuantity += item.quantity;
    if (item.daysUnfulfilled >= 3) byStore[store].qty3plus += item.quantity;
    if (item.daysUnfulfilled >= 7) byStore[store].qty7plus += item.quantity;
    byStore[store].orderCount++;
  }

  const report = {
    totalItems: data.reduce((s, i) => s + i.quantity, 0),
    totalOrders: data.length,
    total3plus: over3days.reduce((s, i) => s + i.quantity, 0),
    total7plus: over7days.reduce((s, i) => s + i.quantity, 0),
    orders3plus: over3days.length,
    orders7plus: over7days.length,
    byProduct: Object.values(bySku).sort((a, b) => b.totalQuantity - a.totalQuantity),
    byStore: Object.values(byStore).sort((a, b) => b.totalQuantity - a.totalQuantity),
    rawData: data,
  };
  cache.set('unfulfilled_report', report);
  return report;
}

function buildAdReport() {
  const hyros = cache.get('hyros_data') || [];
  const conv = cache.get('conversion_data') || [];

  const hyrosSummary = hyros.map(h => ({
    name: h.name, clicks: h.clicks, cost: h.cost, revenue: h.totalRevenue || h.revenue,
    roas: h.roas, sales: h.sales, profit: h.profit, netProfit: h.netProfit,
    costPerSale: h.costPerSale, newCustomers: h.newCustomers, cac: h.cac,
    ctr: h.ctr, cvr: h.cvr, averageOrderValue: h.averageOrderValue,
    trafficSource: h.trafficSource, sourceCategory: h.sourceCategory, account: h.account,
  }));

  const convBySku = {};
  for (const item of conv) {
    const sku = item.sku || item.friendlyName; if (!sku) continue;
    if (!convBySku[sku]) convBySku[sku] = { sku, friendlyName: item.friendlyName || item.altFriendlyName, totalSpend: 0, byNetwork: {}, byCountry: {} };
    convBySku[sku].totalSpend += item.spend;
    if (item.network) convBySku[sku].byNetwork[item.network] = (convBySku[sku].byNetwork[item.network] || 0) + item.spend;
    if (item.country) convBySku[sku].byCountry[item.country] = (convBySku[sku].byCountry[item.country] || 0) + item.spend;
  }

  // Friendly Name → ad spend lookup from conversion data
  const adByFriendlyName = {};
  for (const item of conv) {
    const fn = (item.friendlyName || '').toLowerCase().trim();
    if (!fn) continue;
    if (!adByFriendlyName[fn]) adByFriendlyName[fn] = { friendlyName: item.friendlyName, totalSpend: 0, skus: new Set() };
    adByFriendlyName[fn].totalSpend += item.spend;
    if (item.sku) adByFriendlyName[fn].skus.add(item.sku);
  }
  for (const fn of Object.keys(adByFriendlyName)) adByFriendlyName[fn].skus = [...adByFriendlyName[fn].skus];

  // Friendly Name → Hyros revenue/ROAS lookup
  const hyrosByFriendlyName = {};
  for (const fn of Object.keys(adByFriendlyName)) {
    const matches = hyrosSummary.filter(h => h.name && h.name.toLowerCase().includes(fn));
    if (matches.length > 0) {
      hyrosByFriendlyName[fn] = {
        totalRevenue: matches.reduce((s, h) => s + h.revenue, 0),
        totalCost: matches.reduce((s, h) => s + h.cost, 0),
        totalSales: matches.reduce((s, h) => s + h.sales, 0),
        totalProfit: matches.reduce((s, h) => s + h.profit, 0),
        avgRoas: matches.reduce((s, h) => s + h.roas, 0) / matches.length,
        avgCvr: matches.reduce((s, h) => s + h.cvr, 0) / matches.length,
        totalClicks: matches.reduce((s, h) => s + h.clicks, 0),
      };
    }
  }

  const adReport = {
    hyrosSummary: hyrosSummary.sort((a, b) => b.revenue - a.revenue),
    conversionBySku: Object.values(convBySku).sort((a, b) => b.totalSpend - a.totalSpend),
    adByFriendlyName,
    hyrosByFriendlyName,
    totals: {
      totalSpend: hyrosSummary.reduce((s, a) => s + a.cost, 0),
      totalRevenue: hyrosSummary.reduce((s, a) => s + a.revenue, 0),
      totalSales: hyrosSummary.reduce((s, a) => s + a.sales, 0),
      totalProfit: hyrosSummary.reduce((s, a) => s + a.profit, 0),
      avgROAS: hyrosSummary.length > 0 ? parseFloat((hyrosSummary.reduce((s, a) => s + a.roas, 0) / hyrosSummary.length).toFixed(2)) : 0,
    },
  };
  cache.set('ad_report', adReport);
  return adReport;
}

function buildRestockAnalysis() {
  const stock = cache.get('stock_report') || [];
  const ad = cache.get('ad_report') || { hyrosSummary: [], conversionBySku: [], adByFriendlyName: {}, hyrosByFriendlyName: {} };
  const unfulfilled = cache.get('unfulfilled_data') || [];

  // Build SKU → Friendly Name map from unfulfilled data
  const skuToFn = {};
  for (const item of unfulfilled) {
    if (item.masterSku && item.friendlyName) {
      skuToFn[item.masterSku.toLowerCase()] = item.friendlyName.toLowerCase().trim();
    }
  }

  const fnAdData = ad.adByFriendlyName || {};
  const fnHyrosData = ad.hyrosByFriendlyName || {};

  const analysis = stock.map(p => {
    const skuLow = (p.masterSku || '').toLowerCase();
    const fn = skuToFn[skuLow] || '';

    const convFn = fnAdData[fn];
    const hyrosFn = fnHyrosData[fn];
    const convSku = (ad.conversionBySku || []).find(c => c.sku === p.masterSku);

    const adSpend = convFn?.totalSpend || convSku?.totalSpend || 0;
    const adRevenue = hyrosFn?.totalRevenue || 0;
    const roas = hyrosFn?.avgRoas || 0;
    const sales = hyrosFn?.totalSales || 0;
    const adProfit = hyrosFn?.totalProfit || 0;

    const dailySellRate = p.stocksShipped > 0 ? parseFloat((p.stocksShipped / 30).toFixed(2)) : 0;
    const reorderPoint = Math.ceil(dailySellRate * 44);
    const suggestedOrderQty = Math.max(0, reorderPoint - p.effectiveStock + p.unfulfilledQty);

    let score = 0;
    if (p.effectiveStock <= 0) score = 100;
    else if (p.effectiveStock <= 10) score = 90;
    else if (p.effectiveStock <= 30) score = 75;
    else if (p.effectiveStock <= 50) score = 55;
    else if (p.effectiveStock <= 100) score = 35;
    else score = 15;
    if (roas >= 3) score += 15; else if (roas >= 2) score += 10; else if (roas >= 1.5) score += 5;
    if (p.unfulfilledQty > 50) score += 10; else if (p.unfulfilledQty > 20) score += 5;
    if (adSpend > 0) score += 5;
    score = Math.min(100, score);
    const urgency = score >= 80 ? 'critical' : score >= 60 ? 'high' : score >= 40 ? 'medium' : 'low';

    return {
      masterSku: p.masterSku, dcpSku: p.dcpSku, productName: p.productName, location: p.location,
      friendlyName: fn || '',
      stocksInHand: p.stocksInHand, unfulfilledOrders: p.unfulfilledQty, effectiveStock: p.effectiveStock,
      stockForecast: p.stockForecast, dailySellRate, stocksShipped: p.stocksShipped, unitCost: p.unitCost,
      adSpend, adRevenue, adProfit, roas, sales,
      reorderPoint, suggestedOrderQty, estimatedCost: suggestedOrderQty * (p.unitCost || 0),
      priorityScore: score, restockUrgency: urgency,
    };
  });

  analysis.sort((a, b) => b.priorityScore - a.priorityScore);
  cache.set('restock_analysis', analysis);
  return analysis;
}

function getStockReport() { return cache.get('stock_report') || []; }
function getUnfulfilledReport() { return cache.get('unfulfilled_report') || { totalItems: 0, totalOrders: 0, byProduct: [], byStore: [], rawData: [] }; }
function getAdReport() { return cache.get('ad_report') || { hyrosSummary: [], conversionBySku: [], totals: {} }; }
function getRestockAnalysis() { return cache.get('restock_analysis') || []; }
function getLastRefresh() { return cache.get('last_refresh') || null; }
function getRawData(tab) { return cache.get(`${tab}_data`) || []; }

function getDashboardSummary() {
  const stock = getStockReport();
  const unf = getUnfulfilledReport();
  const restock = getRestockAnalysis();
  const ad = getAdReport();
  return {
    lastRefresh: getLastRefresh(),
    stockSummary: {
      totalProducts: stock.length,
      outOfStock: stock.filter(s => s.status === 'out_of_stock').length,
      critical: stock.filter(s => s.status === 'critical').length,
      low: stock.filter(s => s.status === 'low').length,
      warning: stock.filter(s => s.status === 'warning').length,
      healthy: stock.filter(s => s.status === 'healthy').length,
      totalStockInHand: stock.reduce((s, p) => s + p.stocksInHand, 0),
      totalEffective: stock.reduce((s, p) => s + p.effectiveStock, 0),
    },
    unfulfilledSummary: { totalOrders: unf.totalOrders, totalItems: unf.totalItems },
    restockSummary: {
      criticalItems: restock.filter(r => r.restockUrgency === 'critical').length,
      highItems: restock.filter(r => r.restockUrgency === 'high').length,
      totalSuggestedQty: restock.reduce((s, r) => s + r.suggestedOrderQty, 0),
      totalSuggestedCost: restock.reduce((s, r) => s + r.estimatedCost, 0),
    },
    adSummary: ad.totals || {},
  };
}

function startCacheRefresh() {
  const min = parseInt(process.env.CACHE_REFRESH_MINUTES) || 15;
  console.log(`[Cache] Auto-refresh every ${min} minutes`);
  refreshAllData();
  cron.schedule(`*/${min} * * * *`, () => refreshAllData());
}

module.exports = { startCacheRefresh, refreshAllData, getStockReport, getUnfulfilledReport, getAdReport, getRestockAnalysis, getDashboardSummary, getLastRefresh, getRawData };
