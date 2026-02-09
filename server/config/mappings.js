// Maps Hyros "Name" column to product identifiers
// Update these based on your actual Hyros product/campaign names
const adNameToSkuMap = {
  // 'dashcam 4k': 'SM-DC-4K',
};

const USE_DIRECT_SKU_MATCH = true;

function getSkuFromAdName(adName) {
  if (!adName) return null;
  const lower = adName.toLowerCase();
  for (const [key, sku] of Object.entries(adNameToSkuMap)) {
    if (lower.includes(key.toLowerCase())) return sku;
  }
  return null;
}

function getSkuFromConversionSku(convSku) {
  if (!convSku) return null;
  return convSku;
}

module.exports = { adNameToSkuMap, USE_DIRECT_SKU_MATCH, getSkuFromAdName, getSkuFromConversionSku };
