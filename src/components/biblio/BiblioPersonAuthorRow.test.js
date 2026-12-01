import React from 'react';
import { render, screen } from '@testing-library/react';
import BiblioPersonAuthorRow, { ComparePanel } from './BiblioPersonAuthorRow';

const CURIE = 'AGRKB:103000000008279';

const expectNewTabLink = (name, href) => {
  const link = screen.getByRole('link', { name });
  expect(link).toHaveAttribute('href', href);
  expect(link).toHaveAttribute('target', '_blank');
  expect(link).toHaveAttribute('rel', 'noopener noreferrer');
};

describe('ComparePanel', () => {
  test('links the stored person curie to their Person page in a new tab', () => {
    render(<ComparePanel person={{ curie: CURIE, display_name: 'Ann Doe' }} fields={{}} />);
    expectNewTabLink(CURIE, '/person?personCurie=AGRKB%3A103000000008279');
  });

  test('links the ORCID from the paper and the stored ORCID to orcid.org', () => {
    const person = {
      curie: CURIE,
      cross_references: [{ curie: 'ORCID:0000-0002-1111-2222' }],
    };
    render(<ComparePanel person={person} fields={{ orcid: '0000-0003-3333-4444' }} />);
    expectNewTabLink('ORCID:0000-0003-3333-4444', 'https://orcid.org/0000-0003-3333-4444');
    expectNewTabLink('ORCID:0000-0002-1111-2222', 'https://orcid.org/0000-0002-1111-2222');
  });
});

describe('BiblioPersonAuthorRow', () => {
  test('links the confirmed person curie to their Person page in a new tab', () => {
    render(
      <BiblioPersonAuthorRow
        author={{ author_id: 1, author_order: 1, name: 'Ann Doe' }}
        draft={{ mode: 'link', selectedPerson: { curie: CURIE, name: 'Ann Doe' }, fields: {} }}
        staged={[]}
        errors={[]}
        matches={[]}
        matchState="done"
        matchesOpen={false}
        disabled={false}
        onToggleMatches={() => {}}
        onChange={() => {}}
      />,
    );
    expectNewTabLink(CURIE, '/person?personCurie=AGRKB%3A103000000008279');
  });
});
