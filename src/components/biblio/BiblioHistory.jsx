// Paper history for curators (SCRUM-1117): when and how the paper came in, who decided its corpus
// status per MOD, and a timeline of changes to the reference, corpus, workflow, files, cross references
// and reference types. Collapsed by default and fetched only when opened, so the Display tab loads as
// fast as before; the API builds it from the version tables (GET /reference/{curie}/history).
import React from 'react';
import Row from 'react-bootstrap/Row';
import Col from 'react-bootstrap/Col';
import Form from 'react-bootstrap/Form';
import Table from 'react-bootstrap/Table';
import Spinner from 'react-bootstrap/Spinner';
import { api } from '../../api';

export const HISTORY_CATEGORY_LABELS = {
  reference: 'Reference',
  corpus: 'Corpus',
  workflow: 'Workflow',
  file: 'Files',
  cross_reference: 'Cross references',
  reference_type: 'Reference types',
};

export const formatDate = (iso) => (iso ? iso.replace('T', ' ').slice(0, 19) : '');

export const formatAgent = (agent) => {
  if (!agent || !agent.name) return 'unknown';
  return agent.type === 'automation' ? `${agent.name} (script)` : agent.name;
};

export const MAX_VALUE_LENGTH = 200;

// Long values (an abstract, a title) are cut, so one row does not fill the table.
const formatValue = (value) => {
  if (value === null || value === undefined || value === '') return '';
  const text = Array.isArray(value) ? value.join(', ') : String(value);
  return text.length > MAX_VALUE_LENGTH ? `${text.slice(0, MAX_VALUE_LENGTH)}…` : text;
};

const sameMoment = (a, b) =>
  !!a && !!b && a.date === b.date && (a.agent?.id ?? null) === (b.agent?.id ?? null);

// "set by" only when someone other than the adder decided the corpus status, or later; otherwise
// "last updated" when that differs from "added"; otherwise nothing.
export const corpusDecision = (c) => {
  if (c.corpus_set && !sameMoment(c.corpus_set, c.added)) return { label: 'set', ...c.corpus_set };
  if (!c.corpus_set && c.last_updated && !sameMoment(c.last_updated, c.added)) {
    return { label: 'last updated', ...c.last_updated };
  }
  return null;
};

// Only when recording started well after the paper came in: before that, changes were not recorded.
export const RECORDING_GAP_SECONDS = 60;
export const historyHasGap = (summary) => {
  const cameIn = Date.parse(summary?.came_in?.date || '');
  const firstRecorded = Date.parse(summary?.first_recorded_change || '');
  if (Number.isNaN(firstRecorded)) return false;
  return Number.isNaN(cameIn) || firstRecorded - cameIn > RECORDING_GAP_SECONDS * 1000;
};

// One line per changed field: "field: old → new", or just the value when a row was added or removed.
// old_known is false when the row's earlier versions were never recorded: the old value is unknown.
export const formatChange = (action, change) => {
  const oldValue = change.old_known === false ? '(unknown)' : formatValue(change.old);
  const newValue = formatValue(change.new);
  if (action === 'added') return `${change.field}: ${newValue}`;
  if (action === 'removed') return `${change.field}: ${oldValue}`;
  return `${change.field}: ${oldValue || '(empty)'} → ${newValue || '(empty)'}`;
};

// Newest first; the MOD filter keeps events that belong to no MOD (the paper's own fields, files).
export const filterHistoryEvents = (events, { category = '', mod = '', scriptsHidden = false } = {}) =>
  (events || [])
    .filter((e) => !category || e.category === category)
    .filter((e) => !mod || e.mod === null || e.mod === mod)
    .filter((e) => !scriptsHidden || (e.agent && e.agent.type === 'person'))
    .slice()
    .reverse();

export const historyMods = (events) =>
  [...new Set((events || []).map((e) => e.mod).filter(Boolean))].sort();

const HistorySummary = ({ summary }) => {
  if (!summary) return null;
  const cameIn = summary.came_in || {};
  return (
    <div style={{ marginBottom: '10px' }}>
      <div>
        <strong>Came in:</strong> {formatDate(cameIn.date)} by {formatAgent(cameIn.agent)}
        {cameIn.sources && cameIn.sources.length > 0 && <> ({cameIn.sources.join('; ')})</>}
      </div>
      {(summary.corpus || []).map((c) => {
        const decision = corpusDecision(c);
        return (
          <div key={`corpus ${c.mod}`}>
            <strong>{c.mod} corpus:</strong> {c.corpus}
            {c.source && <> (source {c.source})</>}
            {', added '}{formatDate(c.added?.date)} by {formatAgent(c.added?.agent)}
            {decision && <>{`, ${decision.label} `}{formatDate(decision.date)} by {formatAgent(decision.agent)}</>}
          </div>
        );
      })}
      {historyHasGap(summary) && (
        <div style={{ color: '#6c757d', fontSize: '0.9em' }}>
          Earliest recorded change: {formatDate(summary.first_recorded_change)}. Older changes, and some
          early loads, were not recorded, so "Came in" and "added" come from the current records.
        </div>
      )}
    </div>
  );
};

