import { useState, useEffect, useCallback } from 'react';

const isDev = window.location.hostname === 'localhost' && window.location.port !== '4000';
const API_BASE = isDev ? 'http://localhost:4000/api' : '/api';

export function useApi(endpoint, options = {}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const { refreshInterval, days } = options;

  const fullEndpoint = days
    ? `${endpoint}${endpoint.includes('?') ? '&' : '?'}days=${days}`
    : endpoint;

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch(`${API_BASE}${fullEndpoint}`);
      const json = await res.json();
      setData(json);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [fullEndpoint]);

  useEffect(() => {
    fetchData();
    if (refreshInterval) {
      const id = setInterval(fetchData, refreshInterval);
      return () => clearInterval(id);
    }
  }, [fetchData, refreshInterval]);

  return { data, loading, error, refetch: fetchData };
}

export async function triggerRefresh() {
  const res = await fetch(`${API_BASE}/refresh`, { method: 'POST' });
  return res.json();
}
