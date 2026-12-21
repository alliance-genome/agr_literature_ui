import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { api } from '../../api';
import {
  MAX_VALUE_LENGTH,
  RowDisplayHistory,
  corpusDecision,
  historyHasGap,
  filterHistoryEvents,
  formatAgent,
  formatChange,
  formatDate,
  historyMods,
} from './BiblioHistory';

vi.mock('../../api', () => ({ api: { get: vi.fn() } }));

const curator = { id: 5, name: 'Jane Curator', type: 'person' };
const loader = { id: 2, name: 'dqm_load', type: 'automation' };

const event = (overrides) => ({
  transaction_id: 1,
  date: '2026-01-01T00:00:00',
  agent: loader,
  category: 'reference',
  table: 'reference',
  record_id: 1,
  action: 'changed',
  mod: null,
  subject: 'reference',
  changes: [],
  ...overrides,
});

const events = [
  event({ transaction_id: 1, category: 'reference', action: 'added' }),
  event({ transaction_id: 2, category: 'corpus', mod: 'WB', subject: 'WB corpus' }),
  event({ transaction_id: 3, category: 'corpus', mod: 'SGD', subject: 'SGD corpus', agent: curator }),
  event({ transaction_id: 4, category: 'workflow', mod: 'WB', subject: 'WB workflow', agent: curator }),
  event({ transaction_id: 5, category: 'file', subject: 'file main.pdf', agent: { id: null, name: null, type: null } }),
];

describe('History (SCRUM-1117)', () => {
  test('shows the newest change first', () => {
    expect(filterHistoryEvents(events).map((e) => e.transaction_id)).toEqual([5, 4, 3, 2, 1]);
    expect(events.map((e) => e.transaction_id)).toEqual([1, 2, 3, 4, 5]);
  });

  test('filters by category', () => {
    expect(filterHistoryEvents(events, { category: 'corpus' }).map((e) => e.subject))
      .toEqual(['SGD corpus', 'WB corpus']);
  });

  test('a MOD filter keeps that MOD and the changes that belong to no MOD', () => {
    expect(filterHistoryEvents(events, { mod: 'WB' }).map((e) => e.transaction_id)).toEqual([5, 4, 2, 1]);
  });

  test('curators only hides scripts and unknown users', () => {
    expect(filterHistoryEvents(events, { scriptsHidden: true }).map((e) => e.transaction_id)).toEqual([4, 3]);
  });

  test('lists the MODs that appear, sorted', () => {
    expect(historyMods(events)).toEqual(['SGD', 'WB']);
    expect(historyMods(undefined)).toEqual([]);
  });

  test('names scripts and unknown users', () => {
    expect(formatAgent(curator)).toBe('Jane Curator');
    expect(formatAgent(loader)).toBe('dqm_load (script)');
    expect(formatAgent({ id: null, name: null, type: null })).toBe('unknown');
    expect(formatAgent(undefined)).toBe('unknown');
  });

  test('formats a change for added, removed and changed rows', () => {
    expect(formatChange('changed', { field: 'corpus', old: 'needs review', new: 'in corpus' }))
      .toBe('corpus: needs review → in corpus');
    expect(formatChange('changed', { field: 'title', old: null, new: 'Worms' })).toBe('title: (empty) → Worms');
    expect(formatChange('added', { field: 'file_class', old: null, new: 'main' })).toBe('file_class: main');
    expect(formatChange('removed', { field: 'curie', old: 'PMID:1', new: null })).toBe('curie: PMID:1');
    expect(formatChange('changed', { field: 'keywords', old: ['a'], new: ['a', 'b'] })).toBe('keywords: a → a, b');
    expect(formatChange('changed', { field: 'corpus', old: null, old_known: false, new: 'not in corpus' }))
      .toBe('corpus: (unknown) → not in corpus');
  });

  test('cuts long values', () => {
    const abstract = 'a'.repeat(MAX_VALUE_LENGTH + 50);
    expect(formatChange('added', { field: 'abstract', old: null, new: abstract }))
      .toBe(`abstract: ${'a'.repeat(MAX_VALUE_LENGTH)}…`);
  });

  test('names who decided the corpus only when that is not just the adder', () => {
    const added = { date: '2026-12-11T06:02:48', agent: loader };
    expect(corpusDecision({ added, corpus_set: { ...added }, last_updated: { ...added } })).toBeNull();
    expect(corpusDecision({ added, corpus_set: null, last_updated: { ...added } })).toBeNull();
    const byCurator = { date: '2026-12-12T09:00:00', agent: curator };
    expect(corpusDecision({ added, corpus_set: byCurator, last_updated: byCurator }))
      .toEqual({ label: 'set', ...byCurator });
    expect(corpusDecision({ added, corpus_set: null, last_updated: byCurator }))
      .toEqual({ label: 'last updated', ...byCurator });
  });

  test('says changes were not recorded only when recording started after the paper came in', () => {
    expect(historyHasGap({ came_in: { date: '2026-12-11T06:02:48.1' },
                           first_recorded_change: '2026-12-11T06:02:48.2' })).toBe(false);
    expect(historyHasGap({ came_in: { date: '2021-11-05T19:10:54' },
                           first_recorded_change: '2022-10-20T00:23:44' })).toBe(true);
    expect(historyHasGap({ came_in: { date: '2021-11-05T19:10:54' }, first_recorded_change: null })).toBe(false);
  });

  test('formats dates without the T and fractions of a second', () => {
    expect(formatDate('2026-12-03T01:16:26.557738')).toBe('2026-12-03 01:16:26');
    expect(formatDate(null)).toBe('');
  });
});

