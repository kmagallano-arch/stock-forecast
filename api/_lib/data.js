const https = require('https');

const SHEET_ID = process.env.GOOGLE_SHEET_ID || '15g3AekNWywdU_lDKJ3f4NCEzqiDogoPU1nCr7DRkA-U';

const GIDS = {
  hyros: process.env.SHEET_GID_HYROS || '1915400051',
  conversion: process.env.SHEET_GID_CONVERSION || '559458627',
  stock: process.env.SHEET_GID_STOCK || '1157417973',
  unfulfilled: process.env.SHEET_GID_UNFULFILLED || '278632578',
};

// Simple in-memory cache with TTL (survives within warm lambda)
let _cache = {};
let _cacheTime = 0;
const CACHE_TTL = 5 * 60 * 1000; // 5 min

function csvUrl(gid) {
  return `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${gid}`;
}

function httpGet(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': 'StockDashboard/1.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return httpGet(res.headers.location).then(resolve).catch(reject);
      }
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(data));
    });
    req.on('error', reject);
    req.setTimeout(25000, () => { req.destroy(); reject(new Error('Timeout')); });
  });
}

function parseCSV(csvText) {
  if (!csvText || !csvText.trim()) return [];
  const lines = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    if (ch === '"') { inQuotes = !inQuotes; current += ch; }
    else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (current.trim()) lines.push(current);
      current = '';
      if (ch === '\r' && csvText[i + 1] === '\n') i++;
    } else { current += ch; }
  }
  if (current.trim()) lines.push(current);
  if (lines.length < 2) return [];

  function parseLine(line) {
    const fields = []; let field = ''; let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') { if (inQ && line[i + 1] === '"') { field += '"'; i++; } else { inQ = !inQ; } }
      else if (c === ',' && !inQ) { fields.push(field.trim()); field = ''; }
      else { field += c; }
    }
    fields.push(field.trim());
    return fields;
  }

  const headers = parseLine(lines[0]).map(h => h.trim());
  return lines.slice(1).map(line => {
    const values = parseLine(line);
    const row = {};
    headers.forEach((h, i) => { row[h] = values[i] !== undefined ? values[i] : ''; });
    return row;
  });
}

function parseNum(val) {
  if (val === undefined || val === null || val === '') return 0;
  if (typeof val === 'number') return val;
  const cleaned = String(val).replace(/[$€£¥,\s%]/g, '');
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : num;
}

async function fetchTab(gid, name) {
  try {
    const text = await httpGet(csvUrl(gid));
    if (text.trim().startsWith('<!DOCTYPE') || text.trim().startsWith('<html')) return [];
    return parseCSV(text);
  } catch (e) {
    console.error(`[Sheets] Failed ${name}: ${e.message}`);
    return [];
  }
}

function normalizeStock(rows) {
  return rows.filter(r => r['SM SKU']?.trim()).map(r => ({
    masterSku: r['SM SKU']?.trim(), dcpSku: r['DCP SKU']?.trim() || '',
    productName: r['Product Name']?.trim() || '', unitCost: parseNum(r['Unit Cost']),
    previousStocks: parseNum(r['Previous Stocks']), stocksReceived: parseNum(r['Stocks Received']),
    stocksShipped: parseNum(r['Stocks Shipped']), purchasedStocks: parseNum(r['Purchased Stocks']),
    dcpOrderQty: parseNum(r['DSCP-Order QTY']), dcpAvailableStock: parseNum(r['DSCP-Available Stock']),
    stocksInHand: parseNum(r['Stocks in Hand']), stockForecast: parseNum(r['Stock Forecast']),
    location: r['Location']?.trim() || '', sourcedBy: r['Sourced By']?.trim() || '',
    date: r['Date']?.trim() || '', dcpReply: r['DSCP reply']?.trim() || '',
  }));
}

