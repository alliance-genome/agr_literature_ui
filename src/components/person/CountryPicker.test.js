import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import CountryPicker from './CountryPicker';

const terms = [
  { value: 102, label: 'United Kingdom', is_obsolete: false, synonyms: ['UK', 'England'] },
  { value: 130, label: 'India', is_obsolete: false, synonyms: ['IN', 'IND'] },
  { value: 233, label: 'United States of America', is_obsolete: false, synonyms: ['USA', 'US'] },
];

jest.mock('../../hooks/useVocabulary', () => ({
  useVocabulary: () => ({
    terms,
    loading: false,
    error: null,
    options: [],
    labelFor: (v) => String(v),
  }),
}));

// Mirrors the editors: every onChange is saved.
function Harness({ initial, onSave }) {
  const [value, setValue] = useState(initial);
  return (
    <CountryPicker
      id="country"
      value={value}
      onChange={(v) => { setValue(v); onSave(v); }}
    />
  );
}

const input = () => screen.getByRole('combobox');

describe('CountryPicker', () => {
  it('does not save while typing over a saved country, and keeps the typed text', () => {
    const onSave = jest.fn();
    render(<Harness initial="102" onSave={onSave} />);
    expect(input().value).toBe('United Kingdom');
    fireEvent.change(input(), { target: { value: 'I' } });
    expect(onSave).not.toHaveBeenCalled();
    expect(input().value).toBe('I');
    // The first letter filters: India first, not the alphabetical start of the list.
    expect(screen.getAllByRole('option')[0].textContent).toContain('India');
  });

  it('saves the picked country once', () => {
    const onSave = jest.fn();
    render(<Harness initial="102" onSave={onSave} />);
    fireEvent.change(input(), { target: { value: 'usa' } });
    fireEvent.click(screen.getByText('United States of America'));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith('233');
    expect(input().value).toBe('United States of America');
  });

  it('puts the saved country back when leaving without picking', () => {
    const onSave = jest.fn();
    render(<Harness initial="102" onSave={onSave} />);
    fireEvent.change(input(), { target: { value: 'Ind' } });
    fireEvent.blur(input());
    expect(onSave).not.toHaveBeenCalled();
    expect(input().value).toBe('United Kingdom');
  });

  it('saves a clear only from the clear button', () => {
    const onSave = jest.fn();
    render(<Harness initial="102" onSave={onSave} />);
    fireEvent.click(screen.getByRole('button', { name: /clear/i }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith('');
    expect(input().value).toBe('');
  });

  it('picks from an empty field', () => {
    const onSave = jest.fn();
    render(<Harness initial="" onSave={onSave} />);
    fireEvent.change(input(), { target: { value: 'england' } });
    expect(screen.getByText('(England)')).toBeTruthy();
    fireEvent.click(screen.getByText('United Kingdom'));
    expect(onSave).toHaveBeenCalledWith('102');
  });
});
