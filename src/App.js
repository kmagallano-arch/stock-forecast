import React, { useState, useCallback } from 'react';
import { BrowserRouter, Routes, Route, NavLink } from 'react-router-dom';
import Dashboard from './pages/Dashboard';
import StockReport from './pages/StockReport';
import UnfulfilledReport from './pages/UnfulfilledReport';
import RestockAnalysis from './pages/RestockAnalysis';
import { triggerRefresh } from './hooks/useApi';
import './styles/dashboard.css';

function Sidebar() {
  const [refreshing, setRefreshing] = useState(false);
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try { await triggerRefresh(); } catch (e) { console.error(e); }
    finally { setTimeout(() => setRefreshing(false), 2000); }
  }, []);

  return (
    <aside className="sidebar">
      <div className="sidebar-brand"><h1>Stock Forecast</h1><span>Dashboard</span></div>
      <nav className="sidebar-nav">
        <NavLink to="/" end className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <span className="nav-icon">📊</span><span>Overview</span>
        </NavLink>
        <NavLink to="/stock" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <span className="nav-icon">📦</span><span>Stock Report</span>
        </NavLink>
        <NavLink to="/unfulfilled" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <span className="nav-icon">🛒</span><span>Unfulfilled</span>
        </NavLink>
        <NavLink to="/restock" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <span className="nav-icon">📈</span><span>Restock Analysis</span>
        </NavLink>
      </nav>
      <div className="sidebar-footer">
        <div className="refresh-status">Source: Google Sheets</div>
        <button className="refresh-btn" onClick={handleRefresh} disabled={refreshing}>
          {refreshing ? 'Refreshing...' : '↻ Refresh Now'}
        </button>
      </div>
    </aside>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <div className="app">
        <Sidebar />
        <main className="main-content">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/stock" element={<StockReport />} />
            <Route path="/unfulfilled" element={<UnfulfilledReport />} />
            <Route path="/restock" element={<RestockAnalysis />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
