import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import BiblioPersonInstitutionStaging from './BiblioPersonInstitutionStaging';
import BiblioPersonStubs from './BiblioPersonStubs';
import { AUTHORS_HELP, STATUS_HELP, STATUS_TITLE, HelpButton } from './BiblioPersonHelp';

vi.mock('../person/LabCuriePicker', () => ({ default: () => null }));

describe('author-person help', () => {
  test('the Authors help explains where authors come from and that Commit saves', () => {
    render(<HelpButton label="How authors and suggestions work" overlay={AUTHORS_HELP} />);
    fireEvent.click(screen.getByRole('button', { name: 'How authors and suggestions work' }));
    expect(screen.getByText(/usually come from PubMed/)).toBeInTheDocument();
    expect(screen.getByText(/Nothing is saved until you press Commit/)).toBeInTheDocument();
  });

  test('the Authors help gives the real suggestion order and lists the badges', () => {
    render(<HelpButton label="How authors and suggestions work" overlay={AUTHORS_HELP} />);
    fireEvent.click(screen.getByRole('button', { name: 'How authors and suggestions work' }));
    expect(screen.getByText(/that the job refused/)).toBeInTheDocument();
    expect(screen.getByText(/then by first name: full, partial/)).toBeInTheDocument();
    expect(screen.getByText(/lineage with a co-author/)).toBeInTheDocument();
  });

  test('the workflow status help lives with the rest and says only this page changes it', () => {
    render(<HelpButton label="How the workflow status is set" overlay={STATUS_HELP} />);
    fireEvent.click(screen.getByRole('button', { name: 'How the workflow status is set' }));
    expect(screen.getByText(/Connections and the status are changed only on this page/)).toBeInTheDocument();
  });

  test('the workflow status hover text says choosing only stages the status', () => {
    expect(STATUS_TITLE).toMatch(/^Choosing a status stages it/);
  });

  test('the Institutions section has help saying no institution record is created', () => {
    render(<BiblioPersonInstitutionStaging staged={[]} onChange={() => {}} onAdd={() => {}} disabled={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Where institutions come from' }));
    expect(screen.getByText(/No institution record is created in ABC/)).toBeInTheDocument();
  });

  test('the not-an-author section has help saying how Commit joins them', () => {
    render(
      <BiblioPersonStubs
        stubs={[{ author_id: 9, person_id: 5, curie: 'AGRKB:103000000000001', name: 'Ann Doe' }]}
        availableAuthors={[]}
        assignments={{}}
        removals={new Set()}
        onAssign={() => {}}
        onToggleRemoval={() => {}}
        disabled={false}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'How people who are not authors work' }));
    expect(screen.getByText(/Pick which author each one is/)).toBeInTheDocument();
  });
});
