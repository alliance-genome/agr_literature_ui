import React, { useEffect, useState } from 'react';
import { Form } from 'react-bootstrap';
import { fetchDataContextData } from '../../../actions/biblioActions';

// SCRUM-6815. The data context pulldown of the grid's assessment modals (the
// single-cell CellValidationStrip and the BulkValidationModal). The modal
// defaults it to the MOD's curator default (curatorValidationDataContext:
// ATP:0000406 for WB, ATP:0000405 otherwise) and hides it for FB
// (hidesDataContextPulldown), as the TET editor does.
//
// The options come from the ontology, as in TopicEntityCreate. Every grid cell
// has its own strip, so the request is made once per page and shared.
let optionsPromise = null;

export const loadDataContextOptions = () => {
  if (!optionsPromise) {
    optionsPromise = fetchDataContextData().catch(() => {
      optionsPromise = null;
      return [];
    });
  }
  return optionsPromise;
};

// For tests: forget the shared options.
export const resetDataContextOptions = () => {
  optionsPromise = null;
};

export default function DataContextSelect({ id, value, onChange, disabled }) {
  const [options, setOptions] = useState([]);

  useEffect(() => {
    let active = true;
    loadDataContextOptions().then((data) => {
      if (active) setOptions(Array.isArray(data) ? data : []);
    });
    return () => {
      active = false;
    };
  }, []);

  // Until the options arrive, and should the default ever be missing from them,
  // the value is still shown, so the select never displays a term other than the
  // one that will be sent.
  const valueOffered = !value || options.some((o) => o.curie === value);

  return (
    <Form.Group className="mb-3">
      <Form.Label htmlFor={id}>Data context</Form.Label>
      <Form.Control
        as="select"
        id={id}
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
      >
        {!valueOffered && <option value={value}>{value}</option>}
        {options.map((o) => (
          <option key={o.curie} value={o.curie}>
            {o.name} ({o.curie})
          </option>
        ))}
      </Form.Control>
    </Form.Group>
  );
}