describe('RowDisplayHistory', () => {
  beforeEach(() => { api.get.mockReset(); });

  test('fetches the history only when opened, and once', async () => {
    api.get.mockResolvedValue({ data: {
      summary: {
        came_in: { date: '2021-11-05T19:10:54', agent: loader, sources: ['WB: Dqm_files'] },
        first_recorded_change: '2022-10-20T00:23:44',
        corpus: [{ mod: 'WB', corpus: 'in corpus', source: 'Dqm_files',
                   added: { date: '2022-04-06T00:28:19', agent: loader },
                   last_updated: { date: '2022-04-06T00:28:19', agent: loader },
                   corpus_set: { date: '2023-01-02T03:04:05', agent: curator } }],
        workflow: [],
      },
      events,
    } });
    render(<RowDisplayHistory referenceCurie="AGRKB:101000000000101" />);
    expect(api.get).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('Show history'));
    await screen.findByText(/WB corpus:/);
    expect(api.get).toHaveBeenCalledWith('/reference/AGRKB:101000000000101/history');
    expect(screen.getByText(/set 2023-01-02 03:04:05 by Jane Curator/)).toBeInTheDocument();
    expect(screen.getByText('5 of 5')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Hide history'));
    fireEvent.click(screen.getByText('Show history'));
    await screen.findByText(/WB corpus:/);
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  test('shows the API error', async () => {
    api.get.mockRejectedValue({ response: { data: { detail: 'Reference not found' } } });
    render(<RowDisplayHistory referenceCurie="AGRKB:1" />);
    fireEvent.click(screen.getByText('Show history'));
    expect(await screen.findByText('Reference not found')).toBeInTheDocument();
  });
});

describe('RowDisplayHistory when the paper changes', () => {
  beforeEach(() => { api.get.mockReset(); });

  const historyFor = (mod) => ({ data: {
    summary: { came_in: {}, corpus: [{ mod, corpus: 'in corpus' }], workflow: [] },
    events: [],
  } });

  test("a response for the previous paper is dropped, and the new paper gets its own history", async () => {
    let resolveA;
    api.get.mockImplementationOnce(() => new Promise((resolve) => { resolveA = resolve; }));
    const { rerender } = render(<RowDisplayHistory referenceCurie="AGRKB:A" />);
    fireEvent.click(screen.getByText('Show history'));
    expect(api.get).toHaveBeenLastCalledWith('/reference/AGRKB:A/history');

    rerender(<RowDisplayHistory referenceCurie="AGRKB:B" />);
    api.get.mockResolvedValueOnce(historyFor('SGD'));
    fireEvent.click(screen.getByText('Show history'));
    expect(api.get).toHaveBeenLastCalledWith('/reference/AGRKB:B/history');

    await act(async () => { resolveA(historyFor('WB')); });
    expect(await screen.findByText(/SGD corpus:/)).toBeInTheDocument();
    expect(screen.queryByText(/WB corpus:/)).not.toBeInTheDocument();
  });

  test('a summary without added or last_updated still renders', async () => {
    api.get.mockResolvedValue({ data: {
      summary: { came_in: {}, corpus: [{ mod: 'WB', corpus: 'needs review' }], workflow: [] },
      events: [{ ...event({}), changes: undefined }],
    } });
    render(<RowDisplayHistory referenceCurie="AGRKB:C" />);
    fireEvent.click(screen.getByText('Show history'));
    expect(await screen.findByText(/WB corpus:/)).toBeInTheDocument();
  });
});
