import React, { useState } from 'react';
import { useApi } from '../hooks/useApi';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';

const DAYS_OPTIONS = [{ label: 'All Time', value: 0 }, { label: '7 Days', value: 7 }, { label: '14 Days', value: 14 }, { label: '30 Days', value: 30 }, { label: '60 Days', value: 60 }, { label: '90 Days', value: 90 }];
const SC = { outOfStock:'#ef4444', critical:'#f97316', low:'#fbbf24', warning:'#a78bfa', healthy:'#34d399' };

export default function Dashboard() {
  const [days, setDays] = useState(0);
  const { data, loading } = useApi('/summary', { refreshInterval: 60000, days: days || undefined });
  if (loading && !data) return <div className="loading-state"><div className="loading-spinner"/>Loading...</div>;
  const s = data?.stockSummary || {}; const u = data?.unfulfilledSummary || {}; const r = data?.restockSummary || {}; const a = data?.adSummary || {};
  const pie = [{ name:'Out of Stock',value:s.outOfStock,color:SC.outOfStock },{ name:'Critical',value:s.critical,color:SC.critical },
    { name:'Low',value:s.low,color:SC.low },{ name:'Warning',value:s.warning,color:SC.warning },{ name:'Healthy',value:s.healthy,color:SC.healthy }].filter(p=>p.value>0);

  return (<div>
    <div className="page-header" style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
      <div><h2>Overview</h2><p>Dashboard summary {days ? `(past ${days} days)` : '(all time)'}</p></div>
      <select className="filter-select" value={days} onChange={e=>setDays(Number(e.target.value))} style={{width:140}}>
        {DAYS_OPTIONS.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
    <div className="summary-grid">
      <div className="summary-card"><div className="summary-label">Total Products</div><div className="summary-value">{s.totalProducts?.toLocaleString()}</div></div>
      <div className="summary-card"><div className="summary-label">Out of Stock</div><div className="summary-value" style={{color:'#ef4444'}}>{s.outOfStock?.toLocaleString()}</div></div>
      <div className="summary-card"><div className="summary-label">Unfulfilled (3d+)</div><div className="summary-value" style={{color:'#f97316'}}>{(u.total3plus||0).toLocaleString()}</div></div>
      <div className="summary-card"><div className="summary-label">Restock Critical</div><div className="summary-value" style={{color:'#f97316'}}>{r.criticalItems}</div></div>
      <div className="summary-card"><div className="summary-label">Total Ad Spend</div><div className="summary-value">€{(a.totalSpend||0).toLocaleString(undefined,{maximumFractionDigits:0})}</div></div>
      <div className="summary-card"><div className="summary-label">Total Revenue</div><div className="summary-value" style={{color:'#34d399'}}>€{(a.totalRevenue||0).toLocaleString(undefined,{maximumFractionDigits:0})}</div></div>
      <div className="summary-card"><div className="summary-label">Avg ROAS</div><div className="summary-value">{a.avgROAS}x</div></div>
      <div className="summary-card"><div className="summary-label">Est. Restock Cost</div><div className="summary-value">€{(r.totalSuggestedCost||0).toLocaleString(undefined,{maximumFractionDigits:0})}</div></div>
    </div>
    {pie.length>0 && <div className="chart-container"><div className="chart-title">Stock Status Distribution</div>
      <ResponsiveContainer width="100%" height={260}><PieChart>
        <Pie data={pie} cx="50%" cy="50%" outerRadius={90} dataKey="value" label={({name,value})=>`${name}: ${value}`}>
          {pie.map((e,i)=><Cell key={i} fill={e.color}/>)}</Pie>
        <Tooltip contentStyle={{background:'#161a24',border:'1px solid #252a3a',borderRadius:8}}/>
      </PieChart></ResponsiveContainer></div>}
  </div>);
}
