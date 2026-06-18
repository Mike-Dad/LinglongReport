import React, { useState, useEffect, useCallback } from 'react';
import {
  X, Plus, Database, FileSpreadsheet, Trash2, CheckCircle2, XCircle,
  Link2, Link2Off, Settings2, Save, RefreshCw, ChevronDown, Table2,
  Columns3, ListTree, BookOpen, ArrowRight, GripVertical, Upload,
  Star,
} from 'lucide-react';
import api from './api.js';

const TABS = [
  { id: 'datasources', label: '数据源连接', icon: Database },
  { id: 'reporttypes', label: '报表类型', icon: Table2 },
  { id: 'mappings', label: '维度映射', icon: ListTree },
];

const DataSourceSettings = ({ visible, onClose }) => {
  const [activeTab, setActiveTab] = useState('datasources');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // ── Tab 1: Data Sources ──
  const [datasources, setDatasources] = useState([]);
  const [activeDsId, setActiveDsId] = useState(null); // currently active data source
  const [editingDs, setEditingDs] = useState(null); // null=add, obj=edit
  const [dsForm, setDsForm] = useState({ name: '', type: 'pg', host: '', port: 5432, db: '', user: '', password: '', file_path: '', sheet_name: '' });
  const [testResult, setTestResult] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [availableSheets, setAvailableSheets] = useState([]);

  // ── Tab 2: Report Types ──
  const [reportTypes, setReportTypes] = useState([]);
  const [activeRtId, setActiveRtId] = useState(null);
  const [selectedDsForRt, setSelectedDsForRt] = useState(null);
  const [editingRt, setEditingRt] = useState(null);
  const [rtForm, setRtForm] = useState({ name: '', description: '', table_name: '', date_col: '', dim_cols: [], met_cols: [] });
  const [sourceColumns, setSourceColumns] = useState([]); // columns of selected fact table
  const [lookupColumnGroups, setLookupColumnGroups] = useState([]); // [{table, label, columns}]
  // Track hidden lookup columns: { baseDimId: Set of col names }
  const [removedLookupCols, setRemovedLookupCols] = useState({});
  const [availableTables, setAvailableTables] = useState([]); // tables/sheets from selected datasource
  const [loadingTables, setLoadingTables] = useState(false);
  const [newDim, setNewDim] = useState({ id: '', name: '', col: '', type: 'string' });
  const [newMet, setNewMet] = useState({ id: '', name: '', col: '' });

  // ── Tab 3: Dimension Mappings ──
  const [mappings, setMappings] = useState([]);
  const [selectedRtForMap, setSelectedRtForMap] = useState(null);
  const [editingMap, setEditingMap] = useState(null);
  const [mapForm, setMapForm] = useState({ dim_id: '', source_col: '', dict_source: 'distinct_query', lookup_table: '', lookup_key_col: '', lookup_label_col: '' });
  const [dictEntries, setDictEntries] = useState([]);

  // Derived data for dropdowns in Tab 3
  const [rtDimensions, setRtDimensions] = useState([]);     // dims from the selected report type
  const [rtTableName, setRtTableName] = useState('');       // the report type's main table
  const [mapSourceColumns, setMapSourceColumns] = useState([]); // columns of the source table
  const [lookupTableColumns, setLookupTableColumns] = useState([]); // columns of the selected lookup table
  const [lookupTables, setLookupTables] = useState([]); // available tables from the datasource for lookup
  const [fetchingMapCols, setFetchingMapCols] = useState(false);

  // ── Loaders ──

  const loadDatasources = useCallback(async () => {
    try { setDatasources(await api.listDatasources()); } catch (e) { setError(e.message); }
  }, []);

  const loadReportTypes = useCallback(async (dsId) => {
    try { setReportTypes(await api.listReportTypes(dsId)); } catch (e) { setError(e.message); }
  }, []);

  const loadMappings = useCallback(async (rtId) => {
    try { setMappings(await api.listMappings(rtId)); } catch (e) { setError(e.message); }
  }, []);

  // Load active datasource & report type IDs from config
  const loadActiveConfig = useCallback(async () => {
    try {
      const config = await api.getConfig();
      const dsEntry = (config.configs || []).find(c => c.key === 'active_datasource_id');
      setActiveDsId(dsEntry?.value ? parseInt(dsEntry.value) : null);
      const rtEntry = (config.configs || []).find(c => c.key === 'active_report_type_id');
      setActiveRtId(rtEntry?.value ? parseInt(rtEntry.value) : null);
    } catch { /* config may not be available yet */ }
  }, []);

  useEffect(() => {
    if (visible) { loadDatasources(); loadReportTypes(); loadMappings(); loadActiveConfig(); }
  }, [visible, loadDatasources, loadReportTypes, loadMappings, loadActiveConfig]);

  // Set a datasource as active (or toggle off)
  const setActiveDatasource = async (dsId) => {
    const newId = dsId === activeDsId ? null : dsId;
    setActiveDsId(newId);
    try {
      await api.updateConfig({
        active_datasource_id: newId != null ? String(newId) : '',
        // Auto-set data_source_mode to live when activating a datasource
        data_source_mode: newId != null ? 'live' : 'mock',
      });
    } catch (e) { /* silently fail — config persists locally */ }
    // Refresh in case backend changed state
    if (newId != null) loadActiveConfig();
  };

  // Set a report type as active
  const setActiveReportType = async (rtId) => {
    const newId = rtId === activeRtId ? null : rtId;
    setActiveRtId(newId);
    try {
      await api.updateConfig({ active_report_type_id: newId != null ? String(newId) : '' });
    } catch { setError('保存配置失败，请确认后端已启动'); }
    if (newId != null) loadActiveConfig();
  };

  // Auto-fetch available tables/sheets when datasource changes
  useEffect(() => {
    if (!selectedDsForRt) { setAvailableTables([]); return; }
    const ds = datasources.find(d => d.id === selectedDsForRt);
    if (!ds) return;
    setLoadingTables(true);
    const fetchTables = async () => {
      try {
        const r = await api.testConnection(selectedDsForRt);
        if (r.ok) {
          if (ds.type === 'excel') {
            setAvailableTables((r.sheets || []).map(s => ({ name: s, label: s })));
          } else {
            setAvailableTables((r.tables || []).map(t => ({ name: t, label: t })));
          }
        }
      } catch {}
      finally { setLoadingTables(false); }
    };
    fetchTables();
  }, [selectedDsForRt, datasources]);

  const openNewDs = (type) => {
    setEditingDs('new');
    setDsForm({ name: '', type, host: '', port: type === 'pg' ? 5432 : 0, db: '', user: '', password: '', file_path: '', sheet_name: '' });
    setTestResult(null);
    setAvailableSheets([]);
  };

  const openEditDs = (ds) => {
    setEditingDs(ds.id);
    setDsForm({
      name: ds.name, type: ds.type, host: ds.host || '', port: ds.port || 5432,
      db: ds.db || '', user: ds.user || '', password: '', file_path: ds.file_path || '', sheet_name: ds.sheet_name || '',
    });
    setTestResult(null);
    setAvailableSheets([]);
  };

  const saveDs = async () => {
    setLoading(true); setError('');
    try {
      if (editingDs === 'new') {
        await api.createDatasource(dsForm);
      } else {
        await api.updateDatasource(editingDs, dsForm);
      }
      setEditingDs(null);
      await loadDatasources();
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  };

  const deleteDs = async (id) => {
    if (!confirm('确定要删除此数据源吗？关联的报表类型和维度映射也将被删除。')) return;
    try { await api.deleteDatasource(id); await loadDatasources(); } catch (e) { setError(e.message); }
  };

  const testDs = async (id) => {
    setLoading(true); setTestResult(null);
    try {
      const r = await api.testConnection(id);
      setTestResult(r);
      if (r.ok && r.columns) setSourceColumns(r.columns);
    } catch (e) { setTestResult({ ok: false, error: e.message }); }
    finally { setLoading(false); }
  };

  // ── Tab 2 handlers ──

  const fetchColumns = async (dsId, table) => {
    if (!dsId || !table) { setSourceColumns([]); return; }
    setLoading(true);
    try {
      const r = await api.getTableColumns(dsId, table);
      if (r.ok && r.columns) setSourceColumns(r.columns);
      else setSourceColumns([]);
    } catch (e) { setSourceColumns([]); }
    finally { setLoading(false); }
  };

  // Fetch lookup table columns from dimension mappings for this report type
  const fetchLookupColumns = async (rtId, dsId) => {
    if (!rtId || !dsId) { setLookupColumnGroups([]); return; }
    try {
      const mappings = await api.listMappings(rtId);
      const groups = [];
      for (const m of (mappings || [])) {
        if (!m.lookup_table) continue;
        const r = await api.getTableColumns(dsId, m.lookup_table);
        if (r.ok && r.columns) {
          // Exclude the key column itself (it's already the base dim)
          const cols = r.columns.filter(c => c.name !== (m.lookup_key_col || m.source_col));
          if (cols.length > 0) {
            groups.push({
              table: m.lookup_table,
              label: `${m.lookup_table} (维度 ${m.dim_id})`,
              dimId: m.dim_id,
              keyCol: m.lookup_key_col || m.source_col,
              factKeyCol: m.source_col,
              columns: cols,
            });
          }
        }
      }
      // Load existing excluded columns from mappings
      const excludedMap = {};
      for (const m of (mappings || [])) {
        const excluded = m.sub_dims?.filter(s => s.id === '_excluded').flatMap(s => s.cols || []) || [];
        if (excluded.length > 0) {
          excludedMap[m.dim_id] = new Set(excluded);
        }
      }
      setRemovedLookupCols(excludedMap);
      setLookupColumnGroups(groups);
    } catch { setLookupColumnGroups([]); }
  };

  const openNewRt = () => {
    setEditingRt('new');
    setRtForm({ name: '', description: '', datasource_id: selectedDsForRt || '', table_name: '', date_col: '', dim_cols: [], met_cols: [] });
    setSourceColumns([]);
    setLookupColumnGroups([]);
    setRemovedLookupCols({});
  };

  const openEditRt = (rt) => {
    setEditingRt(rt.id);
    setRtForm({
      name: rt.name, description: rt.description, datasource_id: rt.datasource_id,
      table_name: rt.table_name, date_col: rt.date_col || '',
      dim_cols: rt.dim_cols || [], met_cols: rt.met_cols || [],
    });
    setSourceColumns([]);
    setLookupColumnGroups([]);
    setRemovedLookupCols({});
    // Fetch columns for the existing table + lookup tables from mappings
    if (rt.datasource_id && rt.table_name) {
      fetchColumns(rt.datasource_id, rt.table_name);
      fetchLookupColumns(rt.id, rt.datasource_id);
    }
  };

  const saveRt = async () => {
    setLoading(true); setError('');
    try {
      if (editingRt === 'new') {
        await api.createReportType(rtForm);
      } else {
        await api.updateReportType(editingRt, rtForm);
      }
      // Persist excluded lookup columns to their dimension mappings
      const allMappings = await api.listMappings(editingRt === 'new' ? selectedDsForRt : editingRt);
      // Always update every mapping that has a lookup_table — clear old excluded if all restored
      for (const group of lookupColumnGroups) {
        const mapping = (allMappings || []).find(m => m.dim_id === group.dimId);
        if (!mapping) continue;
        const hiddenSet = removedLookupCols[group.dimId] || new Set();
        const excludedList = Array.from(hiddenSet);
        const existingSubs = (mapping.sub_dims || []).filter(s => s.id !== '_excluded');
        const newSubs = excludedList.length > 0
          ? [...existingSubs, { id: '_excluded', cols: excludedList }]
          : existingSubs;  // clear _excluded when nothing is hidden
        await api.updateMapping(mapping.id, {
          ...mapping,
          sub_dims: newSubs,
        });
      }
      setEditingRt(null);
      await loadReportTypes(selectedDsForRt);
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  };

  const addDimCol = () => {
    if (!newDim.id || !newDim.name || !newDim.col) return;
    setRtForm(prev => ({ ...prev, dim_cols: [...prev.dim_cols, { ...newDim }] }));
    setNewDim({ id: '', name: '', col: '', type: 'string' });
  };

  const removeDimCol = (idx) => {
    setRtForm(prev => ({ ...prev, dim_cols: prev.dim_cols.filter((_, i) => i !== idx) }));
  };

  // Quick-add a source column as a dimension
  const quickAddDim = (col, meta = {}) => {
    const nextIdx = rtForm.dim_cols.length + rtForm.met_cols.length + 1;
    const id = meta.baseDimId
      ? `${meta.baseDimId}_${col.name}`  // lookup-table dim: d7_product_type
      : `d${nextIdx}`;
    if (rtForm.dim_cols.some(d => d.id === id || d.col === col.name)) return;
    const entry = {
      id,
      name: col.name,
      col: col.name,
      type: (col.type || '').toLowerCase().includes('date') ? 'date' : 'string',
      ...meta,  // spread lookup metadata: source, lookup_table, lookup_key_col, etc.
    };
    setRtForm(prev => ({ ...prev, dim_cols: [...prev.dim_cols, entry] }));
  };

  // Quick-add a source column as a metric
  const quickAddMet = (col) => {
    const id = `m${rtForm.met_cols.length + 1}`;
    if (rtForm.met_cols.some(m => m.col === col.name)) return;
    setRtForm(prev => ({ ...prev, met_cols: [...prev.met_cols, { id, name: col.name, col: col.name }] }));
  };

  const addMetCol = () => {
    if (!newMet.id || !newMet.name || !newMet.col) return;
    setRtForm(prev => ({ ...prev, met_cols: [...prev.met_cols, { ...newMet }] }));
    setNewMet({ id: '', name: '', col: '' });
  };

  const removeMetCol = (idx) => {
    setRtForm(prev => ({ ...prev, met_cols: prev.met_cols.filter((_, i) => i !== idx) }));
  };

  const deleteRt = async (id) => {
    if (!confirm('确定删除此报表类型？')) return;
    try { await api.deleteReportType(id); await loadReportTypes(selectedDsForRt); } catch (e) { setError(e.message); }
  };

  // ── Tab 3 handlers ──

  const openNewMap = () => {
    setEditingMap('new');
    setMapForm({ dim_id: '', source_col: '', dict_source: 'distinct_query', lookup_table: '', lookup_key_col: '', lookup_label_col: '' });
    setDictEntries([]);
    setLookupTableColumns([]);
  };

  const openEditMap = async (m) => {
    setEditingMap(m.id);
    setMapForm({
      dim_id: m.dim_id, source_col: m.source_col || '', dict_source: m.dict_source || 'distinct_query',
      lookup_table: m.lookup_table || '', lookup_key_col: m.lookup_key_col || '', lookup_label_col: m.lookup_label_col || '',
    });
    setLookupTableColumns([]);
    // Ensure lookupTables is populated
    if (lookupTables.length === 0 && selectedRtForMap) {
      const rt = reportTypes.find(r => r.id === selectedRtForMap);
      if (rt?.datasource_id) {
        try {
          const conn = await api.testConnection(rt.datasource_id);
          if (conn.ok && conn.tables) setLookupTables(conn.tables.map(t => ({ name: t, label: t })));
          if (conn.ok && conn.sheets) setLookupTables(conn.sheets.map(s => ({ name: s, label: s })));
        } catch {}
      }
    }
    // Fetch lookup table columns if the mapping has one
    if (m.lookup_table && selectedRtForMap) {
      const rt = reportTypes.find(r => r.id === selectedRtForMap);
      if (rt?.datasource_id) {
        try {
          const cols = await api.getTableColumns(rt.datasource_id, m.lookup_table);
          if (cols.ok && cols.columns) setLookupTableColumns(cols.columns);
        } catch {}
      }
    }
    // Load dict entries if available
    if (m.dict_id) {
      try {
        const dicts = await api.listDicts(selectedRtForMap);
        const dd = dicts.find(d => d.id === m.dict_id);
        setDictEntries(dd?.entries || []);
      } catch { setDictEntries([]); }
    } else {
      setDictEntries([]);
    }
  };

  const saveMap = async () => {
    setLoading(true); setError('');
    try {
      let mapData = {
        report_type_id: selectedRtForMap,
        ...mapForm,
      };

      if (editingMap === 'new') {
        const result = await api.createMapping(mapData);
        // Save dict if custom_dict mode
        if (mapForm.dict_source === 'custom_dict' && dictEntries.length > 0) {
          await api.saveDict({ report_type_id: selectedRtForMap, dim_id: mapForm.dim_id, entries: dictEntries });
        }
      } else {
        await api.updateMapping(editingMap, mapData);
        if (mapForm.dict_source === 'custom_dict' && dictEntries.length > 0) {
          await api.saveDict({ report_type_id: selectedRtForMap, dim_id: mapForm.dim_id, entries: dictEntries });
        }
      }
      setEditingMap(null);
      await loadMappings(selectedRtForMap);
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  };

  const deleteMap = async (id) => {
    if (!confirm('确定删除此维度映射？')) return;
    try { await api.deleteMapping(id); await loadMappings(selectedRtForMap); } catch (e) { setError(e.message); }
  };

  const addDictEntry = () => {
    setDictEntries(prev => [...prev, { value: '', label: '' }]);
  };

  const updateDictEntry = (idx, field, val) => {
    setDictEntries(prev => prev.map((e, i) => i === idx ? { ...e, [field]: val } : e));
  };

  const removeDictEntry = (idx) => {
    setDictEntries(prev => prev.filter((_, i) => i !== idx));
  };

  // Mass paste: comma/newline separated values
  const handleDictPaste = (text) => {
    const vals = text.split(/[,，\n]+/).map(s => s.trim()).filter(Boolean);
    setDictEntries(vals.map(v => ({ value: v, label: v })));
  };

  // Get dims from the selected report type for mapping form
  const rtDims = reportTypes.find(r => r.id === selectedRtForMap)?.dim_cols || [];

  // Column chip renderer for Tab 2
  const renderColumnChip = (c, meta = {}) => {
    const isDim = rtForm.dim_cols.some(d => d.col === c.name && (d.source || '') === (meta.source || ''));
    const isMet = rtForm.met_cols.some(m => m.col === c.name);
    const isLookup = !!meta.source;
    // Lookup columns are auto-available — "pre-added" by default
    const baseId = meta.baseDimId || '';
    const hiddenSet = removedLookupCols[baseId] || new Set();
    const isLookupRemoved = isLookup && hiddenSet.has(c.name);
    const isLookupActive = isLookup && !isLookupRemoved;
    const isActive = isDim || isMet || isLookupActive;
    return (
      <div key={c.name + (meta.baseDimId || '')} className={`flex items-center rounded-lg border text-xs overflow-hidden ${
        isActive ? (isLookupActive ? 'border-amber-300 bg-amber-50' : isDim ? 'border-indigo-300 bg-indigo-50' : 'border-emerald-300 bg-emerald-50') : 'border-slate-200 bg-white'
      }`}>
        <span className={`px-2 py-1.5 font-mono ${isLookup ? 'text-amber-700' : 'text-slate-600'}`}>{c.name}</span>
        <span className="text-[10px] text-slate-400 px-1 border-l border-slate-200">{c.type}</span>
        {/* Lookup columns: auto-available, show × to hide */}
        {isLookup && (
          <button
            onClick={() => {
              setRemovedLookupCols(prev => {
                const cur = new Set(prev[baseId] || []);
                if (cur.has(c.name)) cur.delete(c.name); else cur.add(c.name);
                return { ...prev, [baseId]: cur };
              });
            }}
            className={`px-1.5 py-1.5 font-medium transition-colors border-l ${
              isLookupRemoved
                ? 'bg-slate-100 text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 border-slate-200'
                : 'text-amber-600 hover:text-red-500 hover:bg-red-50 border-amber-200'
            }`}
            title={isLookupRemoved ? '恢复显示' : '隐藏此维度'}
          >{isLookupRemoved ? <Plus size={12} /> : <X size={12} />}</button>
        )}
        {/* Non-lookup: existing add/remove logic */}
        {!isLookup && !isDim && (
          <button
            onClick={() => quickAddDim(c, meta)}
            className="px-2 py-1.5 bg-indigo-100 text-indigo-700 hover:bg-indigo-200 font-medium transition-colors border-l border-indigo-200"
            title="添加为维度"
          >+维度</button>
        )}
        {!isLookup && !isMet && (
          <button
            onClick={() => quickAddMet(c)}
            className="px-2 py-1.5 bg-emerald-100 text-emerald-700 hover:bg-emerald-200 font-medium transition-colors border-l border-emerald-200"
            title="添加为指标"
          >+指标</button>
        )}
        {!isLookup && (isDim || isMet) && (
          <button
            onClick={() => {
              if (isDim) removeDimCol(rtForm.dim_cols.findIndex(d => d.col === c.name && (d.source || '') === (meta.source || '')));
              if (isMet) removeMetCol(rtForm.met_cols.findIndex(m => m.col === c.name));
            }}
            className="px-1.5 py-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors border-l border-slate-200"
            title="移除"
          ><X size={12} /></button>
        )}
      </div>
    );
  };

  if (!visible) return null;

  // ── Render ──

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-[900px] max-w-[95vw] h-[700px] max-h-[90vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <Settings2 size={22} className="text-indigo-600" />
            <h2 className="text-lg font-bold text-slate-800">数据源设置</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
            <X size={20} />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-200 px-6">
          {TABS.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
                activeTab === tab.id
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              <tab.icon size={16} />
              {tab.label}
            </button>
          ))}
        </div>

        {/* Error banner */}
        {error && (
          <div className="mx-6 mt-3 px-4 py-2 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm flex items-center gap-2">
            <XCircle size={16} />
            {error}
            <button onClick={() => setError('')} className="ml-auto text-red-400 hover:text-red-600"><X size={14} /></button>
          </div>
        )}

        {/* Tab Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {/* ══════ Tab 1: Data Sources ══════ */}
          {activeTab === 'datasources' && (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <button onClick={() => openNewDs('pg')} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700">
                  <Plus size={16} /><Database size={16} />添加 PostgreSQL
                </button>
                <button onClick={() => openNewDs('excel')} className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium hover:bg-emerald-700">
                  <Plus size={16} /><FileSpreadsheet size={16} />添加 Excel
                </button>
              </div>

              {/* Datasource list */}
              {datasources.length === 0 && !editingDs && (
                <div className="text-center py-12 text-slate-400">
                  <Database size={48} className="mx-auto mb-3 opacity-30" />
                  <p className="text-sm">暂无数据源配置</p>
                  <p className="text-xs mt-1">添加 PostgreSQL 或 Excel 数据源开始使用真实数据</p>
                </div>
              )}

              {datasources.map(ds => {
                const isActive = ds.id === activeDsId;
                return (
                <div key={ds.id} className={`border rounded-xl p-4 transition-colors ${
                  isActive
                    ? 'border-indigo-300 bg-indigo-50/50 shadow-sm'
                    : 'border-slate-200 hover:border-slate-300'
                }`}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      {ds.type === 'pg' ? <Database size={20} className={isActive ? 'text-indigo-600' : 'text-indigo-500'} /> : <FileSpreadsheet size={20} className={isActive ? 'text-indigo-600' : 'text-emerald-500'} />}
                      <div>
                        <div className="font-semibold text-slate-800 text-sm flex items-center gap-2">
                          {ds.name}
                          {isActive && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-bold">
                              <Star size={10} /> 当前使用
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">
                          {ds.type === 'pg' ? `${ds.host}:${ds.port}/${ds.db}` : ds.file_path}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setActiveDatasource(ds.id)}
                        className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                          isActive
                            ? 'bg-indigo-100 text-indigo-700 hover:bg-indigo-200'
                            : 'bg-slate-100 text-slate-500 hover:bg-indigo-50 hover:text-indigo-600'
                        }`}
                        title={isActive ? '取消当前数据源' : '设为当前使用'}
                      >
                        <Star size={12} className={isActive ? 'fill-indigo-500 text-indigo-500' : ''} />
                        {isActive ? '当前使用' : '设为当前'}
                      </button>
                      <button onClick={() => testDs(ds.id)} disabled={loading} className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-xs hover:bg-slate-200">
                        <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> 测试连接
                      </button>
                      <button onClick={() => openEditDs(ds)} className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-xs hover:bg-slate-200">编辑</button>
                      <button onClick={() => deleteDs(ds.id)} className="p-1.5 rounded-lg text-red-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={14} /></button>
                    </div>
                  </div>
                  {/* Test result inline */}
                  {testResult && (
                    <div className={`mt-3 p-3 rounded-lg text-xs ${testResult.ok ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
                      <div className="flex items-center gap-2 font-medium mb-1">
                        {testResult.ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                        {testResult.ok ? '连接成功' : '连接失败'}
                      </div>
                      {testResult.error && <div>{testResult.error}</div>}
                      {testResult.ok && testResult.tables && (
                        <div className="mt-1">表列表: {testResult.tables.slice(0, 10).join(', ')}{testResult.tables.length > 10 ? ` ...共${testResult.tables.length}张表` : ''}</div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

              {/* Add/Edit form modal */}
              {editingDs && (
                <div className="border-2 border-indigo-200 rounded-xl p-5 bg-indigo-50/50">
                  <h3 className="font-bold text-slate-800 mb-4">{editingDs === 'new' ? '新建数据源' : '编辑数据源'}</h3>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">名称 *</label>
                      <input value={dsForm.name} onChange={e => setDsForm(p => ({ ...p, name: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="我的数据库" />
                    </div>

                    {dsForm.type === 'pg' ? (
                      <>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">主机</label>
                          <input value={dsForm.host} onChange={e => setDsForm(p => ({ ...p, host: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="localhost" />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">端口</label>
                          <input type="number" value={dsForm.port} onChange={e => setDsForm(p => ({ ...p, port: parseInt(e.target.value) || 5432 }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">数据库</label>
                          <input value={dsForm.db} onChange={e => setDsForm(p => ({ ...p, db: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="mydb" />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">用户名</label>
                          <input value={dsForm.user} onChange={e => setDsForm(p => ({ ...p, user: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="postgres" />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">密码</label>
                          <input type="password" value={dsForm.password} onChange={e => setDsForm(p => ({ ...p, password: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder={editingDs !== 'new' ? '留空不修改' : ''} />
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="col-span-2">
                          <label className="block text-xs font-medium text-slate-600 mb-1">Excel / CSV 文件 *</label>
                          {dsForm.file_path ? (
                            <div className="flex items-center gap-2">
                              <div className="flex-1 px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-700 truncate" title={dsForm.file_path}>
                                <FileSpreadsheet size={14} className="inline mr-1.5" />
                                {dsForm.file_path.replace(/\\/g, '/').split('/').pop()} — <span className="text-xs text-emerald-500">{dsForm.file_path}</span>
                              </div>
                              <button
                                onClick={() => { setDsForm(p => ({ ...p, file_path: '', sheet_name: '' })); setAvailableSheets([]); }}
                                className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                                title="清除文件"
                              >
                                <X size={16} />
                              </button>
                            </div>
                          ) : (
                            <label className={`flex items-center justify-center gap-2 w-full px-4 py-8 border-2 border-dashed rounded-xl cursor-pointer transition-colors ${
                              uploading
                                ? 'border-indigo-300 bg-indigo-50 text-indigo-500'
                                : 'border-slate-300 bg-slate-50 text-slate-500 hover:border-indigo-400 hover:bg-indigo-50/50 hover:text-indigo-600'
                            }`}>
                              {uploading ? (
                                <>
                                  <RefreshCw size={18} className="animate-spin" />
                                  <span className="text-sm">正在上传...</span>
                                </>
                              ) : (
                                <>
                                  <Upload size={18} />
                                  <span className="text-sm">点击选择 Excel 或 CSV 文件</span>
                                </>
                              )}
                              <input
                                type="file"
                                accept=".xlsx,.xls,.xlsm,.csv"
                                className="hidden"
                                disabled={uploading}
                                onChange={async (e) => {
                                  const file = e.target.files?.[0];
                                  if (!file) return;
                                  setUploading(true);
                                  setError('');
                                  try {
                                    const result = await api.uploadFile(file);
                                    if (result.ok) {
                                      setDsForm(p => ({
                                        ...p,
                                        file_path: result.file_path,
                                        sheet_name: result.sheets?.includes(p.sheet_name) ? p.sheet_name : (result.sheets?.[0] || ''),
                                      }));
                                      setAvailableSheets(result.sheets || []);
                                    } else {
                                      setError(result.error || '上传失败');
                                    }
                                  } catch (err) {
                                    setError(`上传失败: ${err.message}`);
                                  } finally {
                                    setUploading(false);
                                    // Reset file input so the same file can be re-selected
                                    e.target.value = '';
                                  }
                                }}
                              />
                            </label>
                          )}
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">工作表名称</label>
                          {availableSheets.length > 0 ? (
                            <select value={dsForm.sheet_name} onChange={e => setDsForm(p => ({ ...p, sheet_name: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
                              {availableSheets.map(s => <option key={s} value={s}>{s}</option>)}
                            </select>
                          ) : (
                            <input value={dsForm.sheet_name} onChange={e => setDsForm(p => ({ ...p, sheet_name: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="Sheet1（留空使用第一个）" />
                          )}
                        </div>
                      </>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-4">
                    <button onClick={saveDs} disabled={loading || !dsForm.name} className="flex items-center gap-1 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50">
                      <Save size={14} /> 保存
                    </button>
                    <button onClick={() => setEditingDs(null)} className="px-4 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-600 hover:bg-slate-50">取消</button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ══════ Tab 2: Report Types ══════ */}
          {activeTab === 'reporttypes' && (
            <div className="space-y-4">
              {/* Datasource selector */}
              <div className="flex items-center gap-3">
                <label className="text-sm font-medium text-slate-600">数据源：</label>
                <select value={selectedDsForRt || ''} onChange={e => { setSelectedDsForRt(e.target.value ? parseInt(e.target.value) : null); if (e.target.value) loadReportTypes(parseInt(e.target.value)); }} className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
                  <option value="">-- 选择数据源 --</option>
                  {datasources.map(ds => <option key={ds.id} value={ds.id}>{ds.name}</option>)}
                </select>
                {selectedDsForRt && (
                  <button onClick={openNewRt} className="flex items-center gap-1 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium">
                    <Plus size={14} /> 新建报表类型
                  </button>
                )}
              </div>

              {/* Report type list */}
              {reportTypes.length === 0 && !editingRt && (
                <div className="text-center py-12 text-slate-400">
                  <Table2 size={48} className="mx-auto mb-3 opacity-30" />
                  <p className="text-sm">{selectedDsForRt ? '暂无报表类型' : '请先选择一个数据源'}</p>
                </div>
              )}

              {reportTypes.map(rt => {
                const isRtActive = rt.id === activeRtId;
                return (
                <div key={rt.id} className={`border rounded-xl p-4 ${
                  isRtActive ? 'border-indigo-300 bg-indigo-50/50 shadow-sm' : 'border-slate-200'
                }`}>
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-slate-800 text-sm flex items-center gap-2">
                        {rt.name}
                        {isRtActive && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-bold">
                            <Star size={10} /> 当前使用
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">{rt.description || rt.table_name}</div>
                      <div className="flex gap-4 mt-1 text-xs text-slate-400">
                        <span>维度: {(rt.dim_cols || []).length} 列</span>
                        <span>指标: {(rt.met_cols || []).length} 列</span>
                        {rt.date_col && <span>日期列: {rt.date_col}</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setActiveReportType(rt.id)}
                        className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                          isRtActive
                            ? 'bg-indigo-100 text-indigo-700 hover:bg-indigo-200'
                            : 'bg-slate-100 text-slate-500 hover:bg-indigo-50 hover:text-indigo-600'
                        }`}
                      >
                        <Star size={12} className={isRtActive ? 'fill-indigo-500 text-indigo-500' : ''} />
                        {isRtActive ? '当前使用' : '设为当前'}
                      </button>
                      <button onClick={() => openEditRt(rt)} className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-xs hover:bg-slate-200">编辑</button>
                      <button onClick={() => deleteRt(rt.id)} className="p-1.5 rounded-lg text-red-400 hover:bg-red-50"><Trash2 size={14} /></button>
                    </div>
                  </div>
                </div>
              )})}

              {/* Edit Report Type form */}
              {editingRt && (
                <div className="border-2 border-indigo-200 rounded-xl p-5 bg-indigo-50/50 space-y-4">
                  <h3 className="font-bold text-slate-800">{editingRt === 'new' ? '新建报表类型' : '编辑报表类型'}</h3>

                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">名称 *</label>
                      <input value={rtForm.name} onChange={e => setRtForm(p => ({ ...p, name: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">表 / 工作表名 *</label>
                      {availableTables.length > 0 ? (
                        <select
                          value={rtForm.table_name}
                          onChange={e => {
                            const table = e.target.value;
                            setRtForm(p => ({ ...p, table_name: table }));
                            if (table && selectedDsForRt) fetchColumns(selectedDsForRt, table);
                          }}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                        >
                          <option value="">-- 选择表 --</option>
                          {availableTables.map(t => <option key={t.name} value={t.name}>{t.label}</option>)}
                        </select>
                      ) : (
                        <div className="flex items-center gap-2">
                          <input value={rtForm.table_name} onChange={e => setRtForm(p => ({ ...p, table_name: e.target.value }))} className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="fact_sales（手动输入）" />
                          {selectedDsForRt && (
                            <span className="text-xs text-slate-400">
                              {loadingTables ? <RefreshCw size={12} className="animate-spin inline" /> : '正在加载表列表...'}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">日期列</label>
                      {sourceColumns.length > 0 ? (
                        <select value={rtForm.date_col} onChange={e => setRtForm(p => ({ ...p, date_col: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
                          <option value="">-- 无 --</option>
                          {sourceColumns.map(c => <option key={c.name} value={c.name}>{c.name} ({c.type})</option>)}
                        </select>
                      ) : (
                        <input value={rtForm.date_col} onChange={e => setRtForm(p => ({ ...p, date_col: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="order_date" />
                      )}
                    </div>
                    <div className="col-span-3">
                      <label className="block text-xs font-medium text-slate-600 mb-1">描述</label>
                      <input value={rtForm.description} onChange={e => setRtForm(p => ({ ...p, description: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                    </div>
                  </div>

                  {/* Source column browser — clickable chips grouped by source table */}
                  {(sourceColumns.length > 0 || lookupColumnGroups.length > 0) && (
                    <div className="space-y-3">
                      {/* Fact table columns */}
                      {sourceColumns.length > 0 && (
                        <div className="bg-white rounded-xl p-4 border border-slate-200 space-y-2">
                          <h4 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                            <Database size={14} className="text-indigo-500" />
                            事实表 ({sourceColumns.length} 列)
                            <span className="text-xs font-normal text-slate-400 ml-1">点击添加为维度或指标</span>
                          </h4>
                          <div className="flex flex-wrap gap-1.5">
                            {sourceColumns.map(c => renderColumnChip(c, {}))}
                          </div>
                        </div>
                      )}

                      {/* Lookup table columns (grouped by table) */}
                      {lookupColumnGroups.map(group => (
                        <div key={group.table} className="bg-amber-50/50 rounded-xl p-4 border border-amber-200 space-y-2">
                          {(() => {
                            const hiddenSet = removedLookupCols[group.dimId] || new Set();
                            const hidden = group.columns.filter(c => hiddenSet.has(c.name)).length;
                            const visible = group.columns.length - hidden;
                            return (
                              <h4 className="text-sm font-semibold text-amber-800 flex items-center gap-2">
                                <ListTree size={14} />
                                {group.label} ({visible} 列可见)
                                <span className="text-xs font-normal text-amber-600 ml-1">自动可用 — 点击 × 隐藏</span>
                                {hidden > 0 && (
                                  <span className="text-xs text-slate-400 ml-auto">已隐藏 {hidden} 列（点击 ⊕ 恢复）</span>
                                )}
                              </h4>
                            );
                          })()}
                          <div className="flex flex-wrap gap-1.5">
                            {group.columns.map(c => renderColumnChip(c, {
                              source: 'lookup',
                              lookup_table: group.table,
                              lookup_key_col: group.keyCol,
                              fact_key_col: group.factKeyCol,
                              baseDimId: group.dimId,
                            }))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Refresh columns button (if table entered manually, no cols loaded) */}
                  {selectedDsForRt && rtForm.table_name && sourceColumns.length === 0 && lookupColumnGroups.length === 0 && !loading && (
                    <button onClick={() => { fetchColumns(selectedDsForRt, rtForm.table_name); fetchLookupColumns(editingRt, selectedDsForRt); }}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-xs hover:bg-slate-200">
                      <RefreshCw size={12} /> 获取列信息
                    </button>
                  )}

                  {/* Refresh columns button (if table entered manually) */}
                  {selectedDsForRt && rtForm.table_name && sourceColumns.length === 0 && !loading && (
                    <button onClick={() => fetchColumns(selectedDsForRt, rtForm.table_name)}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-xs hover:bg-slate-200">
                      <RefreshCw size={12} /> 获取列信息
                    </button>
                  )}

                  {loading && (
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <RefreshCw size={12} className="animate-spin" /> 加载中...
                    </div>
                  )}

                  {/* Dimension columns */}
                  <div>
                    <h4 className="text-sm font-semibold text-slate-700 mb-2 flex items-center gap-2"><Columns3 size={14} /> 维度列 ({rtForm.dim_cols.length})</h4>
                    <div className="space-y-1 mb-2">
                      {rtForm.dim_cols.map((d, i) => (
                        <div key={i} className="flex items-center gap-2 bg-white rounded-lg px-3 py-1.5 border border-slate-200 text-sm">
                          <GripVertical size={12} className="text-slate-300" />
                          <span className="font-mono text-xs text-indigo-600">{d.id}</span>
                          <span>{d.name}</span>
                          <ArrowRight size={12} className="text-slate-300" />
                          <span className="text-slate-500">{d.col}</span>
                          <span className="text-xs text-slate-400">({d.type || 'string'})</span>
                          <button onClick={() => removeDimCol(i)} className="ml-auto text-red-400 hover:text-red-600"><X size={14} /></button>
                        </div>
                      ))}
                    </div>
                    <div className="flex gap-2 flex-wrap items-end">
                      <input value={newDim.id} onChange={e => setNewDim(p => ({ ...p, id: e.target.value }))} className="w-20 px-2 py-1.5 border border-slate-300 rounded text-xs" placeholder="d1" />
                      <input value={newDim.name} onChange={e => setNewDim(p => ({ ...p, name: e.target.value }))} className="w-24 px-2 py-1.5 border border-slate-300 rounded text-xs" placeholder="按日" />
                      <input value={newDim.col} onChange={e => setNewDim(p => ({ ...p, col: e.target.value }))} className="w-28 px-2 py-1.5 border border-slate-300 rounded text-xs" placeholder="order_date" />
                      <select value={newDim.type} onChange={e => setNewDim(p => ({ ...p, type: e.target.value }))} className="px-2 py-1.5 border border-slate-300 rounded text-xs">
                        <option value="string">string</option>
                        <option value="date">date</option>
                        <option value="number">number</option>
                      </select>
                      <button onClick={addDimCol} className="px-3 py-1.5 bg-indigo-100 text-indigo-700 rounded text-xs font-medium hover:bg-indigo-200">+ 添加</button>
                    </div>
                  </div>

                  {/* Metric columns */}
                  <div>
                    <h4 className="text-sm font-semibold text-slate-700 mb-2 flex items-center gap-2"><Columns3 size={14} /> 指标列 ({rtForm.met_cols.length})</h4>
                    <div className="space-y-1 mb-2">
                      {rtForm.met_cols.map((m, i) => (
                        <div key={i} className="flex items-center gap-2 bg-white rounded-lg px-3 py-1.5 border border-slate-200 text-sm">
                          <GripVertical size={12} className="text-slate-300" />
                          <span className="font-mono text-xs text-emerald-600">{m.id}</span>
                          <span>{m.name}</span>
                          <ArrowRight size={12} className="text-slate-300" />
                          <span className="text-slate-500">{m.col}</span>
                          <button onClick={() => removeMetCol(i)} className="ml-auto text-red-400 hover:text-red-600"><X size={14} /></button>
                        </div>
                      ))}
                    </div>
                    <div className="flex gap-2 flex-wrap items-end">
                      <input value={newMet.id} onChange={e => setNewMet(p => ({ ...p, id: e.target.value }))} className="w-20 px-2 py-1.5 border border-slate-300 rounded text-xs" placeholder="m1" />
                      <input value={newMet.name} onChange={e => setNewMet(p => ({ ...p, name: e.target.value }))} className="w-24 px-2 py-1.5 border border-slate-300 rounded text-xs" placeholder="销售额" />
                      <input value={newMet.col} onChange={e => setNewMet(p => ({ ...p, col: e.target.value }))} className="w-28 px-2 py-1.5 border border-slate-300 rounded text-xs" placeholder="sales_amount" />
                      <button onClick={addMetCol} className="px-3 py-1.5 bg-emerald-100 text-emerald-700 rounded text-xs font-medium hover:bg-emerald-200">+ 添加</button>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button onClick={saveRt} disabled={loading || !rtForm.name} className="flex items-center gap-1 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50">
                      <Save size={14} /> 保存
                    </button>
                    <button onClick={() => setEditingRt(null)} className="px-4 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-600 hover:bg-slate-50">取消</button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ══════ Tab 3: Dimension Mappings ══════ */}
          {activeTab === 'mappings' && (
            <div className="space-y-4">
              {/* Report type selector */}
              <div className="flex items-center gap-3">
                <label className="text-sm font-medium text-slate-600">报表类型：</label>
                <select value={selectedRtForMap || ''} onChange={async e => {
                  const rtId = e.target.value ? parseInt(e.target.value) : null;
                  setSelectedRtForMap(rtId);
                  setRtDimensions([]);
                  setRtTableName('');
                  setMapSourceColumns([]);
                  if (rtId) {
                    loadMappings(rtId);
                    // Fetch report type details: dimensions + table name + columns
                    try {
                      const [dims, rt] = await Promise.all([
                        api.getDimensions(rtId),
                        api.listReportTypes().then(list => list.find(r => r.id === rtId)),
                      ]);
                      setRtDimensions(dims || []);
                      const table = rt?.table_name || '';
                      setRtTableName(table);
                      if (table && rt?.datasource_id) {
                        const [cols, conn] = await Promise.all([
                          api.getTableColumns(rt.datasource_id, table),
                          api.testConnection(rt.datasource_id),
                        ]);
                        if (cols.ok && cols.columns) setMapSourceColumns(cols.columns);
                        if (conn.ok && conn.tables) setLookupTables(conn.tables.map(t => ({ name: t, label: t })));
                        if (conn.ok && conn.sheets) setLookupTables(conn.sheets.map(s => ({ name: s, label: s })));
                      }
                    } catch {}
                  }
                }} className="px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
                  <option value="">-- 选择报表类型 --</option>
                  {reportTypes.map(rt => <option key={rt.id} value={rt.id}>{rt.name}</option>)}
                </select>
                {selectedRtForMap && (
                  <button onClick={openNewMap} className="flex items-center gap-1 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium">
                    <Plus size={14} /> 新建维度映射
                  </button>
                )}
              </div>

              {mappings.length === 0 && !editingMap && (
                <div className="text-center py-12 text-slate-400">
                  <ListTree size={48} className="mx-auto mb-3 opacity-30" />
                  <p className="text-sm">{selectedRtForMap ? '暂无维度映射' : '请先选择一个报表类型'}</p>
                </div>
              )}

              {mappings.map(m => (
                <div key={m.id} className="border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-slate-800 text-sm">维度: {m.dim_id}</div>
                      <div className="text-xs text-slate-500">
                        来源列: {m.source_col || '—'} | 值来源: {m.dict_source === 'lookup_table' ? '维度表' : m.dict_source === 'custom_dict' ? '自定义字典' : '数据库查询'}
                      </div>
                      {m.lookup_table && <div className="text-xs text-slate-400 mt-0.5">维度表: {m.lookup_table} ({m.lookup_key_col} → {m.lookup_label_col})</div>}
                    </div>
                    <div className="flex items-center gap-2">
                      <button onClick={() => openEditMap(m)} className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-xs hover:bg-slate-200">编辑</button>
                      <button onClick={() => deleteMap(m.id)} className="p-1.5 rounded-lg text-red-400 hover:bg-red-50"><Trash2 size={14} /></button>
                    </div>
                  </div>
                </div>
              ))}

              {/* Edit Mapping form */}
              {editingMap && (
                <div className="border-2 border-indigo-200 rounded-xl p-5 bg-indigo-50/50 space-y-4">
                  <h3 className="font-bold text-slate-800">{editingMap === 'new' ? '新建维度映射' : '编辑维度映射'}</h3>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">维度 *</label>
                      {rtDimensions.length > 0 ? (
                        <select value={mapForm.dim_id} onChange={e => {
                          const dim = rtDimensions.find(d => d.id === e.target.value);
                          setMapForm(p => ({ ...p, dim_id: e.target.value, source_col: dim?.col || p.source_col }));
                        }} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
                          <option value="">-- 选择维度 --</option>
                          {rtDimensions.filter(d => d.source !== 'lookup').map(d => <option key={d.id} value={d.id}>{d.id} — {d.name} ({d.col})</option>)}
                        </select>
                      ) : (
                        <input value={mapForm.dim_id} onChange={e => setMapForm(p => ({ ...p, dim_id: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="d6" />
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">事实表源列</label>
                      {mapSourceColumns.length > 0 ? (
                        <select value={mapForm.source_col} onChange={e => setMapForm(p => ({ ...p, source_col: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
                          <option value="">-- 自动（与维度列相同）--</option>
                          {mapSourceColumns.map(c => <option key={c.name} value={c.name}>{c.name} ({c.type})</option>)}
                        </select>
                      ) : (
                        <input value={mapForm.source_col} onChange={e => setMapForm(p => ({ ...p, source_col: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="region_code" />
                      )}
                    </div>
                    <div className="col-span-2">
                      <label className="block text-xs font-medium text-slate-600 mb-1">值来源方式</label>
                      <select value={mapForm.dict_source} onChange={e => setMapForm(p => ({ ...p, dict_source: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
                        <option value="distinct_query">数据库 DISTINCT 查询</option>
                        <option value="lookup_table">关联维度表</option>
                        <option value="custom_dict">自定义数据字典</option>
                      </select>
                    </div>
                  </div>

                  {/* Lookup table fields (if dict_source = lookup_table) */}
                  {mapForm.dict_source === 'lookup_table' && (
                    <div className="grid grid-cols-3 gap-3 bg-white rounded-lg p-3 border border-slate-200">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">维度表名</label>
                        {lookupTables.length > 0 ? (
                          <select
                            value={mapForm.lookup_table}
                            onChange={async e => {
                              const table = e.target.value;
                              setMapForm(p => ({ ...p, lookup_table: table, lookup_key_col: '', lookup_label_col: '' }));
                              setLookupTableColumns([]);
                              if (table && selectedRtForMap) {
                                // Find datasource_id from selected report type
                                const rt = reportTypes.find(r => r.id === selectedRtForMap);
                                if (rt?.datasource_id) {
                                  setFetchingMapCols(true);
                                  try {
                                    const cols = await api.getTableColumns(rt.datasource_id, table);
                                    if (cols.ok && cols.columns) setLookupTableColumns(cols.columns);
                                  } catch {}
                                  finally { setFetchingMapCols(false); }
                                }
                              }
                            }}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                          >
                            <option value="">-- 选择维度表 --</option>
                            {lookupTables.map(t => <option key={t.name} value={t.name}>{t.label}</option>)}
                          </select>
                        ) : (
                          <input value={mapForm.lookup_table} onChange={e => setMapForm(p => ({ ...p, lookup_table: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="dim_regions（手动输入）" />
                        )}
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">键列（FK列）</label>
                        {fetchingMapCols ? (
                          <div className="flex items-center gap-1 px-3 py-2 text-xs text-slate-400"><RefreshCw size={12} className="animate-spin" /> 加载列...</div>
                        ) : lookupTableColumns.length > 0 ? (
                          <select value={mapForm.lookup_key_col} onChange={e => setMapForm(p => ({ ...p, lookup_key_col: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
                            <option value="">-- 选择键列 --</option>
                            {lookupTableColumns.map(c => <option key={c.name} value={c.name}>{c.name} ({c.type})</option>)}
                          </select>
                        ) : (
                          <input value={mapForm.lookup_key_col} onChange={e => setMapForm(p => ({ ...p, lookup_key_col: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="region_code（手动输入）" />
                        )}
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">标签列（显示名称）</label>
                        {lookupTableColumns.length > 0 ? (
                          <select value={mapForm.lookup_label_col} onChange={e => setMapForm(p => ({ ...p, lookup_label_col: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white">
                            <option value="">-- 选择标签列 --</option>
                            {lookupTableColumns.map(c => <option key={c.name} value={c.name}>{c.name} ({c.type})</option>)}
                          </select>
                        ) : (
                          <input value={mapForm.lookup_label_col} onChange={e => setMapForm(p => ({ ...p, lookup_label_col: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="region_name（手动输入）" />
                        )}
                      </div>
                    </div>
                  )}

                  {/* Auto-available columns preview (when lookup_table selected) */}
                  {mapForm.dict_source === 'lookup_table' && lookupTableColumns.length > 0 && (
                    <div className="bg-amber-50 rounded-lg p-3 border border-amber-200 space-y-2">
                      <div className="flex items-center gap-2 text-xs">
                        <ListTree size={14} className="text-amber-600" />
                        <span className="font-medium text-amber-800">该维度表的以下列将自动成为可选维度</span>
                        <span className="text-amber-600 ml-auto">（排除键列后共 {lookupTableColumns.filter(c => c.name !== mapForm.lookup_key_col && c.name !== mapForm.lookup_label_col).length} 列）</span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {lookupTableColumns
                          .filter(c => c.name !== mapForm.lookup_key_col)
                          .map(c => (
                            <span key={c.name} className={`px-2 py-0.5 rounded text-xs font-mono border ${
                              c.name === mapForm.lookup_label_col
                                ? 'bg-emerald-100 text-emerald-700 border-emerald-300'
                                : 'bg-white text-slate-600 border-slate-200'
                            }`}>
                              {c.name}
                              {c.name === mapForm.lookup_label_col ? ' (标签)' : ''}
                            </span>
                          ))}
                      </div>
                    </div>
                  )}

                  {/* Custom data dict editor */}
                  {mapForm.dict_source === 'custom_dict' && (
                    <div className="bg-white rounded-lg p-3 border border-slate-200 space-y-2">
                      <h4 className="text-sm font-semibold text-slate-700 flex items-center gap-2"><BookOpen size={14} /> 自定义数据字典</h4>
                      <div className="flex gap-2">
                        <button onClick={addDictEntry} className="px-3 py-1.5 bg-slate-100 text-slate-600 rounded text-xs hover:bg-slate-200">+ 添加条目</button>
                        <button onClick={() => {
                          const text = prompt('粘贴值（逗号或换行分隔）：');
                          if (text) handleDictPaste(text);
                        }} className="px-3 py-1.5 bg-slate-100 text-slate-600 rounded text-xs hover:bg-slate-200">批量粘贴</button>
                      </div>
                      {dictEntries.map((e, i) => (
                        <div key={i} className="flex gap-2 items-center">
                          <input value={e.value} onChange={ev => updateDictEntry(i, 'value', ev.target.value)} className="flex-1 px-2 py-1.5 border border-slate-300 rounded text-xs" placeholder="值" />
                          <input value={e.label} onChange={ev => updateDictEntry(i, 'label', ev.target.value)} className="flex-1 px-2 py-1.5 border border-slate-300 rounded text-xs" placeholder="显示名称" />
                          <button onClick={() => removeDictEntry(i)} className="text-red-400 hover:text-red-600"><X size={14} /></button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <button onClick={saveMap} disabled={loading || !mapForm.dim_id} className="flex items-center gap-1 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50">
                      <Save size={14} /> 保存
                    </button>
                    <button onClick={() => setEditingMap(null)} className="px-4 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-600 hover:bg-slate-50">取消</button>
                  </div>
                </div>
              )}
            </div>
          )}

        </div>
      </div>
    </div>
  );
};

export default DataSourceSettings;
