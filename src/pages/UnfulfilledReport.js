import React, { useState, useMemo } from 'react';
import { useApi } from '../hooks/useApi';

const DAYS_OPTIONS = [{ label: 'All Time', value: 0 }, { label: '7 Days', value: 7 }, { label: '14 Days', value: 14 }, { label: '30 Days', value: 30 }];

export default function UnfulfilledReport() {
  const [days, setDays] = useState(0);
  const [view, setView] = useState('product');
  const [search, setSearch] = useState('');
  const { data, loading } = useApi('/unfulfilled', { refreshInterval: 60000, days: days || undefined });
  const report = data || {};

  const filteredProducts = useMemo(() => {
    let r = report.byProduct || [];
    if (search) { const q = search.toLowerCase(); r = r.filter(p => p.productName?.toLowerCase().includes(q) || p.masterSku?.toLowerCase().includes(q) || (p.friendlyName||'').toLowerCase().includes(q)); }
    return r;
  }, [report.byProduct, search]);

  if (loading && !data) return <div className="loading-state"><div className="loading-spinner"/>Loading...</div>;

  return (<div>
    <div className="page-header" style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
      <div><h2>Unfulfilled Orders</h2><p>{report.totalOrders||0} orders, {report.totalItems||0} items {days ? `(past ${days} days)` : ''}</p></div>
      <select className="filter-select" value={days} onChange={e=>setDays(Number(e.target.value))} style={{width:140}}>
        {DAYS_OPTIONS.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>

    <div className="summary-grid">
      <div className="summary-card"><div className="summary-label">Total Items</div><div className="summary-value" style={{color:'#ef4444'}}>{(report.totalItems||0).toLocaleString()}</div></div>
      <div className="summary-card"><div className="summary-label">3+ Days Unfulfilled</div><div className="summary-value" style={{color:'#f97316'}}>{(report.total3plus||0).toLocaleString()}</div><div className="summary-detail">{report.orders3plus||0} orders</div></div>
      <div className="summary-card"><div className="summary-label">7+ Days Unfulfilled</div><div className="summary-value" style={{color:'#ef4444'}}>{(report.total7plus||0).toLocaleString()}</div><div className="summary-detail">{report.orders7plus||0} orders</div></div>
      <div className="summary-card"><div className="summary-label">Warehouses</div><div className="summary-value">{(report.byStore||[]).length}</div></div>
    </div>

    <div className="filters-bar">
      <input className="search-input" placeholder="Search product, SKU, friendly name..." value={search} onChange={e=>setSearch(e.target.value)}/>
      <div style={{display:'flex',gap:4}}>{['product','store','raw'].map(v=>(
        <button key={v} onClick={()=>setView(v)} className={`tab-btn ${view===v?'active':''}`}>{v==='product'?'By Product':v==='store'?'By Store':'Raw Data'}</button>
      ))}</div>
    </div>

    {view==='product' && <div className="data-table-wrapper"><div className="table-scroll"><table className="data-table">
      <thead><tr><th>Product / Friendly Name</th><th>SKU</th><th className="right">Total Qty</th><th className="right">3+ Days</th><th className="right">7+ Days</th><th>Warehouse Breakdown</th><th>Country Breakdown</th></tr></thead>
      <tbody>{filteredProducts.map(p=>(
        <tr key={p.masterSku||p.friendlyName}><td style={{fontWeight:500}}>{p.friendlyName || p.productName}<br/><span style={{fontSize:11,color:'var(--text-tertiary)'}}>{p.productName !== p.friendlyName ? p.productName : ''}</span></td>
          <td className="mono">{p.masterSku}</td>
          <td className="right mono" style={{fontWeight:600,color:'#f97316'}}>{p.totalQuantity}</td>
          <td className="right mono" style={{color:p.qty3plus>0?'#f97316':'var(--text-tertiary)',fontWeight:p.qty3plus>0?600:400}}>{p.qty3plus||0}</td>
          <td className="right mono" style={{color:p.qty7plus>0?'#ef4444':'var(--text-tertiary)',fontWeight:p.qty7plus>0?600:400}}>{p.qty7plus||0}</td>
          <td>{Object.entries(p.byStore||{}).slice(0,4).map(([s,q])=><span key={s} className="store-pill">{s}: {q}</span>)}</td>
          <td>{Object.entries(p.byCountry||{}).slice(0,4).map(([c,q])=><span key={c} className="store-pill">{c}: {q}</span>)}</td></tr>))}</tbody>
    </table></div></div>}

    {view==='store' && <div className="data-table-wrapper"><div className="table-scroll"><table className="data-table">
      <thead><tr><th>Warehouse</th><th className="right">Total Qty</th><th className="right">3+ Days</th><th className="right">7+ Days</th><th className="right">Orders</th></tr></thead>
      <tbody>{(report.byStore||[]).map(s=>(
        <tr key={s.store}><td style={{fontWeight:500}}>{s.store}</td><td className="right mono" style={{fontWeight:600}}>{s.totalQuantity}</td>
          <td className="right mono" style={{color:s.qty3plus>0?'#f97316':'var(--text-tertiary)'}}>{s.qty3plus||0}</td>
          <td className="right mono" style={{color:s.qty7plus>0?'#ef4444':'var(--text-tertiary)'}}>{s.qty7plus||0}</td>
          <td className="right mono">{s.orderCount}</td></tr>))}</tbody>
    </table></div></div>}

    {view==='raw' && <div className="data-table-wrapper"><div className="table-scroll"><table className="data-table">
      <thead><tr><th>Order</th><th>SKU</th><th>Product</th><th>Friendly Name</th><th className="right">Qty</th><th>Store</th><th>Country</th><th className="right">Days Unf.</th></tr></thead>
      <tbody>{(report.rawData||[]).slice(0,200).map((r,i)=>(
        <tr key={i}><td className="mono">{r.orderNumber}</td><td className="mono">{r.masterSku}</td><td>{r.productName}</td><td style={{color:'var(--accent)'}}>{r.friendlyName}</td>
          <td className="right mono">{r.quantity}</td><td>{r.store}</td><td>{r.country}</td>
          <td className="right mono" style={{color:r.daysUnfulfilled>=7?'#ef4444':r.daysUnfulfilled>=3?'#f97316':'var(--text-primary)',fontWeight:r.daysUnfulfilled>=3?600:400}}>{r.daysUnfulfilled}</td></tr>))}</tbody>
    </table></div></div>}
  </div>);
}
