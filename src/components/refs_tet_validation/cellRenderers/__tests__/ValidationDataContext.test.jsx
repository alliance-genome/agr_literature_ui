import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import CellValidationStrip from '../CellValidationStrip';
import BulkValidationModal from '../BulkValidationModal';
import { resetDataContextOptions } from '../DataContextSelect';
import { api } from '../../../../api';

// SCRUM-6815: the grid's assessment modals let the curator pick the data context,
// defaulting to the MOD's curator default (ATP:0000406 for WB), hidden for FB.
// The store's objects are stable, as in redux: BulkValidationModal's reset
// effect depends on them and would re-run on every render otherwise.
let mockMod = 'WB';
const mockBiblio = { topicEntitySourceId: 7, modToTaxon: {}, curieToNameTaxon: {} };
vi.mock('react-redux', () => ({
  useSelector: (selector) =>
    selector({
      biblio: mockBiblio,
      isLogged: { uid: 'u1', email: 'c@example.org', cognitoMod: mockMod, testerMod: 'No' },
    }),
}));
vi.mock('../SpeciesPicker', () => ({ default: () => <div data-testid="species" /> }));
vi.mock('../../../../api', () => ({ api: { post: vi.fn() } }));
vi.mock('../../../../actions/biblioActions', () => ({
  // a plain function: CRA's resetMocks clears vi.fn implementations
  fetchDataContextData: () => Promise.resolve([
    { curie: 'ATP:0000405', name: 'experimental data' },
    { curie: 'ATP:0000406', name: 'experimentally studied data' },
    { curie: 'ATP:0000409', name: 'supporting experimental data' },
  ]),
}));

beforeEach(() => {
  mockMod = 'WB';
  resetDataContextOptions();
  api.post.mockReset();
  api.post.mockResolvedValue({ status: 200, data: {} });
});

const openStrip = () => {
  render(<CellValidationStrip referenceCurie="AGRKB:1" topicCurie="ATP:0000005" cellTets={[]} />);
  fireEvent.click(screen.getByLabelText('positive (topic present)'));
};

describe('CellValidationStrip data context (SCRUM-6815)', () => {
  test('defaults to ATP:0000406 for WB and sends the picked term', async () => {
    openStrip();
    const select = screen.getByLabelText('Data context');
    expect(select.value).toBe('ATP:0000406');
    await screen.findByText('supporting experimental data (ATP:0000409)');
    fireEvent.change(select, { target: { value: 'ATP:0000409' } });
    fireEvent.click(screen.getByText('Confirm positive'));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(api.post.mock.calls[0][0]).toBe('/topic_entity_tag/validate');
    expect(api.post.mock.calls[0][1].data_context).toBe('ATP:0000409');
  });

  test("starts from the curator's own verdict's term", () => {
    render(<CellValidationStrip referenceCurie="AGRKB:1" topicCurie="ATP:0000005"
                                cellTets={[{ created_by: 'u1', negated: false, entity: null,
                                             data_context: 'ATP:0000409' }]} />);
    fireEvent.click(screen.getByLabelText('negative (topic not present)'));
    expect(screen.getByLabelText('Data context').value).toBe('ATP:0000409');
  });

  test("falls back to the MOD default when the verdict's term is no longer offered", async () => {
    render(<CellValidationStrip referenceCurie="AGRKB:1" topicCurie="ATP:0000005"
                                cellTets={[{ created_by: 'u1', negated: false, entity: null,
                                             data_context: 'ATP:0000325' }]} />);
    fireEvent.click(screen.getByLabelText('negative (topic not present)'));
    await waitFor(() => expect(screen.getByLabelText('Data context').value).toBe('ATP:0000406'));
  });

  test('defaults to ATP:0000405 for other MODs', () => {
    mockMod = 'ZFIN';
    openStrip();
    expect(screen.getByLabelText('Data context').value).toBe('ATP:0000405');
  });

  test('FB sees no pulldown and leaves the term to the server', async () => {
    mockMod = 'FB';
    openStrip();
    expect(screen.queryByLabelText('Data context')).toBeNull();
    fireEvent.click(screen.getByText('Confirm positive'));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(api.post.mock.calls[0][1]).not.toHaveProperty('data_context');
  });
});

describe('BulkValidationModal data context (SCRUM-6815)', () => {
  const renderBulk = () => render(
    <BulkValidationModal show kind="positive" topicCurie="ATP:0000005" onHide={() => {}}
                         references={[{ curie: 'AGRKB:1' }, { curie: 'AGRKB:2' }]} />);

  test('applies the picked term to every tag', async () => {
    renderBulk();
    const select = screen.getByLabelText('Data context');
    expect(select.value).toBe('ATP:0000406');
    await screen.findByText('experimental data (ATP:0000405)');
    fireEvent.change(select, { target: { value: 'ATP:0000405' } });
    fireEvent.click(screen.getByText(/Assess 2 references/));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));
    api.post.mock.calls.forEach(([url, payload]) => {
      expect(url).toBe('/topic_entity_tag/');
      expect(payload.data_context).toBe('ATP:0000405');
    });
  });

  test('FB always sends its default', async () => {
    mockMod = 'FB';
    renderBulk();
    expect(screen.queryByLabelText('Data context')).toBeNull();
    fireEvent.click(screen.getByText(/Assess 2 references/));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));
    expect(api.post.mock.calls[0][1].data_context).toBe('ATP:0000405');
  });
});
