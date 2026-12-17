import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { ScopeSwitchNotice, SCOPE_SWITCH_NOTICE_KEY } from '../SearchResults';

const renderWith = (fulltextInfo) => render(
  <Provider store={createStore(() => ({ search: { fulltextInfo } }))}>
    <ScopeSwitchNotice />
  </Provider>
);

const switched = { scope: 'fulltext', switched_from_scope: 'sentence', keywords: ['localization'] };

describe('ScopeSwitchNotice', () => {
  beforeEach(() => window.localStorage.clear());

  it('explains a sentence search run as a whole-paper search', () => {
    renderWith(switched);
    expect(screen.getByText('Switched to document search')).toBeInTheDocument();
    expect(screen.getByText('"localization"')).toBeInTheDocument();
  });

  it('stays hidden when the search was not switched', () => {
    renderWith({ scope: 'fulltext', keywords: ['localization'] });
    expect(screen.queryByText('Switched to document search')).not.toBeInTheDocument();
  });

  it('remembers "don\'t show this message in the future"', () => {
    renderWith(switched);
    fireEvent.click(screen.getByLabelText("Don't show this message in the future"));
    fireEvent.click(screen.getByText('OK'));
    expect(window.localStorage.getItem(SCOPE_SWITCH_NOTICE_KEY)).toBe('true');
  });

  it('is not shown once the user asked not to see it', () => {
    window.localStorage.setItem(SCOPE_SWITCH_NOTICE_KEY, 'true');
    renderWith(switched);
    expect(screen.queryByText('Switched to document search')).not.toBeInTheDocument();
  });

  it('closing without the checkbox does not hide it for later searches', () => {
    renderWith(switched);
    fireEvent.click(screen.getByText('OK'));
    expect(window.localStorage.getItem(SCOPE_SWITCH_NOTICE_KEY)).toBeNull();
  });
});
