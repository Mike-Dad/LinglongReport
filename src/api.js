/** API wrapper for Linglong BI backend (port 5001, proxied via Vite /api).
 *
 * All functions return parsed JSON. Network errors are thrown.
 */

const API_BASE = '/api';

async function request(url, options = {}) {
  const res = await fetch(`${API_BASE}${url}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return res.json();
}

// ── Config ──

export const api = {
  getConfig: () => request('/config'),
  updateConfig: (data) => request('/config', { method: 'PUT', body: JSON.stringify(data) }),

  // ── Data Sources ──

  listDatasources: () => request('/datasources'),
  createDatasource: (data) => request('/datasources', { method: 'POST', body: JSON.stringify(data) }),
  updateDatasource: (id, data) => request(`/datasources/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteDatasource: (id) => request(`/datasources/${id}`, { method: 'DELETE' }),
  testConnection: (id) => request(`/datasources/${id}/test`, { method: 'POST' }),
  getTableColumns: (id, table) => request(`/datasources/${id}/columns?table=${encodeURIComponent(table)}`),

  /** Upload a file to the server, returning {ok, file_path, sheets}. */
  uploadFile: async (file) => {
    const formData = new FormData();
    formData.append("file", file);
    const res = await fetch(`${API_BASE}/datasources/upload`, {
      method: "POST",
      body: formData,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(err.error || `HTTP ${res.status}`);
    }
    return res.json();
  },

  // ── Report Types ──

  listReportTypes: (datasourceId) =>
    request(`/report-types${datasourceId ? `?datasource_id=${datasourceId}` : ''}`),
  createReportType: (data) => request('/report-types', { method: 'POST', body: JSON.stringify(data) }),
  updateReportType: (id, data) => request(`/report-types/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteReportType: (id) => request(`/report-types/${id}`, { method: 'DELETE' }),
  getDimensions: (rtId) => request(`/report-types/${rtId}/dimensions`),
  getMetrics: (rtId) => request(`/report-types/${rtId}/metrics`),

  // ── Dimension Mappings ──

  listMappings: (reportTypeId) =>
    request(`/dimension-mappings${reportTypeId ? `?report_type_id=${reportTypeId}` : ''}`),
  createMapping: (data) => request('/dimension-mappings', { method: 'POST', body: JSON.stringify(data) }),
  updateMapping: (id, data) => request(`/dimension-mappings/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteMapping: (id) => request(`/dimension-mappings/${id}`, { method: 'DELETE' }),

  // Sub-dimensions
  // ── Data Dictionaries ──

  listDicts: (reportTypeId) =>
    request(`/data-dicts${reportTypeId ? `?report_type_id=${reportTypeId}` : ''}`),
  saveDict: (data) => request('/data-dicts', { method: 'POST', body: JSON.stringify(data) }),
  deleteDict: (id) => request(`/data-dicts/${id}`, { method: 'DELETE' }),

  // ── Dimension Values ──

  getDimValues: (dimId, reportTypeId) =>
    request(`/dimension-values/${dimId}${reportTypeId ? `?report_type_id=${reportTypeId}` : ''}`)
      .then(r => r.values || []),

  // ── Query Execution ──

  executeQuery: (params) => request('/query', { method: 'POST', body: JSON.stringify(params) }),
};

export default api;
