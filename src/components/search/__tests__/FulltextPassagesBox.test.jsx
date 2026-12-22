import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { Provider } from 'react-redux';
import { createStore, applyMiddleware } from 'redux';
import { thunk } from 'redux-thunk';
import { FulltextPassagesBox } from '../SearchResults';
import * as biblioActions from '../../../actions/biblioActions';

const reference = {
  fulltext_sentence_count: 3,
  fulltext_passages: [
    { text: 'the <em>localization</em> of X', source: 'main',
      file: { display_name: 'Smith2020_main', file_class: 'converted_merged_main', referencefile_id: 11,
              source: { display_name: 'Smith2020', file_extension: 'pdf', file_class: 'main', referencefile_id: 7 } } },
    { text: 'supp <em>localization</em>', source: 'supplement' },
  ],
};

describe('FulltextPassagesBox', () => {
  it('labels the section and links each file to its download', () => {
    const spy = vi.spyOn(biblioActions, 'downloadReferencefile').mockReturnValue({ type: 'NOOP' });
    render(<Provider store={createStore(s => s || {}, applyMiddleware(thunk))}><FulltextPassagesBox reference={reference} /></Provider>);
    expect(screen.getByText('Matching fulltext sentences (3):')).toHaveClass('search-match-label');
    // the original's name, then one link per format
    expect(screen.getByTestId('fulltext-passage-file-name')).toHaveTextContent(/^Smith2020$/);
    fireEvent.click(screen.getByText('md'));
    expect(spy).toHaveBeenCalledWith(11, 'Smith2020_main.md');
    fireEvent.click(screen.getByText('pdf'));
    expect(spy).toHaveBeenCalledWith(7, 'Smith2020.pdf');
    // a passage without a file has no link
    expect(screen.getAllByTestId('fulltext-passage-file-download')).toHaveLength(1);
    spy.mockRestore();
  });

  it('shows the whole of a cut sentence on request', () => {
    const cut = { fulltext_sentence_count: 1, fulltext_passages: [
      { text: '\u2026 the <em>localization</em> \u2026', full_text: 'HSP-4 binds; long legend; the <em>localization</em> here',
        source: 'main' }] };
    render(<Provider store={createStore(s => s || {}, applyMiddleware(thunk))}><FulltextPassagesBox reference={cut} /></Provider>);
    expect(screen.queryByText(/HSP-4 binds/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('show whole sentence'));
    expect(screen.getByText(/HSP-4 binds/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('show less'));
    expect(screen.queryByText(/HSP-4 binds/)).not.toBeInTheDocument();
  });
});
