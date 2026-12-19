import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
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

describe('corresponding checkbox', () => {
  const renderRow = (draft, onChange = () => {}, disabled = false) => render(
    <BiblioPersonAuthorRow
      author={{ author_id: 1, author_order: 1, name: 'Ann Doe' }}
      draft={{ mode: 'none', fields: {}, ...draft }}
      staged={[]}
      errors={[]}
      matches={[]}
      matchState="done"
      matchesOpen={false}
      disabled={disabled}
      onToggleMatches={() => {}}
      onChange={onChange}
    />,
  );

  test('shows on a linked author too, and stages the change', () => {
    const onChange = jest.fn();
    renderRow({ isLinked: true, existingPersonCurie: CURIE, corresponding: false, correspondingStored: false }, onChange);
    expect(screen.queryByLabelText('create')).toBeNull();
    fireEvent.click(screen.getByLabelText('corresponding'));
    expect(onChange).toHaveBeenCalledWith({ corresponding: true });
  });

  test('reflects the draft, marks an unsaved change, and shows a failed save', () => {
    renderRow({ corresponding: true, correspondingStored: false, correspondingError: 'set corresponding author: nope' });
    const box = screen.getByLabelText('corresponding');
    expect(box).toBeChecked();
    expect(screen.getByTestId('corresponding-slot-1')).toHaveClass('updated');
    expect(screen.getByText(/set corresponding author: nope/)).toBeInTheDocument();
  });

  test('is disabled when the page is locked', () => {
    renderRow({ corresponding: true, correspondingStored: true }, () => {}, true);
    expect(screen.getByLabelText('corresponding')).toBeDisabled();
    expect(screen.getByTestId('corresponding-slot-1')).not.toHaveClass('updated');
  });
});

describe('institution choices when creating', () => {
  const staged = [
    { number: 1, institution: 'NTNU; Trondheim, Norway', raw: 'x' },
    { number: 2, institution: "St. Olav's Hospital; Trondheim, Norway", raw: 'y' },
  ];
  const renderRow = (draft, onChange = () => {}) => render(
    <BiblioPersonAuthorRow
      author={{ author_id: 6, author_order: 6, name: 'Lars Hagen' }}
      draft={{
        mode: 'create', fields: { display_name: '', first_name: '', middle_name: '', last_name: '', orcid: '', email: '' },
        instChoices: [], oldInstChoices: [], addressInst: null, ...draft,
      }}
      staged={staged}
      errors={[]}
      matches={[]}
      matchState="done"
      matchesOpen={false}
      disabled={false}
      onToggleMatches={() => {}}
      onChange={onChange}
    />,
  );

  test('shows each institution with current, old and address', () => {
    renderRow({ instChoices: [1, 2], addressInst: 2 });
    expect(screen.getByLabelText('current institution 1 for author 6')).toBeChecked();
    expect(screen.getByLabelText('current institution 2 for author 6')).toBeChecked();
    expect(screen.getByLabelText('old institution 1 for author 6')).not.toBeChecked();
    expect(screen.getByLabelText('address from institution 2 for author 6')).toBeChecked();
    expect(screen.getByLabelText('address from institution 1 for author 6')).not.toBeChecked();
  });

  test('ticking old moves it out of current, and the address only goes to a current one', () => {
    const onChange = jest.fn();
    renderRow({ instChoices: [1, 2], addressInst: 1 }, onChange);
    fireEvent.click(screen.getByLabelText('old institution 1 for author 6'));
    expect(onChange).toHaveBeenLastCalledWith({ instChoices: [2], oldInstChoices: [1], addressInst: 2 });
    fireEvent.click(screen.getByLabelText('address from institution 2 for author 6'));
    expect(onChange).toHaveBeenLastCalledWith({ addressInst: 2 });
  });

  test('the address cannot be put on an institution that is not current', () => {
    renderRow({ instChoices: [1], addressInst: 1 });
    expect(screen.getByLabelText('address from institution 2 for author 6')).toBeDisabled();
  });
});
