const axios = require('axios');

const SHEET_ID = process.env.GOOGLE_SHEET_ID || '15g3AekNWywdU_lDKJ3f4NCEzqiDogoPU1nCr7DRkA-U';

function csvUrl(gid) {
  return `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${gid}`;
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
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const values = parseLine(lines[i]);
    const row = {};
    headers.forEach((header, idx) => { row[header] = values[idx] !== undefined ? values[idx] : ''; });
    rows.push(row);
  }
  return rows;
}

async function fetchTab(gid, tabName) {
  const url = csvUrl(gid);
  try {
    console.log(`[Sheets] Fetching ${tabName} (gid=${gid})...`);
    const response = await axios.get(url, { timeout: 30000, maxRedirects: 5, responseType: 'text' });
    const text = typeof response.data === 'string' ? response.data : String(response.data);
    if (text.trim().startsWith('<!DOCTYPE') || text.trim().startsWith('<html')) {
      console.error(`[Sheets]   ERROR: Got HTML for ${tabName} — sheet may not be shared correctly`);
      return [];
    }
    const rows = parseCSV(text);
    console.log(`[Sheets]   ${tabName}: ${rows.length} rows, cols: ${rows[0] ? Object.keys(rows[0]).slice(0, 6).join(', ') + '...' : 'none'}`);
    return rows;
  } catch (error) {
    console.error(`[Sheets] FAILED ${tabName}: ${error.message}`);
    return [];
  }
}

function parseNum(val) {
  if (val === undefined || val === null || val === '') return 0;
  if (typeof val === 'number') return val;
  const cleaned = String(val).replace(/[$€£¥,\s%]/g, '');
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : num;
}

async function fetchAllSheetData() {
  const gids = {
    hyros: process.env.SHEET_GID_HYROS || '1915400051',
    conversion: process.env.SHEET_GID_CONVERSION || '559458627',
    stock: process.env.SHEET_GID_STOCK || '1157417973',
    unfulfilled: process.env.SHEET_GID_UNFULFILLED || '278632578',
  };

  const fetches = {};
  const promises = [];
  for (const [key, gid] of Object.entries(gids)) {
    if (gid) {
      promises.push(fetchTab(gid, key).then(rows => { fetches[key] = rows; }));
    } else {
      fetches[key] = [];
    }
  }
  await Promise.allSettled(promises);
  return fetches;
}

// Normalize stock tab
function normalizeStockData(rows) {
  return rows
    .filter(r => r['SM SKU'] && r['SM SKU'].trim())
    .map(r => ({
      masterSku: r['SM SKU']?.trim(),
      dcpSku: r['DCP SKU']?.trim() || '',
      productName: r['Product Name']?.trim() || '',
      unitCost: parseNum(r['Unit Cost']),
      previousStocks: parseNum(r['Previous Stocks']),
      stocksReceived: parseNum(r['Stocks Received']),
      receipts: parseNum(r['receipts']),
      returns: parseNum(r['returns']),
      others: parseNum(r['others']),
      stocksShipped: parseNum(r['Stocks Shipped']),
      purchasedStocks: parseNum(r['Purchased Stocks']),
      dcpOrderQty: parseNum(r['DSCP-Order QTY']),
      dcpAvailableStock: parseNum(r['DSCP-Available Stock']),
      stocksInHand: parseNum(r['Stocks in Hand']),
      stockForecast: parseNum(r['Stock Forecast']),
      location: r['Location']?.trim() || '',
      sourcedBy: r['Sourced By']?.trim() || '',
      date: r['Date']?.trim() || '',
      dcpReply: r['DSCP reply']?.trim() || '',
    }));
}

// Normalize Hyros tab (Name, Clicks, Cost, ROAS, Sales...)
function normalizeHyrosData(rows) {
  return rows
    .filter(r => r['Name'] && r['Name'].trim())
    .map(r => ({
      name: r['Name']?.trim(),
      clicks: parseNum(r['Clicks']),
      cost: parseNum(r['Cost']),
      totalRevenue: parseNum(r['Total Revenue']),
      revenue: parseNum(r['Revenue']),
      profit: parseNum(r['Profit']),
      netProfit: parseNum(r['Net Profit']),
      roas: parseNum(r['ROAS']),
      sales: parseNum(r['Sales']),
      costPerSale: parseNum(r['Cost per Sale']),
      leads: parseNum(r['Leads']),
      newCustomers: parseNum(r['New Customers']),
      cac: parseNum(r['CAC']),
      ctr: parseNum(r['CTR']),
      cvr: parseNum(r['CVR']),
      averageOrderValue: parseNum(r['Average Order Value']),
      ltv30: parseNum(r['30 Days LTV']),
      ltv60: parseNum(r['60 Days LTV']),
      ltv90: parseNum(r['90 Days LTV']),
      trafficSource: r['Traffic Source']?.trim() || '',
      sourceCategory: r['Source Category']?.trim() || '',
      account: r['Account']?.trim() || '',
    }));
}

// Normalize Ads Conversion tab (network, campaign_name, sku, spend...)
function normalizeConversionData(rows) {
  return rows
    .filter(r => r['campaign_name'] || r['sku'])
    .map(r => ({
      network: r['network']?.trim() || '',
      campaignName: r['campaign_name']?.trim() || '',
      date: r['date']?.trim() || '',
      country: r['country']?.trim() || '',
      friendlyName: r['friendly_name']?.trim() || '',
      spend: parseNum(r['spend']),
      altFriendlyName: r['alt_friendly_name']?.trim() || '',
      sku: r['sku']?.trim() || '',
      upc: r['upc']?.trim() || '',
      upcNew: r['upc_new']?.trim() || '',
    }));
}

// Normalize Unfulfilled tab
function normalizeUnfulfilledData(rows) {
  if (!rows.length) return [];
  return rows
    .filter(r => r['Lineitem sku'] || r['Lineitem name'])
    .map(r => ({
      masterSku: r['Lineitem sku']?.trim() || '',
      productName: r['Lineitem name']?.trim() || '',
      friendlyName: r['Friendly Name']?.trim() || '',
      quantity: parseNum(r['Lineitem quantity']) || 1,
      variantQty: parseNum(r['Variant Qty']),
      totalQty: parseNum(r['Total Qty']),
      store: r['Warehouse']?.trim() || '',
      orderNumber: r['Name']?.trim() || '',
      date: r['Created at']?.trim() || '',
      country: r['Country']?.trim() || r['Shipping Country']?.trim() || '',
      shippingCountry: r['Shipping Country']?.trim() || '',
      upc: r['UPC']?.trim() || '',
      daysUnfulfilled: parseNum(r['Days Unfulfilled']),
    }));
}

module.exports = { fetchAllSheetData, normalizeStockData, normalizeHyrosData, normalizeConversionData, normalizeUnfulfilledData, parseNum };