const HistoryTimeline = ({ events }) => {
  const [category, setCategory] = React.useState('');
  const [mod, setMod] = React.useState('');
  const [scriptsHidden, setScriptsHidden] = React.useState(false);
  const shown = filterHistoryEvents(events, { category, mod, scriptsHidden });
  return (
    <>
      {/* react-bootstrap 2 / Bootstrap 5 dropped <Form inline>; lay the filters out in one row with flex (SCRUM-7063) */}
      <Form className="d-flex flex-wrap align-items-center" style={{ marginBottom: '6px' }}>
        <Form.Select size="sm" value={category} onChange={(e) => setCategory(e.target.value)}
                      style={{ marginRight: '8px', width: 'auto' }} aria-label="history category">
          <option value="">All changes</option>
          {Object.entries(HISTORY_CATEGORY_LABELS).map(([key, label]) => (
            <option key={key} value={key}>{label}</option>
          ))}
        </Form.Select>
        <Form.Select size="sm" value={mod} onChange={(e) => setMod(e.target.value)}
                      style={{ marginRight: '8px', width: 'auto' }} aria-label="history MOD">
          <option value="">All MODs</option>
          {historyMods(events).map((m) => <option key={m} value={m}>{m}</option>)}
        </Form.Select>
        <Form.Check type="checkbox" id="history-curators-only" label="Curators only"
                    checked={scriptsHidden} onChange={(e) => setScriptsHidden(e.target.checked)} />
        <span style={{ marginLeft: '8px', color: '#6c757d' }}>{shown.length} of {(events || []).length}</span>
      </Form>
      <div style={{ maxHeight: '480px', overflowY: 'auto' }}>
        <Table size="sm" striped bordered>
          <thead>
            <tr><th>When</th><th>Who</th><th>What</th><th>Change</th></tr>
          </thead>
          <tbody>
            {shown.map((e, index) => (
              <tr key={`${e.table} ${e.record_id} ${e.transaction_id} ${index}`}>
                <td style={{ whiteSpace: 'nowrap' }}>{formatDate(e.date)}</td>
                <td>{formatAgent(e.agent)}</td>
                <td>{e.subject} {e.action}</td>
                <td style={{ wordBreak: 'break-word' }}>
                  {(e.changes || []).map((c) => <div key={c.field}>{formatChange(e.action, c)}</div>)}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      </div>
    </>
  );
};

export const RowDisplayHistory = ({ referenceCurie }) => {
  const [open, setOpen] = React.useState(false);
  const [history, setHistory] = React.useState(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');
  // The paper on screen. A response for any other paper (the curator moved on while it loaded) is
  // dropped, so one paper's history is never shown under another.
  const currentCurie = React.useRef(referenceCurie);

  // a different paper (or unmounted): close and forget the previous one's history
  React.useEffect(() => {
    currentCurie.current = referenceCurie;
    setOpen(false);
    setHistory(null);
    setError('');
    setLoading(false);
    return () => { currentCurie.current = null; };
  }, [referenceCurie]);

  const toggle = async () => {
    const opening = !open;
    setOpen(opening);
    if (!opening || history || loading) return;
    const curie = referenceCurie;
    setLoading(true);
    setError('');
    try {
      const result = await api.get(`/reference/${curie}/history`);
      if (currentCurie.current === curie) setHistory(result.data);
    } catch (err) {
      if (currentCurie.current === curie) {
        setError(err?.response?.data?.detail || err.message || 'Could not load the history');
      }
    } finally {
      if (currentCurie.current === curie) setLoading(false);
    }
  };

  return (
    <Row key="history" className="Row-general" xs={2} md={4} lg={6}>
      <Col className="Col-general Col-display Col-display-left">history</Col>
      <Col className="Col-general Col-display Col-display-right" lg={{ span: 10 }}>
        {/* one block, so the link stays above the history instead of beside it */}
        <div style={{ width: '100%' }}>
          <button type="button" className="btn btn-link p-0" onClick={toggle} aria-expanded={open}>
            {open ? 'Hide history' : 'Show history'}
          </button>
          {open && (
            <div style={{ marginTop: '6px' }}>
              {loading && <Spinner animation="border" size="sm" />}
              {error && <div className="text-danger">{error}</div>}
              {history && <HistorySummary summary={history.summary} />}
              {history && <HistoryTimeline events={history.events} />}
            </div>
          )}
        </div>
      </Col>
    </Row>
  );
};
