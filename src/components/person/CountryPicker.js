import React, { useState } from 'react';
import { Typeahead } from 'react-bootstrap-typeahead';
import 'react-bootstrap-typeahead/css/Typeahead.css';

import { useVocabulary } from '../../hooks/useVocabulary';
import { countryOptions } from '../../utils/countryTerm';

/**
 * Country autocomplete (SCRUM-6260) over the "country" vocabulary's names and
 * synonyms: "usa", "turkey", "england", "cote d" all find their country, accents
 * and case ignored. The list (with synonyms) is fetched once per session and
 * matched here, so there is no request per keystroke. Obsolete terms are not offered;
 * a record that holds one still shows it, marked "(obsolete)".
 *
 * `value` is the term id as a string ('' for none); `onChange` gets the new id
 * string, or '' when cleared.
 */
export default function CountryPicker({ value, onChange, disabled, id = 'country-typeahead', size, placeholder = 'country' }) {
  const vocab = useVocabulary('country', { synonyms: true });
  const [text, setText] = useState('');

  const term = value ? (vocab.terms || []).find((t) => String(t.value) === String(value)) : null;
  const selected = value
    ? [{ value, label: term ? `${term.label}${term.is_obsolete ? ' (obsolete)' : ''}` : vocab.labelFor(value) }]
    : [];

  return (
    <Typeahead
      id={id}
      size={size}
      disabled={disabled || vocab.loading}
      placeholder={vocab.loading ? 'loading countries…' : placeholder}
      labelKey="label"
      options={countryOptions(vocab.terms, text)}
      filterBy={() => true}
      maxResults={20}
      paginate={false}
      clearButton
      selected={selected}
      onInputChange={setText}
      onChange={(sel) => {
        setText('');
        const o = sel && sel[0];
        onChange?.(o ? String(o.value) : '');
      }}
      renderMenuItemChildren={(o) => (
        <span>
          {o.label}
          {o.matchedSynonym ? <span className="text-muted"> ({o.matchedSynonym})</span> : null}
        </span>
      )}
    />
  );
}
