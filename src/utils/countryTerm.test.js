import {
  countryValue, countryPayload, countryLabel, foldName, matchCountry, countryOptions,
} from './countryTerm';

const TERMS = [
  { value: 1, label: 'United States of America', is_obsolete: false, synonyms: ['US', 'USA', 'United States'] },
  { value: 2, label: 'Türkiye', is_obsolete: false, synonyms: ['TR', 'Turkey', 'Turkiye'] },
  { value: 3, label: "Côte d'Ivoire", is_obsolete: false, synonyms: ['CI'] },
  { value: 4, label: 'Korea', is_obsolete: true, synonyms: [] },
  { value: 5, label: 'United Kingdom', is_obsolete: false, synonyms: ['UK', 'England', 'Scotland'] },
];

describe('countryTerm', () => {
  test('value, payload and label of a stored country', () => {
    expect(countryValue({ value: 2, label: 'Türkiye', is_obsolete: false })).toBe('2');
    expect(countryValue(null)).toBe('');
    expect(countryPayload('2')).toBe(2);
    expect(countryPayload('')).toBe(null);
    expect(countryLabel({ value: 2, label: 'Türkiye', is_obsolete: false })).toBe('Türkiye');
    expect(countryLabel({ value: 4, label: 'Korea', is_obsolete: true })).toBe('Korea (obsolete)');
    expect(countryLabel(null)).toBe('');
  });

  test('folds accents, case and punctuation', () => {
    expect(foldName('Türkiye')).toBe('turkiye');
    expect(foldName("Côte d'Ivoire")).toBe('cote d ivoire');
    expect(foldName(' U.S.A. ')).toBe('u s a');
  });

  test('matches names and synonyms, never an obsolete term', () => {
    expect(matchCountry(TERMS, 'USA')).toBe('1');
    expect(matchCountry(TERMS, 'turkey')).toBe('2');
    expect(matchCountry(TERMS, 'TURKIYE')).toBe('2');
    expect(matchCountry(TERMS, "Cote d'Ivoire")).toBe('3');
    expect(matchCountry(TERMS, 'England')).toBe('5');
    expect(matchCountry(TERMS, 'The United Kingdom')).toBe('5');
    expect(matchCountry(TERMS, 'Korea')).toBe('');
    expect(matchCountry(TERMS, 'Atlantis')).toBe('');
    expect(matchCountry(TERMS, '')).toBe('');
    expect(matchCountry(null, 'USA')).toBe('');
  });

  test('autocomplete ranks names before synonyms, start before anywhere', () => {
    const more = [...TERMS,
      { value: 6, label: 'Australia', is_obsolete: false, synonyms: ['AU'] },
      { value: 7, label: 'South Korea', is_obsolete: false, synonyms: ['KR'] },
      { value: 8, label: 'North Korea', is_obsolete: false, synonyms: ['KP'] }];
    const labels = (q) => countryOptions(more, q).map((o) => o.label);
    expect(labels('us')[0]).toBe('United States of America');
    expect(labels('us')).toContain('Australia');
    expect(countryOptions(more, 'turkey')[0]).toMatchObject({ label: 'Türkiye', matchedSynonym: 'Turkey' });
    expect(countryOptions(more, 'turk')[0]).toMatchObject({ label: 'Türkiye', matchedSynonym: null });
    expect(labels('cote')).toEqual(["Côte d'Ivoire"]);
    expect(labels('england')).toEqual(['United Kingdom']);
    expect(labels('korea')).toEqual(['North Korea', 'South Korea']); // obsolete Korea not offered
    expect(labels('')).toHaveLength(7);
  });
});
