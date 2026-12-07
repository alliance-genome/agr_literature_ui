import { api } from '../api';
import { mergeTransferData } from './mergeActions';

jest.mock('../api', () => ({ api: { request: jest.fn() } }));

// SCRUM-7076: the merge page's transfer requests each also update the references they touch;
// sent in parallel, two of them can deadlock in the database and leave the merge half-done.
describe('mergeTransferData', () => {
  let pending;
  let consoleErrorSpy;

  beforeEach(() => {
    jest.useFakeTimers();
    api.request.mockReset();
    pending = [];
    api.request.mockImplementation(({ url }) => new Promise((resolve, reject) => {
      pending.push({ url, resolve, reject });
    }));
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
    consoleErrorSpy.mockRestore();
    jest.useRealTimers();
  });

  const settle = async () => { for (let i = 0; i < 5; i++) { await Promise.resolve(); } };

  // the shape Merge.js builds: [accessToken, mergeType, subPath, payload, method, index, field, subField]
  const transfer = (subPath, method = 'PATCH') => ['token', 'mergeData', subPath, { reference_curie: 'AGRKB:R1' }, method, 0, null, null];

  const forApiArray = () => [
    transfer('cross_reference/1'),
    transfer('reference/referencefile/2'),
    transfer('workflow_tag/merge/AGRKB:R1', 'POST'),
  ];

  const answerAll = async (dispatch, answer) => {
    const done = mergeTransferData(forApiArray(), 'AGRKB:R1', null, 0)(dispatch);
    for (let i = 0; i < 3; i++) {
      await settle();
      expect(pending).toHaveLength(i + 1);
      answer(pending[i], i);
    }
    await done;
    jest.runAllTimers();
  };

  test('sends the requests in order, each only after the previous one is answered', async () => {
    const dispatch = jest.fn((action) => (typeof action === 'function' ? action(dispatch) : action));
    await answerAll(dispatch, (request) => request.resolve({ status: 200, data: {} }));
    expect(pending.map((request) => request.url))
      .toEqual(['/cross_reference/1', '/reference/referencefile/2', '/workflow_tag/merge/AGRKB:R1']);
    const reports = dispatch.mock.calls.map(([action]) => action)
      .filter((action) => action.type === 'MERGE_BUTTON_API_DISPATCH');
    // one report per request, all counted against the transfer spinner
    expect(reports).toHaveLength(3);
    reports.forEach((action) => {
      expect(action.payload.mergeType).toBe('mergeData');
      expect(action.payload.responseMessage).toBe('update success');
    });
  });

  test('a failed request is reported and the rest are still sent', async () => {
    const dispatch = jest.fn((action) => (typeof action === 'function' ? action(dispatch) : action));
    await answerAll(dispatch, (request, i) => {
      if (i === 0) {
        const error = new Error('Request failed with status code 500');
        error.response = { data: { detail: 'deadlock detected' } };
        request.reject(error);
      } else {
        request.resolve({ status: 200, data: {} });
      }
    });
    expect(pending).toHaveLength(3);
    const messages = dispatch.mock.calls.map(([action]) => action)
      .filter((action) => action.type === 'MERGE_BUTTON_API_DISPATCH')
      .map((action) => action.payload.responseMessage);
    expect(messages).toEqual(['deadlock detected', 'update success', 'update success']);
  });

  test('the author phase starts only after the last transfer is answered', async () => {
    const dispatch = jest.fn((action) => (typeof action === 'function' ? action(dispatch) : action));
    const plan = {
      deletes: [{ author_id: 'A2' }],
      parkOrdering: null,
      reparents: [],
      finalOrdering: [],
      needsFlatten: false,
    };
    const done = mergeTransferData([transfer('cross_reference/1')], 'AGRKB:R1', plan, 1)(dispatch);
    await settle();
    expect(pending.map((request) => request.url)).toEqual(['/cross_reference/1']);
    pending[0].resolve({ status: 200, data: {} });
    await settle();
    expect(pending.map((request) => request.url)).toEqual(['/cross_reference/1', '/author/A2']);
    pending[1].resolve({ status: 204, data: null });
    await done;
  });
});
