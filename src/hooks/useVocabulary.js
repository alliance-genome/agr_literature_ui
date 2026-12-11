import { useEffect, useState } from 'react';
import { api } from '../api';

// Controlled-vocabulary fetch for the API's source-opaque /vocabulary/{name}
// endpoint. Response is [{ value, label, is_obsolete }] (value = term id for
// table-backed vocabs, or the string itself for static Literal vocabs).

const cache = new Map(); // name -> Promise<term[]>
export const __clearVocabCache = () => cache.clear();

// Cached fetch (one request per vocabulary name per session; the lists are stable).
// `synonyms` asks for each term's synonyms too (?include_synonyms=true), for matching
// free text such as "USA" to its term; it is cached separately.
export function loadVocabulary(name, synonyms = false) {
  const key = synonyms ? `${name}?synonyms` : name;
  if (!cache.has(key)) {
    const url = synonyms ? `/vocabulary/${name}?include_synonyms=true` : `/vocabulary/${name}`;
    const promise = api.get(url).then((r) => r.data);
    // Don't cache a rejection — drop it so a transient failure retries on next mount
    // instead of permanently emptying the dropdown for the session.
    promise.catch(() => cache.delete(key));
    cache.set(key, promise);
  }
  return cache.get(key);
}

// Pure: derive dropdown options (obsolete filtered out) + a label resolver that
// still resolves obsolete/unknown values (so a record holding a now-obsolete term
// still renders).
export function deriveVocabulary(terms) {
  const list = terms || [];
  const options = list
    .filter((t) => !t.is_obsolete)
    .map((t) => ({ value: t.value, label: t.label }));
  const labelFor = (value) => {
    const hit = list.find((t) => String(t.value) === String(value));
    return hit ? hit.label : value == null ? '' : String(value);
  };
  return { options, labelFor };
}

export function useVocabulary(name, { synonyms = false } = {}) {
  const [terms, setTerms] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let live = true;
    loadVocabulary(name, synonyms)
      .then((t) => live && setTerms(t))
      .catch((e) => live && setError(e));
    return () => {
      live = false;
    };
  }, [name, synonyms]);

  const { options, labelFor } = deriveVocabulary(terms);
  return { options, labelFor, terms, loading: terms === null && !error, error };
}
