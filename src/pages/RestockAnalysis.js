import React, { useState, useMemo } from 'react';
import { useApi } from '../hooks/useApi';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';

const DAYS_OPTIONS = [{ label: 'All Time', value: 0 }, { label: '7 Days', value: 7 }, { label: '14 Days', value: 14 }, { label: '30 Days', value: 30 }, { label: '60 Days', value: 60 }, { label: '90 Days', value: 90 }];
const UC = { critical:'#ef4444', high:'#f97316', medium:'#fbbf24', low:'#34d399' };
const HC = { strong:'#34d399', moderate:'#fbbf24', weak:'#f97316', dead:'#ef4444', no_ads:'#5a6275', no_data:'#5a6275', unknown:'#5a6275' };
const HL = { strong:'Strong', moderate:'Moderate', weak:'Weak', dead:'Poor', no_ads:'No Ads', no_data:'No Data', unknown:'Unknown' };

export default function RestockAnalysis() {
  const [days, setDays] = useState(0);
  const { data, loading } = useApi('/restock', { refreshInterval: 60000, days: days || undefined });
  const [urgency, setUrgency] = useState('');
  const [convHealth, setConvHealth] = useState('');
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState(null);
  const [showRestockOnly, setShowRestockOnly] = useState(false);
  const analysis = data?.data || [];
  const summary = data?.summary || {};

  const filtered = useMemo(() => {
    let r = [...analysis];
    if (urgency) r = r.filter(a => a.restockUrgency === urgency);
    if (convHealth) r = r.filter(a => a.conversionHealth === convHealth);
    if (showRestockOnly) r = r.filter(a => a.shouldRestock);
    if (search) { const q = search.toLowerCase(); r = r.filter(a => a.productName?.toLowerCase().includes(q) || a.masterSku?.toLowerCase().includes(q) || (a.friendlyName||'').includes(q)); }
    return r;
  }, [analysis, urgency, convHealth, showRestockOnly, search]);

  const chart = analysis.filter(a => a.priorityScore > 20).slice(0, 15).map(a => ({
    name: a.friendlyName || a.masterSku?.slice(0, 12), priority: a.priorityScore, urgency: a.restockUrgency
  }));

  const healthCounts = useMemo(() => {
    const c = { strong: 0, moderate: 0, weak: 0, dead: 0, no_ads: 0 };
    analysis.forEach(a => { if (c[a.conversionHealth] !== undefined) c[a.conversionHealth]++; });
    return c;
  }, [analysis]);

  if (loading && !analysis.length) return <div className="loading-state"><div className="loading-spinner"/>Loading...</div>;

  return (
    <div>
      <div className="page-header" style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
        <div><h2>Restock Analysis</h2><p>Stock (by SKU) + Ad Performance (by Friendly Name) + Conversion Rate + Unfulfilled {days ? `— Ads filtered to past ${days} days` : '— All time'}</p></div>
        <select className="filter-select" value={days} onChange={e=>setDays(Number(e.target.value))} style={{width:140}}>
          {DAYS_OPTIONS.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>

      <div className="summary-grid">
        <div className="summary-card"><div className="summary-label">Should Restock</div>
          <div className="summary-value" style={{color:'#f97316'}}>{analysis.filter(a=>a.shouldRestock && a.priorityScore>=55).length}</div>
          <div className="summary-detail">High/critical priority</div></div>
        <div className="summary-card"><div className="summary-label">Hold / Don't Restock</div>
          <div className="summary-value" style={{color:'#ef4444'}}>{analysis.filter(a=>!a.shouldRestock).length}</div>
          <div className="summary-detail">Poor conversion — fix ads first</div></div>
        <div className="summary-card"><div className="summary-label">Strong Converters</div>
          <div className="summary-value" style={{color:'#34d399'}}>{healthCounts.strong}</div>
          <div className="summary-detail">ROAS 3x+ — scale up</div></div>
        <div className="summary-card"><div className="summary-label">Est. Restock Cost</div>
          <div className="summary-value">€{(summary.totalEstimatedCost||0).toLocaleString(undefined,{maximumFractionDigits:0})}</div></div>
      </div>

      {chart.length > 0 && <div className="chart-container">
        <div className="chart-title">Restock Priority (Top 15)</div>
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={chart}><XAxis dataKey="name" tick={{fontSize:10,fill:'#5a6275'}} angle={-35} textAnchor="end" height={60}/>
            <YAxis tick={{fontSize:11,fill:'#5a6275'}} domain={[0,100]}/>
            <Tooltip contentStyle={{background:'#161a24',border:'1px solid #252a3a',borderRadius:8,fontSize:12}} formatter={v=>[`${v}/100`,'Priority']}/>
            <Bar dataKey="priority" radius={[4,4,0,0]}>{chart.map((e,i)=><Cell key={i} fill={UC[e.urgency]}/>)}</Bar></BarChart>
        </ResponsiveContainer></div>}

      <div className="filters-bar">
        <input className="search-input" placeholder="Search SKU, product, friendly name..." value={search} onChange={e=>setSearch(e.target.value)}/>
        <select className="filter-select" value={urgency} onChange={e=>setUrgency(e.target.value)}>
          <option value="">All Urgency</option><option value="critical">Critical</option><option value="high">High</option>
          <option value="medium">Medium</option><option value="low">Low</option></select>
        <select className="filter-select" value={convHealth} onChange={e=>setConvHealth(e.target.value)}>
          <option value="">All Conv. Health</option><option value="strong">Strong (3x+)</option><option value="moderate">Moderate (2x+)</option>
          <option value="weak">Weak (1.2x+)</option><option value="dead">Poor (&lt;1.2x)</option><option value="no_ads">No Ads</option></select>
        <label style={{display:'flex',alignItems:'center',gap:6,fontSize:13,color:'var(--text-secondary)',cursor:'pointer'}}>
          <input type="checkbox" checked={showRestockOnly} onChange={e=>setShowRestockOnly(e.target.checked)} style={{accentColor:'var(--accent)'}}/> Restock recommended only
        </label>
      </div>

      <div className="data-table-wrapper"><div className="table-scroll"><table className="data-table">
        <thead><tr>
          <th></th><th>Product</th><th>Friendly Name</th><th className="right">Stock</th><th className="right">Days Left</th>
          <th className="right">Ad Spend</th><th className="right">ROAS</th><th>Conv. Health</th>
          <th className="right">Unf. 3d+ Orders</th><th className="right">Unf. 7d+ Qty</th>
          <th>Priority</th><th>Recommendation</th>
        </tr></thead>
        <tbody>{filtered.map(item => {
          const key = item.masterSku + item.location;
          const exp = expanded === key;
          return (
            <React.Fragment key={key}>
              <tr onClick={()=>setExpanded(exp?null:key)} style={{cursor:'pointer'}}>
                <td style={{fontSize:10,color:'var(--text-tertiary)'}}>{exp?'▼':'▶'}</td>
                <td><div style={{fontWeight:500}}>{item.productName}</div><div className="mono" style={{fontSize:11,color:'var(--text-tertiary)'}}>{item.masterSku}</div></td>
                <td style={{color:item.friendlyName?'var(--accent)':'var(--text-tertiary)',fontWeight:item.friendlyName?500:400}}>{item.friendlyName||'—'}</td>
                <td className="right mono" style={{fontWeight:600,color:item.stocksInHand<=0?'#ef4444':item.stocksInHand<=50?'#f97316':'var(--text-primary)'}}>{item.stocksInHand?.toLocaleString()}</td>
                <td className="right mono" style={{color:item.daysOfStock<=7?'#ef4444':item.daysOfStock<=30?'#f97316':item.daysOfStock>=999?'var(--text-tertiary)':'var(--text-primary)'}}>
                  {item.daysOfStock>=999?'∞':item.daysOfStock}</td>
                <td className="right mono">{item.adSpend>0?`€${item.adSpend.toLocaleString(undefined,{maximumFractionDigits:0})}`:'—'}</td>
                <td className="right mono" style={{color:item.roas>=3?'#34d399':item.roas>=2?'#fbbf24':item.roas>=1.2?'#f97316':item.roas>0?'#ef4444':'var(--text-tertiary)'}}>
                  {item.roas>0?`${item.roas.toFixed(1)}x`:'—'}</td>
                <td><span style={{display:'inline-flex',padding:'2px 8px',borderRadius:100,fontSize:11,fontWeight:600,
                  background:`${HC[item.conversionHealth]}18`,color:HC[item.conversionHealth]}}>
                  {HL[item.conversionHealth]||item.conversionHealth}</span></td>
                <td className="right mono" style={{color:item.unfOrders3plus>0?'#f97316':'var(--text-tertiary)'}}>
                  {item.unfOrders3plus>0?item.unfOrders3plus:'—'}</td>
                <td className="right mono" style={{color:item.unfQty7plus>0?'#ef4444':'var(--text-tertiary)',fontWeight:item.unfQty7plus>0?600:400}}>
                  {item.unfQty7plus>0?item.unfQty7plus:'—'}</td>
                <td><div style={{display:'flex',alignItems:'center',gap:6}}>
                  <div className="priority-bar"><div className="priority-bar-fill" style={{width:`${item.priorityScore}%`,background:UC[item.restockUrgency]}}/></div>
                  <span style={{fontSize:11,fontFamily:'var(--font-mono)',color:'var(--text-secondary)'}}>{item.priorityScore}</span></div></td>
                <td style={{fontSize:12,maxWidth:200,color:item.shouldRestock?'var(--text-primary)':'#ef4444',fontWeight:item.shouldRestock?400:600}}>
                  {item.recommendation}</td>
              </tr>
              {exp && <tr><td colSpan={12} style={{background:'var(--bg-secondary)',padding:'20px 24px'}}>
                <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr 1fr',gap:28,fontSize:13,color:'var(--text-secondary)',lineHeight:1.9}}>
                  <div>
                    <div style={{fontSize:11,fontWeight:700,color:'var(--text-tertiary)',marginBottom:8,textTransform:'uppercase',letterSpacing:'0.06em'}}>Stock (by SKU)</div>
                    In Hand: <b style={{color:'var(--text-primary)'}}>{item.stocksInHand?.toLocaleString()}</b><br/>
                    Effective: <b style={{color:'var(--text-primary)'}}>{item.effectiveStock?.toLocaleString()}</b><br/>
                    Days Left: <b style={{color:item.daysOfStock<=14?'#ef4444':'var(--text-primary)'}}>{item.daysOfStock>=999?'∞':item.daysOfStock}</b><br/>
                    Daily Rate: <b style={{color:'var(--text-primary)'}}>{item.dailySellRate}/day</b><br/>
                    Shipped: <b style={{color:'var(--text-primary)'}}>{item.stocksShipped}</b><br/>
                    Unit Cost: <b style={{color:'var(--text-primary)'}}>€{item.unitCost}</b>
                  </div>
                  <div>
                    <div style={{fontSize:11,fontWeight:700,color:'var(--text-tertiary)',marginBottom:8,textTransform:'uppercase',letterSpacing:'0.06em'}}>Ads — {item.friendlyName||'N/A'} {days?`(${days}d)`:''}</div>
                    Spend: <b style={{color:'var(--text-primary)'}}>€{item.adSpend?.toLocaleString()}</b><br/>
                    Revenue: <b style={{color:'var(--text-primary)'}}>€{item.adRevenue?.toLocaleString()}</b><br/>
                    ROAS: <b style={{color:item.roas>=3?'#34d399':item.roas>=2?'#fbbf24':'var(--text-primary)'}}>{item.roas?.toFixed(2)}x</b><br/>
                    Sales: <b style={{color:'var(--text-primary)'}}>{item.sales}</b><br/>
                    Cost/Sale: <b style={{color:'var(--text-primary)'}}>€{item.costPerSale}</b><br/>
                    Profit: <b style={{color:item.adProfit>0?'#34d399':'#ef4444'}}>€{item.adProfit?.toLocaleString()}</b>
                  </div>
                  <div>
                    <div style={{fontSize:11,fontWeight:700,color:'var(--text-tertiary)',marginBottom:8,textTransform:'uppercase',letterSpacing:'0.06em'}}>Unfulfilled Orders</div>
                    Unique Orders: <b style={{color:'var(--text-primary)'}}>{item.unfUniqueOrders}</b><br/>
                    Total Qty (all SKUs): <b style={{color:'var(--text-primary)'}}>{item.unfTotalQty}</b><br/>
                    This SKU Qty: <b style={{color:'var(--text-primary)'}}>{item.unfQtyThisSku}</b><br/>
                    <span style={{color:'#f97316'}}>3+ days:</span> <b>{item.unfOrders3plus} orders / {item.unfQty3plus} units</b><br/>
                    <span style={{color:'#ef4444'}}>7+ days:</span> <b>{item.unfOrders7plus} orders / {item.unfQty7plus} units</b>
                  </div>
                  <div>
                    <div style={{fontSize:11,fontWeight:700,color:'var(--text-tertiary)',marginBottom:8,textTransform:'uppercase',letterSpacing:'0.06em'}}>Recommendation</div>
                    <div style={{padding:'10px 14px',borderRadius:8,background:item.shouldRestock?'rgba(52,211,153,0.08)':'rgba(239,68,68,0.08)',
                      color:item.shouldRestock?'#34d399':'#ef4444',fontWeight:600,fontSize:13,marginBottom:10}}>
                      {item.recommendation}
                    </div>
                    <div style={{fontSize:12,color:HC[item.conversionHealth],marginBottom:8}}>
                      ● {item.conversionNote}
                    </div>
                    {(item.restockReason||[]).map((r,i) => (
                      <div key={i} style={{fontSize:12,color:'var(--text-secondary)',paddingLeft:10,borderLeft:'2px solid var(--border)',marginBottom:4}}>
                        {r}
                      </div>
                    ))}
                    {item.shouldRestock && item.suggestedOrderQty > 0 && (
                      <div style={{marginTop:10,fontSize:12}}>
                        Order: <b style={{color:'var(--accent)'}}>{item.suggestedOrderQty?.toLocaleString()} units</b> (€{item.estimatedCost?.toLocaleString(undefined,{maximumFractionDigits:0})})
                      </div>
                    )}
                  </div>
                </div>
              </td></tr>}
            </React.Fragment>
          );
        })}</tbody></table></div></div>
      {filtered.length === 0 && <div style={{textAlign:'center',padding:40,color:'var(--text-tertiary)'}}>No products match filters</div>}
    </div>
  );
}