function normalizeHyros(rows) {
  return rows.filter(r => r['Name']?.trim()).map(r => ({
    name: r['Name']?.trim(), clicks: parseNum(r['Clicks']), cost: parseNum(r['Cost']),
    totalRevenue: parseNum(r['Total Revenue']), revenue: parseNum(r['Revenue']),
    profit: parseNum(r['Profit']), netProfit: parseNum(r['Net Profit']),
    roas: parseNum(r['ROAS']), sales: parseNum(r['Sales']),
    costPerSale: parseNum(r['Cost per Sale']), newCustomers: parseNum(r['New Customers']),
    cac: parseNum(r['CAC']), ctr: parseNum(r['CTR']), cvr: parseNum(r['CVR']),
    averageOrderValue: parseNum(r['Average Order Value']),
    ltv30: parseNum(r['30 Days LTV']), ltv60: parseNum(r['60 Days LTV']), ltv90: parseNum(r['90 Days LTV']),
    trafficSource: r['Traffic Source']?.trim() || '', sourceCategory: r['Source Category']?.trim() || '',
    account: r['Account']?.trim() || '',
    date: r['report date']?.trim() || r['Report Date']?.trim() || r['Report date']?.trim() || '',
  }));
}

function normalizeConversion(rows) {
  return rows.filter(r => r['campaign_name'] || r['sku']).map(r => ({
    network: r['network']?.trim() || '', campaignName: r['campaign_name']?.trim() || '',
    date: r['date']?.trim() || '', country: r['country']?.trim() || '',
    friendlyName: r['friendly_name']?.trim() || '', spend: parseNum(r['spend']),
    altFriendlyName: r['alt_friendly_name']?.trim() || '', sku: r['sku']?.trim() || '',
    upc: r['upc']?.trim() || '',
  }));
}

function normalizeUnfulfilled(rows) {
  return rows.filter(r => r['Lineitem sku'] || r['Lineitem name']).map(r => ({
    masterSku: r['Lineitem sku']?.trim() || '', productName: r['Lineitem name']?.trim() || '',
    friendlyName: r['Friendly Name']?.trim() || '', quantity: parseNum(r['Lineitem quantity']) || 1,
    store: r['Warehouse']?.trim() || '', orderNumber: r['Name']?.trim() || '',
    date: r['Created at']?.trim() || '',
    country: r['Country']?.trim() || r['Shipping Country']?.trim() || '',
    daysUnfulfilled: parseNum(r['Days Unfulfilled']),
  }));
}

async function getAllData() {
  // Return cache if fresh
  if (_cache.stock && (Date.now() - _cacheTime) < CACHE_TTL) {
    return _cache;
  }

  const [stockRaw, hyrosRaw, convRaw, unfRaw] = await Promise.all([
    fetchTab(GIDS.stock, 'stock'),
    fetchTab(GIDS.hyros, 'hyros'),
    fetchTab(GIDS.conversion, 'conversion'),
    fetchTab(GIDS.unfulfilled, 'unfulfilled'),
  ]);

  const stock = normalizeStock(stockRaw);
  const hyros = normalizeHyros(hyrosRaw);
  const conversion = normalizeConversion(convRaw);
  const unfulfilled = normalizeUnfulfilled(unfRaw);

  _cache = { stock, hyros, conversion, unfulfilled };
  _cacheTime = Date.now();
  return _cache;
}

// ===== DATE FILTERING =====
function parseDate(dateStr) {
  if (!dateStr) return null;
  // Handle various formats: "2026-02-09", "02/09/2026", "Feb 9, 2026", "9/2/2026", etc.
  const d = new Date(dateStr);
  if (!isNaN(d.getTime())) return d;
  // Try DD/MM/YYYY
  const parts = dateStr.split(/[\/\-\.]/);
  if (parts.length === 3) {
    const [a, b, c] = parts.map(Number);
    if (c > 100) return new Date(c, b - 1, a); // DD/MM/YYYY
    if (a > 100) return new Date(a, b - 1, c); // YYYY/MM/DD
  }
  return null;
}

