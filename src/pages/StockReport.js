import React, { useState, useMemo } from 'react';
import { useApi } from '../hooks/useApi';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';

const DAYS_OPTIONS = [{ label: 'All Time', value: 0 }, { label: '7 Days', value: 7 }, { label: '14 Days', value: 14 }, { label: '30 Days', value: 30 }, { label: '60 Days', value: 60 }, { label: '90 Days', value: 90 }];
const SC = { out_of_stock:'#ef4444', critical:'#f97316', low:'#fbbf24', warning:'#a78bfa', healthy:'#34d399' };
const SL = { out_of_stock:'Out of Stock', critical:'Critical', low:'Low', warning:'Warning', healthy:'Healthy' };

export default function StockReport() {
  const [days, setDays] = useState(0);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const { data, loading } = useApi('/stock', { refreshInterval: 60000, days: days || undefined });
  const report = data?.data || [];

  const filtered = useMemo(() => {
    let r = [...report];
    if (status) r = r.filter(p => p.status === status);
    if (search) { const q = search.toLowerCase(); r = r.filter(p => p.productName?.toLowerCase().includes(q) || p.masterSku?.toLowerCase().includes(q)); }
    return r;
  }, [report, status, search]);

  const chart = report.filter(p => p.stocksInHand > 0).slice(0, 15).map(p => ({
    name: p.masterSku?.slice(0, 12), stock: p.stocksInHand, status: p.status
  }));

  if (loading && !report.length) return <div className="loading-state"><div className="loading-spinner"/>Loading...</div>;

  return (<div>
    <div className="page-header" style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
      <div><h2>Stock Report</h2><p>{report.length} products {days ? `(${days}-day report)` : '(all dates)'}</p></div>
      <select className="filter-select" value={days} onChange={e=>setDays(Number(e.target.value))} style={{width:140}}>
        {DAYS_OPTIONS.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>

    {chart.length > 0 && <div className="chart-container"><div className="chart-title">Top Stock Levels</div>
      <ResponsiveContainer width="100%" height={220}><BarChart data={chart}>
        <XAxis dataKey="name" tick={{fontSize:10,fill:'#5a6275'}} angle={-35} textAnchor="end" height={50}/>
        <YAxis tick={{fontSize:11,fill:'#5a6275'}}/>
        <Tooltip contentStyle={{background:'#161a24',border:'1px solid #252a3a',borderRadius:8}}/>
        <Bar dataKey="stock" radius={[4,4,0,0]}>{chart.map((e,i)=><Cell key={i} fill={SC[e.status]}/>)}</Bar>
      </BarChart></ResponsiveContainer></div>}

    <div className="filters-bar">
      <input className="search-input" placeholder="Search SKU or product..." value={search} onChange={e=>setSearch(e.target.value)}/>
      <select className="filter-select" value={status} onChange={e=>setStatus(e.target.value)}>
        <option value="">All Status</option>{Object.entries(SL).map(([k,v])=><option key={k} value={k}>{v}</option>)}
      </select>
    </div>

    <div className="data-table-wrapper"><div className="table-scroll"><table className="data-table">
      <thead><tr><th>Product</th><th>SM SKU</th><th>DCP SKU</th><th>Location</th><th className="right">In Hand</th>
        <th className="right">Shipped</th><th className="right">Unfulfilled</th><th className="right">Effective</th><th>Status</th><th>Date</th></tr></thead>
      <tbody>{filtered.slice(0, 200).map((p, i) => (
        <tr key={i}><td style={{fontWeight:500}}>{p.productName}</td><td className="mono">{p.masterSku}</td><td className="mono">{p.dcpSku}</td>
          <td>{p.location}</td>
          <td className="right mono" style={{fontWeight:600}}>{p.stocksInHand?.toLocaleString()}</td>
          <td className="right mono">{p.stocksShipped}</td>
          <td className="right mono" style={{color:p.unfulfilledQty>0?'#f97316':'var(--text-tertiary)'}}>{p.unfulfilledQty||0}</td>
          <td className="right mono" style={{fontWeight:600,color:p.effectiveStock<=0?'#ef4444':p.effectiveStock<=50?'#f97316':'var(--text-primary)'}}>{p.effectiveStock?.toLocaleString()}</td>
          <td><span style={{display:'inline-flex',padding:'2px 8px',borderRadius:100,fontSize:11,fontWeight:600,background:`${SC[p.status]}18`,color:SC[p.status]}}>{SL[p.status]}</span></td>
          <td style={{fontSize:11,color:'var(--text-tertiary)'}}>{p.date}</td>
        </tr>))}</tbody>
    </table></div></div>
    {filtered.length > 200 && <div style={{textAlign:'center',padding:16,color:'var(--text-tertiary)',fontSize:13}}>Showing 200 of {filtered.length}</div>}
  </div>);
}
