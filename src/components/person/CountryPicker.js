import React, { useRef, useState } from 'react';
import { ClearButton, Typeahead } from 'react-bootstrap-typeahead';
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
 * string, or '' when cleared. It fires only for a picked country or the clear
 * button, never while typing: in single-select mode the typeahead drops the
 * selection (onChange([])) on the first keystroke, and the editors save every
 * onChange, so typing over a saved country would otherwise delete it on the
 * server. While typing, the old value is kept; leaving the field without picking
 * puts it back.
 */
export default function CountryPicker({ value, onChange, disabled, id = 'country-typeahead', size, placeholder = 'country' }) {
  const vocab = useVocabulary('country', { synonyms: true });
  const [text, setText] = useState('');
  const [editing, setEditing] = useState(false);
  const clearing = useRef(false);

  const term = value ? (vocab.terms || []).find((t) => String(t.value) === String(value)) : null;
  const selected = value && !editing
    ? [{ value, label: term ? `${term.label}${term.is_obsolete ? ' (obsolete)' : ''}` : vocab.labelFor(value) }]
    : [];
  const isDisabled = disabled || vocab.loading;

  const finish = (newValue) => {
    setEditing(false);
    setText('');
    onChange?.(newValue);
  };

  return (
    <Typeahead
      id={id}
      size={size}
      disabled={isDisabled}
      placeholder={vocab.loading ? 'loading countries…' : placeholder}
      labelKey="label"
      options={countryOptions(vocab.terms, text)}
      filterBy={() => true}
      maxResults={20}
      paginate={false}
      className={selected.length && !isDisabled ? 'has-aux' : undefined}
      selected={selected}
      onInputChange={setText}
      onChange={(sel) => {
        const o = sel && sel[0];
        if (o) {
          finish(String(o.value));
        } else if (clearing.current) {
          clearing.current = false;
          finish('');
        } else {
          // Typing over the saved country: edit locally, keep the typed text.
          setEditing(true);
        }
      }}
      onBlur={() => {
        if (editing) {
          setEditing(false);
          setText('');
        }
      }}
      renderMenuItemChildren={(o) => (
        <span>
          {o.label}
          {o.matchedSynonym ? <span className="text-muted"> ({o.matchedSynonym})</span> : null}
        </span>
      )}
    >
      {({ onClear }) => (selected.length && !isDisabled ? (
        <div className="rbt-aux">
          <ClearButton
            size={size}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              clearing.current = true;
              onClear();
            }}
          />
        </div>
      ) : null)}
    </Typeahead>
  );
}