function filterByDays(data, days) {
  if (!days || days <= 0) return data;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  cutoff.setHours(0, 0, 0, 0);
  return data.filter(item => {
    const d = parseDate(item.date);
    return d && d >= cutoff;
  });
}

function getDateRange(data) {
  let min = null, max = null;
  for (const item of data) {
    const d = parseDate(item.date);
    if (!d) continue;
    if (!min || d < min) min = d;
    if (!max || d > max) max = d;
  }
  return { min, max };
}

// Build reports
function buildStockReport(stock, unfulfilled, days) {
  const filteredStock = filterByDays(stock, days);
  const workingStock = filteredStock.length > 0 ? filteredStock : stock;
  const unfBySku = {}; const unfByName = {};
  for (const item of unfulfilled) {
    if (item.masterSku) { const k = item.masterSku.toLowerCase(); unfBySku[k] = (unfBySku[k] || 0) + item.quantity; }
    if (item.friendlyName) { const k = item.friendlyName.toLowerCase(); unfByName[k] = (unfByName[k] || 0) + item.quantity; }
    if (item.productName) { const k = item.productName.toLowerCase(); unfByName[k] = (unfByName[k] || 0) + item.quantity; }
  }
  return workingStock.map(item => {
    const smL = (item.masterSku || '').toLowerCase();
    const dcpL = (item.dcpSku || '').toLowerCase();
    const nameL = (item.productName || '').toLowerCase();
    const unf = unfBySku[smL] || unfBySku[dcpL] || unfByName[nameL] || 0;
    const eff = Math.max(0, item.stocksInHand - unf);
    const t = 50;
    let status = 'healthy';
    if (eff <= 0) status = 'out_of_stock';
    else if (eff <= t * 0.3) status = 'critical';
    else if (eff <= t * 0.7) status = 'low';
    else if (eff <= t) status = 'warning';
    return { ...item, unfulfilledQty: unf, effectiveStock: eff, status };
  }).sort((a, b) => {
    const o = { out_of_stock: 0, critical: 1, low: 2, warning: 3, healthy: 4 };
    return o[a.status] - o[b.status];
  });
}

