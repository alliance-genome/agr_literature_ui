// The country of a person or laboratory is a "country" vocabulary term (SCRUM-6260):
// the API returns it as {value, label, is_obsolete} (or null) and takes the term id.

// The term id of a stored country, as a STRING for <select> values and saved-value
// comparisons ('' for none); bodies send countryPayload() instead.
export const countryValue = (c) => {
  const v = c && typeof c === 'object' ? c.value : c;
  return v == null || v === '' ? '' : String(v);
};

// What a PATCH/POST body carries: the term id as a number, or null to clear it.
export const countryPayload = (value) => (value === '' || value == null ? null : Number(value));

// How a stored country reads: its name, marked when the term has gone obsolete.
export const countryLabel = (c) => {
  if (!c || typeof c !== 'object') return c || '';
  return c.is_obsolete ? `${c.label} (obsolete)` : c.label;
};

// Names compare without accents, case or punctuation, as the API does (fold):
// "Turkiye", "TÜRKIYE" and "Türkiye" are one name, "U.S.A." is "u s a".
export const foldName = (s) => String(s || '')
  .normalize('NFKD')
  .replace(/[̀-ͯ]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

// The term id (string) whose name or synonym is `text`, or '' when none is. Terms come
// from the vocabulary fetched with synonyms. Obsolete terms are not matched: a parsed
// "Korea" is left for the curator to choose, not set to a term that can't be saved.
export const matchCountry = (terms, text) => {
  const want = foldName(text).replace(/^the /, ''); // "The Netherlands"
  if (!want) return '';
  const live = (terms || []).filter((t) => !t.is_obsolete);
  const hit = live.find((t) => foldName(t.label) === want)
    || live.find((t) => (t.synonyms || []).some((s) => foldName(s) === want));
  return hit ? String(hit.value) : '';
};

// How well a term answers typed text, for the country autocomplete: a smaller rank
// is a better match, null is no match. Names come before synonyms, whole before start
// before a word's start before anywhere, so "us" offers USA (synonym US) before
// Australia, and "korea" offers South Korea and North Korea.
// Returns { rank, synonym } -- the synonym that matched, when it was not the name.
export const countryMatch = (term, text) => {
  const want = foldName(text);
  if (!want) return { rank: 9, synonym: null };
  const tests = [
    (n) => n === want,
    (n) => n.startsWith(want),
    (n) => n.split(' ').some((w) => w.startsWith(want)),
    (n) => n.includes(want),
  ];
  const name = foldName(term.label);
  const synonyms = (term.synonyms || []).map((s) => [s, foldName(s)]);
  for (let i = 0; i < tests.length; i += 1) {
    if (tests[i](name)) return { rank: i * 2, synonym: null };
    const hit = synonyms.find(([, folded]) => tests[i](folded));
    if (hit) return { rank: i * 2 + 1, synonym: hit[0] };
  }
  return null;
};

// The current (non-obsolete) terms answering `text`, best first, each with the
// synonym that matched (for showing "Türkiye (Turkey)").
export const countryOptions = (terms, text) => (terms || [])
  .filter((t) => !t.is_obsolete)
  .map((t) => ({ term: t, match: countryMatch(t, text) }))
  .filter(({ match }) => match)
  .sort((a, b) => a.match.rank - b.match.rank || a.term.label.localeCompare(b.term.label))
  .map(({ term, match }) => ({ ...term, matchedSynonym: match.synonym }));
