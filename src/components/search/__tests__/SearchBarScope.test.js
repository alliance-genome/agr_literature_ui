import React from 'react';
import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import SearchBar from '../SearchBar';
import { searchesAllFields, effectiveFulltextScope, toggleFulltextSource } from '../../../actions/searchActions';

const renderWith = (query_fields) => render(
  <Provider store={createStore(() => ({
    search: { searchLoading: false, searchQuery: '', query_fields, fulltextScope: 'sentence' },
  }))}>
    <SearchBar />
  </Provider>
);

describe('SearchBar full-text scope toggle', () => {
  it('is shown when all text fields are searched', () => {
    renderWith('All');
    expect(screen.getByTestId('fulltext-scope')).toBeInTheDocument();
  });

  it.each(['Title', 'Abstract', 'Author', 'ORCID', 'Keyword', 'Curie', 'Xref', 'Citation'])(
    'is hidden for the metadata-only field %s', (field) => {
      renderWith(field);
      expect(screen.queryByTestId('fulltext-scope')).not.toBeInTheDocument();
    });

  it('treats only "All" (or nothing) as all text fields', () => {
    expect(searchesAllFields('All')).toBe(true);
    expect(searchesAllFields(undefined)).toBe(true);
    expect(searchesAllFields('Title')).toBe(false);
  });
});

describe('Full text field', () => {
  it('shows the scope toggle with Metadata disabled and Full text chosen', () => {
    render(
      <Provider store={createStore(() => ({
        search: { searchLoading: false, searchQuery: '', query_fields: 'Fulltext', fulltextScope: 'metadata' },
      }))}>
        <SearchBar />
      </Provider>
    );
    expect(screen.getByTestId('fulltext-scope')).toBeInTheDocument();
    expect(screen.getByLabelText('Metadata')).toBeDisabled();
    expect(screen.getByLabelText('Full text')).toBeChecked();
    expect(screen.getByLabelText('Sentence')).not.toBeDisabled();
  });

  it('never sends the metadata scope', () => {
    expect(effectiveFulltextScope('Fulltext', 'metadata')).toBe('fulltext');
    expect(effectiveFulltextScope('Fulltext', 'sentence')).toBe('sentence');
    expect(effectiveFulltextScope('Title', 'sentence')).toBe('metadata');
    expect(effectiveFulltextScope('All', 'sentence')).toBe('sentence');
  });
});

describe('Main text / supplements choice', () => {
  const renderScope = (fulltextScope, fulltextSources) => render(
    <Provider store={createStore(() => ({
      search: { searchLoading: false, searchQuery: '', query_fields: 'All', fulltextScope, fulltextSources },
    }))}>
      <SearchBar />
    </Provider>
  );

  it('is shown for the full-text scopes only', () => {
    renderScope('metadata', ['main', 'supplement']);
    expect(screen.queryByTestId('fulltext-sources')).not.toBeInTheDocument();
  });

  it('keeps the last selected source checked and disabled', () => {
    renderScope('sentence', ['supplement']);
    expect(screen.getByLabelText('Supplements')).toBeChecked();
    expect(screen.getByLabelText('Supplements')).toBeDisabled();
    expect(screen.getByLabelText('Main text')).not.toBeChecked();
  });

  it('toggles sources but never removes the last one', () => {
    expect(toggleFulltextSource(['main', 'supplement'], 'main')).toEqual(['supplement']);
    expect(toggleFulltextSource(['supplement'], 'supplement')).toEqual(['supplement']);
    expect(toggleFulltextSource(['supplement'], 'main')).toEqual(['main', 'supplement']);
    expect(toggleFulltextSource(undefined, 'main')).toEqual(['supplement']);
  });
});
