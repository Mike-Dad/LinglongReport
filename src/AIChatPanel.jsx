import React, { useState, useRef, useEffect, useCallback } from 'react';
import { X, Send, BrainCircuit, Sparkles, ChevronRight, Mic, CircleStop, PanelRight, PanelBottom, History, Trash2, MessageSquarePlus, Clock } from 'lucide-react';
import { renderMarkdown, tryParseAction } from './chatUtils.js';
import ShareMenu from './ShareMenu.jsx';

const QUICK_CHIPS = [
  { label: '查看各区域销售额', message: '帮我查看各区域的销售额和毛利额' },
  { label: '分析当前报表数据', message: '请分析当前报表数据，看看有什么值得关注的发现' },
  { label: '什么是PSD指标', message: '什么是PSD指标？在零售分析中有何用途？' },
];
const AIChatPanel = ({
  visible,
  onClose,
  layout = 'right',
  onToggleLayout,
  scenario,
  selectedDims,
  selectedMets,
  columnOrder,
  filters,
  hasGenerated,
  tableRows,
  allItemsMap,
  onUpdateScenario,
  onUpdateDims,
  onUpdateMets,
  onUpdateColumnOrder,
  onUpdateFilters,
  onSetHasGenerated,
  onAutoGenerate,
  onCreateSheet,
}) => {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [panelWidth, setPanelWidth] = useState(320);
  const [panelHeight, setPanelHeight] = useState(360);
  const [isListening, setIsListening] = useState(false);
  const [micSupported, setMicSupported] = useState(false);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const initializedRef = useRef(false);
  const recognitionRef = useRef(null);
  const isListeningRef = useRef(false);
  const draggingRef = useRef(false);
  const startXRef = useRef(0);
  const startWidthRef = useRef(0);
  const startYRef = useRef(0);
  const startHeightRef = useRef(0);
  const contentRefs = useRef({});

  // ── Conversation history ──
  const SESSIONS_KEY = 'linglong_chat_sessions';
  const [sessions, setSessions] = useState(() => {
    try { return JSON.parse(localStorage.getItem(SESSIONS_KEY)) || []; }
    catch { return []; }
  });
  const [showHistory, setShowHistory] = useState(false);
  const currentSessionIdRef = useRef(null);

  const persistSessions = useCallback((next) => {
    const updated = typeof next === 'function' ? next(sessions) : next;
    setSessions(updated);
    try { localStorage.setItem(SESSIONS_KEY, JSON.stringify(updated)); } catch {}
  }, [sessions]);

  const saveCurrentSession = useCallback(() => {
    const realMessages = messages.filter(m => m.role === 'user' || (m.role === 'agent' && m.content));
    if (realMessages.length <= 1) return; // don't save empty conversations
    const firstUser = realMessages.find(m => m.role === 'user');
    const title = firstUser ? (firstUser.content || '').slice(0, 40) + ((firstUser.content || '').length > 40 ? '...' : '') : '新对话';
    const session = {
      id: currentSessionIdRef.current || Date.now(),
      title,
      createdAt: new Date().toISOString(),
      messages: realMessages,
    };
    currentSessionIdRef.current = session.id;
    persistSessions(prev => {
      const rest = prev.filter(s => s.id !== session.id);
      return [session, ...rest].slice(0, 50); // keep max 50
    });
  }, [messages, persistSessions]);

  const loadSession = useCallback((session) => {
    setMessages(session.messages);
    currentSessionIdRef.current = session.id;
    setShowHistory(false);
    initializedRef.current = true;
  }, []);

  const deleteSession = useCallback((id) => {
    persistSessions(prev => prev.filter(s => s.id !== id));
    if (currentSessionIdRef.current === id) {
      currentSessionIdRef.current = null;
    }
  }, [persistSessions]);

  const startNewChat = useCallback(() => {
    if (messages.length > 1) saveCurrentSession();
    setMessages([]);
    currentSessionIdRef.current = null;
    setShowHistory(false);
  }, [messages, saveCurrentSession]);

  // Auto-save on close
  const handleClose = useCallback(() => {
    if (messages.length > 1) saveCurrentSession();
    onClose();
  }, [messages, saveCurrentSession, onClose]);

  useEffect(() => {
    const onMouseMove = (e) => {
      if (!draggingRef.current) return;
      if (layout === 'bottom') {
        const delta = startYRef.current - e.clientY;
        setPanelHeight(Math.min(600, Math.max(200, startHeightRef.current + delta)));
      } else {
        const delta = startXRef.current - e.clientX;
        setPanelWidth(Math.min(800, Math.max(320, startWidthRef.current + delta)));
      }
    };
    const onMouseUp = () => {
      draggingRef.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
    return () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };
  }, [layout]);

  useEffect(() => {
    if (visible && !initializedRef.current) {
      setMessages([]);
      initializedRef.current = true;
    }
    if (visible) {
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [visible]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  // ── Voice input (Web Speech API) ──
  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setMicSupported(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'zh-CN';
    recognition.interimResults = true;
    recognition.continuous = true;
    recognitionRef.current = recognition;

    setMicSupported(true);

    recognition.onresult = (event) => {
      let finalTranscript = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript;
        }
      }
      if (finalTranscript) {
        setInput(prev => (prev ? prev + ' ' + finalTranscript : finalTranscript));
      }
    };

    recognition.onerror = (event) => {
      if (event.error !== 'no-speech') {
        setIsListening(false);
      }
    };

    recognition.onend = () => {
      if (isListeningRef.current) {
        try { recognition.start(); } catch {}
      } else {
        setIsListening(false);
      }
    };

    return () => {
      try { recognition.abort(); } catch {}
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const startListening = () => {
    if (!recognitionRef.current) return;
    try {
      recognitionRef.current.start();
      isListeningRef.current = true;
      setIsListening(true);
    } catch {
      // mic permission denied — silently fail
    }
  };

  const stopListening = () => {
    isListeningRef.current = false;
    setIsListening(false);
    try {
      recognitionRef.current?.stop();
    } catch {}
  };

  // Markdown-to-HTML renderer for exported reports (lightweight, self-contained)
  const renderMarkdownToHtml = (text) => {
    let escaped = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const lines = escaped.split('\n');
    const output = [];
    let i = 0;
    const inlineFormat = (s) =>
      s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
       .replace(/`([^`]+)`/g, '<code>$1</code>');
    while (i < lines.length) {
      const trimmed = lines[i].trim();
      if (trimmed === '') { i++; continue; }
      // Table
      if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
        const rows = [];
        let j = i;
        while (j < lines.length && lines[j].trim().startsWith('|') && lines[j].trim().endsWith('|')) { rows.push(lines[j].trim()); j++; }
        if (rows.length >= 2) {
          const tokenize = (row) => row.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
          const headerCells = tokenize(rows[0]);
          const sepCells = tokenize(rows[1]);
          if (sepCells.every(c => /^:?-+:?$/.test(c))) {
            output.push('<table><thead><tr>' + headerCells.map(c => `<th>${inlineFormat(c)}</th>`).join('') + '</tr></thead><tbody>');
            for (let k = 2; k < rows.length; k++) {
              const cells = tokenize(rows[k]);
              if (cells.length === headerCells.length) {
                output.push('<tr>' + cells.map(c => `<td>${inlineFormat(c)}</td>`).join('') + '</tr>');
              }
            }
            output.push('</tbody></table>');
            i = j; continue;
          }
        }
      }
      // Header
      const hMatch = trimmed.match(/^(#{1,6})\s+(.+)/);
      if (hMatch) {
        const lv = hMatch[1].length;
        output.push(`<h${lv} class="md-heading mt-4 mb-2 text-${{1:'xl',2:'lg',3:'sm',4:'xs',5:'xs',6:'xs'}[lv]} font-bold text-slate-800">${inlineFormat(hMatch[2])}</h${lv}>`);
        i++; continue;
      }
      // Blockquote
      if (trimmed.startsWith('> ')) {
        let bq = [];
        while (i < lines.length && lines[i].trim().startsWith('> ')) { bq.push(lines[i].trim().replace(/^>\s*/, '')); i++; }
        output.push(`<blockquote class="md-quote">${bq.map(inlineFormat).join('<br>')}</blockquote>`);
        continue;
      }
      // Unordered list
      if (/^[-*]\s/.test(trimmed)) {
        let items = [];
        while (i < lines.length && /^[-*]\s/.test(lines[i].trim())) { items.push(lines[i].trim().replace(/^[-*]\s+/, '')); i++; }
        output.push(`<ul class="md-list">${items.map(it => `<li class="ml-4">${inlineFormat(it)}</li>`).join('')}</ul>`);
        continue;
      }
      // Ordered list
      if (/^\d+\.\s/.test(trimmed)) {
        let items = [];
        while (i < lines.length && /^\d+\.\s/.test(lines[i].trim())) { items.push(lines[i].trim().replace(/^\d+\.\s+/, '')); i++; }
        output.push(`<ol class="md-list-ol">${items.map(it => `<li class="ml-4">${inlineFormat(it)}</li>`).join('')}</ol>`);
        continue;
      }
      // Paragraph
      let pLines = [];
      while (i < lines.length && lines[i].trim() !== '' &&
             !lines[i].trim().startsWith('#') &&
             !lines[i].trim().startsWith('|') &&
             !lines[i].trim().startsWith('> ') &&
             !/^[-*_]{3,}$/.test(lines[i].trim()) &&
             !/^[-*]\s/.test(lines[i].trim()) &&
             !/^\d+\.\s/.test(lines[i].trim())) {
        pLines.push(lines[i]); i++;
      }
      if (pLines.length > 0) {
        output.push(`<p class="md-para">${pLines.map(inlineFormat).join('<br>')}</p>`);
      } else { i++; }
    }
    return output.join('\n');
  };

  const escapeHtml = (str) => {
    if (!str) return '';
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  };

  const handleTriggerDownload = (params) => {
    const title = params.title || '玲珑报表';
    const orientation = params.orientation || 'landscape';

    let aiAnalysis = '';
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.role === 'agent' && m.type !== 'action' && m.content && !m.isError) {
        aiAnalysis = m.content;
        break;
      }
    }

    const headers = columnOrder.map(id => {
      const item = allItemsMap[id];
      return item ? item.name : id;
    });

    const maxRows = 500;
    const bodyRows = (tableRows || []).slice(0, maxRows).map((row, i) => {
      const cells = columnOrder.map(colId => {
        const val = row[colId];
        if (val == null) return '';
        const item = allItemsMap[colId];
        if (item?.unit === '%') return `${Number(val).toFixed(2)}%`;
        if (typeof val === 'number') return val.toLocaleString('zh-CN', { minimumFractionDigits: 2 });
        return String(val);
      });
      return `<tr>${cells.map(c => `<td>${c}</td>`).join('')}</tr>`;
    }).join('\n');

    const analysisSection = aiAnalysis ? `
  <div class="analysis">
    <h2>AI 数据分析</h2>
    <div class="analysis-content">${renderMarkdownToHtml(aiAnalysis)}</div>
  </div>` : '';

    const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<style>
  @page { size: A4 ${orientation}; margin: 12mm; }
  body { font-family: "Microsoft YaHei", "PingFang SC", -apple-system, sans-serif; color: #1e293b; margin: 0; }
  h1 { text-align: center; font-size: 18pt; margin: 0 0 4pt 0; }
  .meta { text-align: center; color: #64748b; font-size: 8pt; margin-bottom: 16pt; }
  .analysis { background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 14px 18px; margin-bottom: 16pt; }
  .analysis h2 { font-size: 11pt; color: #166534; margin: 0 0 8px 0; }
  .analysis-content { font-size: 9pt; color: #374151; line-height: 1.7; }
  .analysis-content .md-heading { margin-top: 0.5rem; margin-bottom: 0.25rem; }
  .analysis-content h1 { font-size: 14pt; } .analysis-content h2 { font-size: 12pt; } .analysis-content h3 { font-size: 10pt; }
  .analysis-content .md-para { margin: 0.25rem 0; line-height: 1.6; }
  .analysis-content .md-list { margin: 0.25rem 0; padding-left: 1.2rem; }
  .analysis-content .md-list-ol { margin: 0.25rem 0; padding-left: 1.2rem; }
  .analysis-content blockquote { margin: 0.25rem 0; padding-left: 0.75rem; border-left: 3px solid #a5b4fc; color: #475569; }
  .analysis-content code { background: #f1f5f9; padding: 0.1em 0.3em; border-radius: 3px; font-size: 0.9em; }
  .analysis-content strong { color: #1e293b; }
  .analysis-content table { margin: 0.5rem 0; border-collapse: collapse; font-size: 9pt; }
  .analysis-content table th { background: #e2e8f0; padding: 4px 8px; border: 1px solid #cbd5e1; }
  .analysis-content table td { padding: 3px 8px; border: 1px solid #e2e8f0; }
  table { width: 100%; border-collapse: collapse; font-size: 8pt; }
  th { background: #eef2ff; color: #4338ca; font-weight: 700; padding: 6px 8px; border: 1px solid #c7d2fe; text-align: left; white-space: nowrap; }
  td { padding: 4px 8px; border: 1px solid #e2e8f0; }
  tr:nth-child(even) td { background: #f8fafc; }
  .footer { text-align: center; font-size: 7pt; color: #94a3b8; margin-top: 16pt; border-top: 1px solid #e2e8f0; padding-top: 8pt; }
  @@media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
</style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <div class="meta">玲珑报表系统 | 导出时间: ${new Date().toLocaleString('zh-CN')} | 共 ${Math.min((tableRows || []).length, maxRows)} 行</div>
  ${analysisSection}
  <table>
    <thead><tr>${headers.map(h => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
    <tbody>${bodyRows}</tbody>
  </table>
  <div class="footer">由玲珑AI助手生成</div>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${title}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const buildRecommendedName = (params) => {
    const parts = [];
    if (params.dims?.length) {
      const names = params.dims.slice(0, 2).map(id => allItemsMap[id]?.name).filter(Boolean);
      if (names.length) parts.push(names.join(''));
    }
    if (params.mets?.length) {
      const names = params.mets.slice(0, 2).map(id => allItemsMap[id]?.name).filter(Boolean);
      if (names.length) parts.push(names.join(''));
    }
    if (parts.length === 0) return 'AI报表';
    let name = parts.join('');
    if (name.length > 16) name = name.slice(0, 16);
    return name;
  };

  const applyQueryUpdate = (params) => {
    const nextColumnOrder = [];
    const dimIds = [];
    const metIds = [];

    if (params.dims) {
      params.dims.forEach(id => {
        const item = allItemsMap[id];
        if (item) {
          dimIds.push(id);
          nextColumnOrder.push(id);
        }
      });
    }
    if (params.mets) {
      params.mets.forEach(id => {
        const item = allItemsMap[id];
        if (item) {
          metIds.push(id);
          nextColumnOrder.push(id);
        }
      });
    }

    if (params.dims) {
      const dimItems = params.dims.map(id => allItemsMap[id]).filter(Boolean);
      onUpdateDims(dimItems);
    }
    if (params.mets) {
      const metItems = params.mets.map(id => allItemsMap[id]).filter(Boolean);
      onUpdateMets(metItems);
    }
    if (params.columnOrder && params.columnOrder.length > 0) {
      onUpdateColumnOrder(params.columnOrder);
    } else if (nextColumnOrder.length > 0) {
      onUpdateColumnOrder(nextColumnOrder);
    }
    if (params.scenario) {
      onUpdateScenario(params.scenario);
    }
    if (params.filters) {
      const newFilters = {};
      Object.entries(params.filters).forEach(([id, rule]) => {
        newFilters[id] = {
          rule: rule.rule || 'in',
          values: rule.values || [],
          text: rule.text || (rule.values || []).join(', '),
        };
      });
      onUpdateFilters(newFilters);
    }
    // Mark data needs regeneration, then auto-generate after state flush
    onSetHasGenerated(false);
    // Defer auto-generation so React batches the state updates first
    if (onAutoGenerate && (params.dims?.length || params.mets?.length)) {
      setTimeout(() => onAutoGenerate(), 150);
    }
  };

  const sendMessage = async (text) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    setMessages(prev => [...prev, { role: 'user', content: trimmed, type: 'text' }]);
    setInput('');
    setLoading(true);

    const streamMsgId = Date.now();
    setMessages(prev => [...prev, { role: 'agent', content: '', type: 'text', id: streamMsgId, streaming: true }]);

    // Build data summary for AI context — stats instead of raw rows (handles large datasets)
    const dataSummary = hasGenerated && tableRows && tableRows.length > 0 ? (() => {
      const dimIds = selectedDims.map(d => d.id);
      const metIds = selectedMets.map(m => m.id);
      const dimStats = {};
      dimIds.forEach(did => {
        const vals = tableRows.map(r => r[did]).filter(v => v != null);
        const unique = new Set(vals);
        dimStats[did] = {
          uniqueCount: unique.size,
          topValues: [...unique].slice(0, 5),
        };
      });
      const metStats = {};
      metIds.forEach(mid => {
        const vals = tableRows.map(r => parseFloat(r[mid])).filter(v => !isNaN(v));
        if (vals.length === 0) return;
        vals.sort((a, b) => a - b);
        metStats[mid] = {
          sum: vals.reduce((s, v) => s + v, 0),
          avg: vals.reduce((s, v) => s + v, 0) / vals.length,
          min: vals[0],
          max: vals[vals.length - 1],
        };
      });
      return {
        rowCount: tableRows.length,
        dimStats,
        metStats,
        sampleRows: tableRows.slice(0, 3),
      };
    })() : null;

    const context = {
      scenario,
      dims: selectedDims.map(d => ({ id: d.id, name: d.name, category: d.category })),
      mets: selectedMets.map(m => ({ id: m.id, name: m.name, category: m.category })),
      columnOrder,
      filters,
      hasGenerated,
      dataSummary,
    };

    try {
      const res = await fetch('/api/bi-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: trimmed, context }),
      });

      if (!res.ok) throw new Error(`Server error: ${res.status}`);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          try {
            const data = JSON.parse(line.slice(6));

            // Try to parse action from every chunk — tool responses arrive as
            // independent chunks via the message queue, not only on the last event.
            const parsed = tryParseAction(data.text);
            if (parsed?.action === 'update_query') {
              // Always create a new sheet for AI-generated reports.
              // The user can close unwanted tabs; updating in-place is destructive.
              if (onCreateSheet) {
                const name = buildRecommendedName(parsed.params);
                onCreateSheet(parsed.params, name);
              } else {
                applyQueryUpdate(parsed.params);
              }
              setMessages(prev => prev.map(msg =>
                msg.id === streamMsgId
                  ? { ...msg, content: parsed.explanation || parsed.params?.explanation || '查询配置已更新', type: 'action', actionParams: parsed.params, streaming: !data.last }
                  : msg
              ));
            } else if (parsed?.action === 'trigger_download') {
              handleTriggerDownload(parsed.params);
              setMessages(prev => prev.map(msg =>
                msg.id === streamMsgId
                  ? { ...msg, content: parsed.explanation || parsed.params?.explanation || '已开始下载报表', type: 'action', actionParams: parsed.params, streaming: !data.last }
                  : msg
              ));
            } else {
              setMessages(prev => prev.map(msg =>
                msg.id === streamMsgId && msg.type !== 'action'
                  ? { ...msg, content: data.text || '', streaming: !data.last }
                  : msg
              ));
            }
          } catch {
            // skip malformed SSE line
          }
        }
      }
    } catch (err) {
      setMessages(prev => prev.map(msg =>
        msg.id === streamMsgId
          ? { ...msg, content: '抱歉，无法连接到 AI 服务。请确认后端已启动（`python linglong_ai.py`）。', type: 'text', isError: true, streaming: false }
          : msg
      ));
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  const handleChipClick = (message) => {
    sendMessage(message);
  };

  return (
    <div
      style={layout === 'bottom'
        ? { height: visible ? panelHeight : 0 }
        : { width: visible ? panelWidth : 0 }
      }
      className={`shrink-0 overflow-hidden transition-[width,height] duration-300 ease-in-out bg-white flex min-w-0 min-h-0 ${
        layout === 'bottom'
          ? 'flex-col border-t border-slate-200 rounded-t-2xl'
          : 'flex-row border-l border-slate-200'
      } ${visible ? 'shadow-2xl shadow-slate-300/50' : ''}`}
    >
      {/* Drag handle — part of flex flow, not absolute */}
      {layout === 'bottom' ? (
        <div
          className="shrink-0 h-1.5 cursor-row-resize group flex items-center justify-center hover:bg-indigo-200 transition-colors bg-slate-100"
          onMouseDown={(e) => {
            draggingRef.current = true;
            startYRef.current = e.clientY;
            startHeightRef.current = panelHeight;
            document.body.style.cursor = 'row-resize';
            document.body.style.userSelect = 'none';
          }}
        >
          <div className="h-0.5 w-8 rounded-full bg-slate-300 group-hover:bg-indigo-400 transition-colors" />
        </div>
      ) : (
        <div
          className="shrink-0 w-1.5 cursor-col-resize group flex items-center justify-center hover:bg-indigo-200 transition-colors bg-slate-100"
          onMouseDown={(e) => {
            draggingRef.current = true;
            startXRef.current = e.clientX;
            startWidthRef.current = panelWidth;
            document.body.style.cursor = 'col-resize';
            document.body.style.userSelect = 'none';
          }}
        >
          <div className="w-0.5 h-8 rounded-full bg-slate-300 group-hover:bg-indigo-400 transition-colors" />
        </div>
      )}

      {/* Inner wrapper — fixed size to prevent content reflow during animation */}
      <div
        style={layout === 'bottom' ? { height: panelHeight } : { width: panelWidth }}
        className="flex flex-col flex-1 min-w-0 min-h-0"
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-gradient-to-r from-indigo-50 to-white">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-indigo-100 flex items-center justify-center">
              <BrainCircuit className="w-4 h-4 text-indigo-600" />
            </div>
            <div>
              <h2 className="text-sm font-black text-slate-800">AI 助手</h2>
              <p className="text-[10px] text-slate-400 font-medium">玲珑有数智能体</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={startNewChat}
              className="w-7 h-7 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-600 transition-colors"
              title="新对话"
            >
              <MessageSquarePlus className="w-4 h-4" />
            </button>
            <button
              onClick={() => setShowHistory(!showHistory)}
              className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
                showHistory ? 'bg-indigo-100 text-indigo-600' : 'hover:bg-slate-100 text-slate-400 hover:text-slate-600'
              }`}
              title="历史对话"
            >
              <History className="w-4 h-4" />
            </button>
            {onToggleLayout && (
              <button
                onClick={onToggleLayout}
                className="w-7 h-7 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-600 transition-colors"
                title={layout === 'bottom' ? '切换至侧边栏' : '切换至底部面板'}
              >
                {layout === 'bottom' ? <PanelRight className="w-4 h-4" /> : <PanelBottom className="w-4 h-4" />}
              </button>
            )}
            <button
              onClick={handleClose}
              className="w-7 h-7 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-600 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* History panel */}
        {showHistory && (
          <div className="flex-1 flex flex-col overflow-hidden bg-slate-50">
            <div className="shrink-0 px-4 py-2.5 border-b border-slate-200 bg-white flex items-center justify-between">
              <span className="text-xs font-black text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" /> 历史对话
              </span>
              <span className="text-[10px] text-slate-400">{sessions.length} 条记录</span>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {sessions.length === 0 ? (
                <div className="text-center text-xs text-slate-400 py-8">暂无历史对话</div>
              ) : (
                sessions.map((s) => (
                  <div
                    key={s.id}
                    className="group bg-white rounded-xl border border-slate-200 px-3.5 py-2.5 hover:border-indigo-300 hover:shadow-sm transition-all cursor-pointer flex items-start gap-2.5"
                    onClick={() => loadSession(s)}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-slate-700 truncate">{s.title}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-1.5">
                        <span>{new Date(s.createdAt).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                        <span>·</span>
                        <span>{s.messages.length} 条消息</span>
                      </div>
                    </div>
                    <button
                      onClick={(e) => { e.stopPropagation(); deleteSession(s.id); }}
                      className="shrink-0 w-6 h-6 rounded-lg hover:bg-red-50 flex items-center justify-center text-slate-300 hover:text-red-400 transition-colors opacity-0 group-hover:opacity-100"
                      title="删除"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Messages */}
        {!showHistory && (<>
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-slate-50">
          {messages.map((msg, idx) => {
            if (msg.role === 'user') {
              return (
                <div key={idx} className="flex justify-end">
                  <div className="max-w-[85%] bg-indigo-600 text-white px-4 py-2.5 rounded-2xl rounded-tr-none text-sm leading-relaxed shadow-sm select-text">
                    {msg.content}
                  </div>
                </div>
              );
            }

            if (msg.type === 'action') {
              return (
                <div key={idx} className="flex gap-3">
                  <div className="w-8 h-8 rounded-xl bg-emerald-100 flex items-center justify-center shrink-0 mt-0.5">
                    <Sparkles className="w-4 h-4 text-emerald-600" />
                  </div>
                  <div className="max-w-[85%] bg-white border border-emerald-200 rounded-2xl rounded-tl-none px-4 py-3 shadow-sm select-text">
                    <div className="text-[10px] font-black text-emerald-600 uppercase tracking-wider mb-1">查询配置已更新</div>
                    <p className="text-sm text-slate-600 leading-relaxed select-text">{msg.content}</p>
                    {msg.actionParams && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {msg.actionParams.dims && msg.actionParams.dims.map(id => {
                          const item = allItemsMap[id];
                          return item ? (
                            <span key={id} className="text-[10px] px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-600 font-medium">
                              {item.name}
                            </span>
                          ) : null;
                        })}
                        {msg.actionParams.mets && msg.actionParams.mets.map(id => {
                          const item = allItemsMap[id];
                          return item ? (
                            <span key={id} className="text-[10px] px-2 py-0.5 rounded-md bg-amber-50 text-amber-600 font-medium">
                              {item.name}
                            </span>
                          ) : null;
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            }

            // Agent text
            return (
              <div key={idx} className="flex gap-3">
                <div className="w-8 h-8 rounded-xl bg-indigo-100 flex items-center justify-center shrink-0 mt-0.5">
                  <BrainCircuit className="w-4 h-4 text-indigo-500" />
                </div>
                <div className={`flex-1 rounded-2xl rounded-tl-none px-4 py-3 text-sm leading-relaxed shadow-sm select-text ${
                  msg.isError
                    ? 'bg-red-50 border border-red-200 text-red-700'
                    : 'bg-white border border-slate-200 text-slate-600'
                }`}>
                  <div
                    className={msg.isError ? '' : 'prose-slate select-text'}
                    ref={msg.isError ? undefined : (el) => { contentRefs.current[idx] = el; }}
                    dangerouslySetInnerHTML={msg.isError ? undefined : { __html: renderMarkdown(msg.content) }}
                  >
                    {msg.isError ? msg.content : undefined}
                  </div>
                  {!msg.isError && !msg.streaming && (
                    <div className="flex justify-end mt-2">
                      <ShareMenu markdownText={msg.content} contentRef={() => contentRefs.current[idx]} />
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {/* Loading indicator — only shown when no streaming message yet */}
          {loading && !messages.some(m => m.streaming) && (
            <div className="flex gap-3">
              <div className="w-8 h-8 rounded-xl bg-indigo-100 flex items-center justify-center shrink-0">
                <BrainCircuit className="w-4 h-4 text-indigo-400" />
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl rounded-tl-none px-5 py-3 shadow-sm">
                <div className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-bounce" />
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-bounce" style={{ animationDelay: '0.2s' }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-bounce" style={{ animationDelay: '0.4s' }} />
                </div>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        
        {/* Input area */}
        <div className="shrink-0 p-4 bg-white border-t border-slate-200">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={isListening ? '正在聆听...' : '我能帮您分析数据、创建图表...'}
            rows={3}
            className="w-full resize-none rounded-xl border border-slate-200 px-4 py-2.5 text-sm text-slate-700 placeholder-slate-400 focus:outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 bg-slate-50 min-h-[72px]"
            disabled={loading}
          />
          <div className="flex items-center justify-between mt-2">
            <p className="text-[10px] text-slate-400">
              Enter 发送 · Shift+Enter 换行
              {micSupported && ' · 🎤 语音输入'}
            </p>
            <div className="flex items-center gap-2">
              {micSupported && (
                <button
                  onClick={isListening ? stopListening : startListening}
                  disabled={loading}
                  className={`shrink-0 w-9 h-9 rounded-lg flex items-center justify-center transition-all ${
                    isListening
                      ? 'bg-red-500 text-white animate-pulse shadow-lg shadow-red-200'
                      : 'bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-700'
                  }`}
                  title={isListening ? '停止录音' : '语音输入'}
                >
                  {isListening ? <CircleStop className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>
              )}
              <button
                onClick={() => sendMessage(input)}
                disabled={loading || !input.trim()}
                className="shrink-0 w-9 h-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center hover:bg-indigo-700 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
        </>)}
      </div>
    </div>
  );
};

export default AIChatPanel;
