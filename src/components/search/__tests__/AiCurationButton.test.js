import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import AiCurationButton, { aiCurationUrl } from '../AiCurationButton';
import { api } from '../../../api';

// SCRUM-6211: open a search result in the AI Curation Assistant, starting the
// text conversion, and confirm first when the paper has no main PDF.

const CURIE = 'AGRKB:101000001310396';

const mockState = {
  search: { curiePDFIDsMap: {} },
  isLogged: { isSignedIn: true, cognitoObserver: false },
};

jest.mock('react-redux', () => ({
  useSelector: (fn) => fn(mockState),
}));

jest.mock('../../../api', () => ({ api: { get: jest.fn() } }));

beforeEach(() => {
  mockState.search = { curiePDFIDsMap: {} };
  mockState.isLogged = { isSignedIn: true, cognitoObserver: false };
  api.get.mockReset();
  api.get.mockResolvedValue({ data: {} });
  window.open = jest.fn();
});

const clickButton = () => fireEvent.click(screen.getByLabelText('Open in the AI Curation Assistant'));

test('the deep link carries the AGRKB curie', () => {
  expect(aiCurationUrl(CURIE)).toBe('https://ai-curation.alliancegenome.org/open?reference=AGRKB%3A101000001310396');
});

test('with a main PDF it opens the assistant and requests conversion', () => {
  mockState.search = { curiePDFIDsMap: { [CURIE]: 42 } };
  render(<AiCurationButton curie={CURIE} />);
  clickButton();
  expect(window.open).toHaveBeenCalledWith(aiCurationUrl(CURIE), '_blank', 'noopener,noreferrer');
  expect(api.get).toHaveBeenCalledWith(`/reference/referencefile/conversion_request/${encodeURIComponent(CURIE)}`);
  expect(screen.queryByText('No main PDF')).not.toBeInTheDocument();
});

test('without a main PDF it asks first and opens only on Yes', () => {
  render(<AiCurationButton curie={CURIE} variant="grid" />);
  clickButton();
  expect(screen.getByText('No main PDF')).toBeInTheDocument();
  expect(window.open).not.toHaveBeenCalled();

  fireEvent.click(screen.getByText('Yes'));
  expect(window.open).toHaveBeenCalledWith(aiCurationUrl(CURIE), '_blank', 'noopener,noreferrer');
  expect(api.get).toHaveBeenCalledTimes(1);
});

test('without a main PDF, No opens nothing', () => {
  render(<AiCurationButton curie={CURIE} />);
  clickButton();
  fireEvent.click(screen.getByText('No'));
  expect(window.open).not.toHaveBeenCalled();
  expect(api.get).not.toHaveBeenCalled();
});

test('hidden from signed-out users and observers', () => {
  mockState.isLogged = { isSignedIn: false, cognitoObserver: false };
  const { unmount } = render(<AiCurationButton curie={CURIE} />);
  expect(screen.queryByLabelText('Open in the AI Curation Assistant')).not.toBeInTheDocument();
  unmount();
  mockState.isLogged = { isSignedIn: true, cognitoObserver: true };
  render(<AiCurationButton curie={CURIE} />);
  expect(screen.queryByLabelText('Open in the AI Curation Assistant')).not.toBeInTheDocument();
});