function buildUnfulfilledReport(unfulfilled, days) {
  const data = days ? filterByDays(unfulfilled, days) : unfulfilled;
  // If date filter returned nothing, use all data (unfulfilled may not have varied dates)
  const working = data.length > 0 ? data : unfulfilled;
  const bySku = {}; const byStore = {};
  const over3days = working.filter(i => i.daysUnfulfilled >= 3);
  const over7days = working.filter(i => i.daysUnfulfilled >= 7);

  for (const item of working) {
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
  return {
    totalItems: working.reduce((s, i) => s + i.quantity, 0),
    totalOrders: working.length,
    total3plus: over3days.reduce((s, i) => s + i.quantity, 0),
    total7plus: over7days.reduce((s, i) => s + i.quantity, 0),
    orders3plus: over3days.length,
    orders7plus: over7days.length,
    byProduct: Object.values(bySku).sort((a, b) => b.totalQuantity - a.totalQuantity),
    byStore: Object.values(byStore).sort((a, b) => b.totalQuantity - a.totalQuantity),
    rawData: working,
  };
}

function buildAdReport(hyros, conversion, days) {
  const filteredHyros = filterByDays(hyros, days);
  const filteredConv = filterByDays(conversion, days);
  // Use filtered data if it has results, otherwise fall back to all data
  const workingHyros = filteredHyros.length > 0 ? filteredHyros : (days ? [] : hyros);
  const workingConv = filteredConv.length > 0 ? filteredConv : (days ? [] : conversion);

  const hyrosSummary = workingHyros.map(h => ({
    name: h.name, clicks: h.clicks, cost: h.cost, revenue: h.totalRevenue || h.revenue,
    roas: h.roas, sales: h.sales, profit: h.profit, netProfit: h.netProfit,
    costPerSale: h.costPerSale, newCustomers: h.newCustomers, cac: h.cac,
    ctr: h.ctr, cvr: h.cvr, averageOrderValue: h.averageOrderValue,
    trafficSource: h.trafficSource, sourceCategory: h.sourceCategory, account: h.account,
  }));

  // Aggregate conversion data by SKU
  const convBySku = {};
  for (const item of workingConv) {
    const sku = item.sku || item.friendlyName; if (!sku) continue;
    if (!convBySku[sku]) convBySku[sku] = { sku, friendlyName: item.friendlyName || item.altFriendlyName, totalSpend: 0, byNetwork: {}, byCountry: {} };
    convBySku[sku].totalSpend += item.spend;
    if (item.network) convBySku[sku].byNetwork[item.network] = (convBySku[sku].byNetwork[item.network] || 0) + item.spend;
    if (item.country) convBySku[sku].byCountry[item.country] = (convBySku[sku].byCountry[item.country] || 0) + item.spend;
  }

  // Build Friendly Name → ad spend lookup from conversion data
  // This lets us match products by their friendly name (e.g. "Dashcam") to ad performance
  const adByFriendlyName = {};
  for (const item of workingConv) {
    const fn = (item.friendlyName || '').toLowerCase().trim();
    if (!fn) continue;
    if (!adByFriendlyName[fn]) adByFriendlyName[fn] = { friendlyName: item.friendlyName, totalSpend: 0, byNetwork: {}, byCountry: {}, skus: new Set() };
    adByFriendlyName[fn].totalSpend += item.spend;
    if (item.sku) adByFriendlyName[fn].skus.add(item.sku);
    if (item.network) adByFriendlyName[fn].byNetwork[item.network] = (adByFriendlyName[fn].byNetwork[item.network] || 0) + item.spend;
    if (item.country) adByFriendlyName[fn].byCountry[item.country] = (adByFriendlyName[fn].byCountry[item.country] || 0) + item.spend;
  }
  // Convert Sets to arrays for JSON
  for (const fn of Object.keys(adByFriendlyName)) {
    adByFriendlyName[fn].skus = [...adByFriendlyName[fn].skus];
  }

  // Also build Friendly Name → Hyros lookup by searching Hyros "Name" field
  // Hyros names are campaign-like: "AUS - Dashcam - HV..." so we check if friendly name appears in hyros name
  const hyrosByFriendlyName = {};
  for (const fn of Object.keys(adByFriendlyName)) {
    const matchingHyros = hyrosSummary.filter(h => h.name && h.name.toLowerCase().includes(fn));
    if (matchingHyros.length > 0) {
      hyrosByFriendlyName[fn] = {
        totalRevenue: matchingHyros.reduce((s, h) => s + h.revenue, 0),
        totalCost: matchingHyros.reduce((s, h) => s + h.cost, 0),
        totalSales: matchingHyros.reduce((s, h) => s + h.sales, 0),
        totalProfit: matchingHyros.reduce((s, h) => s + h.profit, 0),
        avgRoas: matchingHyros.reduce((s, h) => s + h.roas, 0) / matchingHyros.length,
        avgCvr: matchingHyros.reduce((s, h) => s + h.cvr, 0) / matchingHyros.length,
        totalClicks: matchingHyros.reduce((s, h) => s + h.clicks, 0),
        avgCostPerSale: matchingHyros.reduce((s, h) => s + h.costPerSale, 0) / matchingHyros.length,
        sources: matchingHyros.map(h => h.name),
      };
    }
  }

  return {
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
}

function buildRestockAnalysis(stockReport, adReport, unfulfilled) {
  // ===================================================================
  // RESTOCK ANALYSIS
  // ===================================================================
  // Stock in Hand → by SKU (from stock sheet)
  // Ad Spend → by Friendly Name (from conversion sheet)
  // Conversion Rate → by Friendly Name (from Hyros CVR/ROAS)
  // Unfulfilled → unique orders + total qty per SKU, split by 3+/7+ days
  //
  // CORE LOGIC:
  // If a product is not converting well (low CVR, low ROAS), ads will
  // likely be killed → future orders will drop → less reason to restock.
  // If converting well + running out of stock → urgent restock.
  // ===================================================================

  // 1. Build SKU → Friendly Name map from unfulfilled data
  const skuToFn = {};
  const fnToSkus = {};
  for (const item of unfulfilled) {
    if (item.masterSku && item.friendlyName) {
      const fn = item.friendlyName.toLowerCase().trim();
      const sku = item.masterSku.toLowerCase().trim();
      skuToFn[sku] = fn;
      if (!fnToSkus[fn]) fnToSkus[fn] = new Set();
      fnToSkus[fn].add(sku);
    }
  }

  // 2. Build unfulfilled metrics per SKU: unique orders + qty for 3+ and 7+ days
  const unfByFn = {};
  for (const item of unfulfilled) {
    const fn = (item.friendlyName || '').toLowerCase().trim();
    const sku = (item.masterSku || '').toLowerCase().trim();
    if (!fn && !sku) continue;
    const key = fn || sku;

    if (!unfByFn[key]) unfByFn[key] = {
      totalQty: 0, uniqueOrders: new Set(),
      qty3plus: 0, orders3plus: new Set(),
      qty7plus: 0, orders7plus: new Set(),
      bySku: {},
    };

    unfByFn[key].totalQty += item.quantity;
    if (item.orderNumber) unfByFn[key].uniqueOrders.add(item.orderNumber);

    if (item.daysUnfulfilled >= 3) {
      unfByFn[key].qty3plus += item.quantity;
      if (item.orderNumber) unfByFn[key].orders3plus.add(item.orderNumber);
    }
    if (item.daysUnfulfilled >= 7) {
      unfByFn[key].qty7plus += item.quantity;
      if (item.orderNumber) unfByFn[key].orders7plus.add(item.orderNumber);
    }

    // Also track per-SKU within the friendly name group
    if (sku) {
      if (!unfByFn[key].bySku[sku]) unfByFn[key].bySku[sku] = { qty: 0, qty3plus: 0, qty7plus: 0 };
      unfByFn[key].bySku[sku].qty += item.quantity;
      if (item.daysUnfulfilled >= 3) unfByFn[key].bySku[sku].qty3plus += item.quantity;
      if (item.daysUnfulfilled >= 7) unfByFn[key].bySku[sku].qty7plus += item.quantity;
    }
  }

  // 3. Get ad performance data by friendly name
  const fnAdData = adReport.adByFriendlyName || {};
  const fnHyrosData = adReport.hyrosByFriendlyName || {};

  // 4. Build analysis for each stock item
  return stockReport.map(p => {
    const skuLow = (p.masterSku || '').toLowerCase().trim();
    const fn = skuToFn[skuLow] || '';

    // --- AD DATA (by friendly name) ---
    const convFn = fnAdData[fn];
    const hyrosFn = fnHyrosData[fn];
    const convSku = (adReport.conversionBySku || []).find(c =>
      c.sku && c.sku.toLowerCase() === skuLow
    );

    const adSpend = convFn?.totalSpend || convSku?.totalSpend || 0;
    const adRevenue = hyrosFn?.totalRevenue || 0;
    const roas = hyrosFn?.avgRoas || 0;
    const sales = hyrosFn?.totalSales || 0;
    const adProfit = hyrosFn?.totalProfit || 0;
    const cvr = hyrosFn ? (hyrosFn.totalSales > 0 && hyrosFn.totalCost > 0
      ? parseFloat(((hyrosFn.totalSales / (hyrosFn.totalCost / (hyrosFn.totalRevenue / hyrosFn.totalSales || 1))) * 100).toFixed(2))
      : 0) : 0;
    // Use Hyros CVR directly if available (it's already a percentage)
    const hyrosCvr = hyrosFn ? hyrosFn.avgCvr || 0 : 0;
    const costPerSale = sales > 0 ? parseFloat((adSpend / sales).toFixed(2)) : 0;
    const isActiveAds = adSpend > 0;

    // --- UNFULFILLED (unique orders per friendly name, qty per SKU) ---
    const unfFn = unfByFn[fn] || unfByFn[skuLow] || null;
    const unfUniqueOrders = unfFn ? unfFn.uniqueOrders.size : 0;
    const unfTotalQty = unfFn ? unfFn.totalQty : 0;
    const unfOrders3plus = unfFn ? unfFn.orders3plus.size : 0;
    const unfQty3plus = unfFn ? (unfFn.bySku[skuLow]?.qty3plus || 0) : 0;
    const unfOrders7plus = unfFn ? unfFn.orders7plus.size : 0;
    const unfQty7plus = unfFn ? (unfFn.bySku[skuLow]?.qty7plus || 0) : 0;
    const unfQtyThisSku = unfFn ? (unfFn.bySku[skuLow]?.qty || 0) : 0;

    // --- STOCK (by SKU) ---
    const stockInHand = p.stocksInHand;
    const effectiveStock = Math.max(0, stockInHand - unfQtyThisSku);
    const dailySellRate = p.stocksShipped > 0 ? parseFloat((p.stocksShipped / 30).toFixed(2)) : 0;
    const daysOfStock = dailySellRate > 0 ? Math.round(effectiveStock / dailySellRate) : (effectiveStock > 0 ? 999 : 0);

    // --- CONVERSION HEALTH ASSESSMENT ---
    // Determines if ads are likely to continue running
    let conversionHealth = 'unknown'; // unknown, strong, moderate, weak, dead
    let conversionNote = '';

    if (!isActiveAds) {
      conversionHealth = 'no_ads';
      conversionNote = 'No active ad spend — organic/manual sales only';
    } else if (roas >= 3) {
      conversionHealth = 'strong';
      conversionNote = `Strong ROAS ${roas.toFixed(1)}x — ads likely to scale up`;
    } else if (roas >= 2) {
      conversionHealth = 'moderate';
      conversionNote = `Decent ROAS ${roas.toFixed(1)}x — ads likely to continue`;
    } else if (roas >= 1.2) {
      conversionHealth = 'weak';
      conversionNote = `Marginal ROAS ${roas.toFixed(1)}x — ads at risk of being paused`;
    } else if (roas > 0) {
      conversionHealth = 'dead';
      conversionNote = `Poor ROAS ${roas.toFixed(1)}x — ads likely to be killed, future orders will drop`;
    } else {
      conversionHealth = 'no_data';
      conversionNote = 'Spending but no revenue tracked yet';
    }

    // --- RESTOCK RECOMMENDATION ---
    let recommendation = '';
    let shouldRestock = true;
    let restockReason = [];

    // Factor 1: Conversion health
    if (conversionHealth === 'dead') {
      shouldRestock = false;
      restockReason.push('Ads underperforming — likely to be killed, demand will drop');
    } else if (conversionHealth === 'weak') {
      restockReason.push('Ads marginal — restock conservatively');
    } else if (conversionHealth === 'strong') {
      restockReason.push('Strong ad performance — expect continued demand');
    }

    // Factor 2: Stock level
    if (stockInHand <= 0) {
      restockReason.push('OUT OF STOCK — losing sales');
    } else if (daysOfStock <= 7) {
      restockReason.push(`Only ${daysOfStock} days of stock left at current sell rate`);
    } else if (daysOfStock <= 30) {
      restockReason.push(`${daysOfStock} days of stock — reorder window closing`);
    }

    // Factor 3: Unfulfilled pressure
    if (unfOrders3plus > 0) {
      restockReason.push(`${unfOrders3plus} orders unfulfilled 3+ days (${unfQty3plus} units for this SKU)`);
    }
    if (unfOrders7plus > 0) {
      restockReason.push(`${unfOrders7plus} orders unfulfilled 7+ days — urgent fulfillment issue`);
    }

    // Final recommendation
    if (!shouldRestock && stockInHand > 0) {
      recommendation = 'HOLD — Poor conversion, do not restock until ads improve';
    } else if (!shouldRestock && stockInHand <= 0) {
      recommendation = 'HOLD — Out of stock but poor conversion, fix ads first';
    } else if (stockInHand <= 0 && conversionHealth === 'strong') {
      recommendation = 'URGENT RESTOCK — Out of stock with strong ads, losing revenue';
    } else if (stockInHand <= 0) {
      recommendation = 'RESTOCK — Out of stock, replenish to test demand';
    } else if (daysOfStock <= 14 && (conversionHealth === 'strong' || conversionHealth === 'moderate')) {
      recommendation = 'RESTOCK SOON — Running low with healthy ad performance';
    } else if (daysOfStock <= 30) {
      recommendation = 'MONITOR — Stock adequate for now, plan ahead';
    } else {
      recommendation = 'OK — Sufficient stock levels';
    }

    // --- PRIORITY SCORE (0-100) ---
    let score = 0;

    // Stock urgency (0-40 pts)
    if (stockInHand <= 0) score += 40;
    else if (daysOfStock <= 7) score += 35;
    else if (daysOfStock <= 14) score += 25;
    else if (daysOfStock <= 30) score += 15;
    else if (daysOfStock <= 60) score += 5;

    // Conversion health (0-30 pts) — good conversion = higher priority to restock
    if (conversionHealth === 'strong') score += 30;
    else if (conversionHealth === 'moderate') score += 20;
    else if (conversionHealth === 'weak') score += 5;
    else if (conversionHealth === 'dead') score -= 20; // actively reduce priority
    // no_ads / no_data = 0 pts

    // Unfulfilled pressure (0-20 pts)
    if (unfOrders7plus > 10) score += 20;
    else if (unfOrders7plus > 0) score += 15;
    else if (unfOrders3plus > 10) score += 12;
    else if (unfOrders3plus > 0) score += 8;
    else if (unfUniqueOrders > 0) score += 3;

    // Ad spend momentum (0-10 pts) — money being spent = demand exists
    if (adSpend > 1000) score += 10;
    else if (adSpend > 500) score += 7;
    else if (adSpend > 100) score += 4;
    else if (adSpend > 0) score += 2;

    score = Math.max(0, Math.min(100, score));
    const urgency = score >= 75 ? 'critical' : score >= 55 ? 'high' : score >= 35 ? 'medium' : 'low';

    // Suggested reorder qty
    const reorderQty = shouldRestock
      ? Math.max(0, Math.ceil(dailySellRate * 44) - effectiveStock + unfQtyThisSku)
      : 0;

    return {
      masterSku: p.masterSku, dcpSku: p.dcpSku, productName: p.productName,
      location: p.location, friendlyName: fn || '',

      // Stock (by SKU)
      stocksInHand: stockInHand, effectiveStock, daysOfStock,
      stocksShipped: p.stocksShipped, dailySellRate, unitCost: p.unitCost,
      stockForecast: p.stockForecast,

      // Ads (by friendly name)
      adSpend, adRevenue, adProfit, roas, sales, costPerSale,
      isActiveAds,

      // Conversion assessment
      conversionHealth, conversionNote,

      // Unfulfilled (unique orders per friendly name, qty per SKU)
      unfUniqueOrders, unfTotalQty,
      unfOrders3plus, unfQty3plus,
      unfOrders7plus, unfQty7plus,
      unfQtyThisSku,

      // Recommendation
      shouldRestock, recommendation, restockReason,
      suggestedOrderQty: reorderQty,
      estimatedCost: reorderQty * (p.unitCost || 0),
      priorityScore: score, restockUrgency: urgency,
    };
  }).sort((a, b) => b.priorityScore - a.priorityScore);
}

module.exports = { getAllData, buildStockReport, buildUnfulfilledReport, buildAdReport, buildRestockAnalysis, filterByDays, getDateRange };
