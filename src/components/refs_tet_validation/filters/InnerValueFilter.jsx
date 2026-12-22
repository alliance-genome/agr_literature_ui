import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useGridFilterDisplay } from 'ag-grid-react';
import { innerColumnPassesFilter } from '../helpers/innerColumnUtils';

/** Whether a row passes, from the applied model and the column's filterParams.
 *  The topic's tags are read from the row by the column's field. */
export function innerValuePasses(model, data, field, filterParams, fallbackValue) {
  const cellValue = field && data ? data[field] : fallbackValue;
  return innerColumnPassesFilter(
    filterParams?.innerFieldType,
    cellValue,
    model,
    filterParams?.sourceFilterModel
  );
}

export const InnerValueFilterDisplay = ({
  model: rawModel,
  onModelChange,
  availableValues = [],
  filterLabel = 'Filter',
  // Display-only map raw filter value -> label. The checkbox values (and hence
  // the persisted filter model) stay the raw values.
  valueLabels,
  innerFieldType,
}) => {
  const model = Array.isArray(rawModel) ? rawModel : null;
  const [closeFilter, setCloseFilter] = useState();
  const [unappliedModel, setUnappliedModel] = useState(model);

  const optionValues = useMemo(() => {
    const merged = [
      ...availableValues,
      ...(Array.isArray(unappliedModel) ? unappliedModel : []),
    ];
    return Array.from(new Set(merged));
  }, [availableValues, unappliedModel]);

  const effectiveSelected = useMemo(() => {
    if (unappliedModel === null) return new Set(optionValues);
    return new Set(unappliedModel);
  }, [optionValues, unappliedModel]);

  const afterGuiAttached = useCallback(
    ({ hidePopup }) => setCloseFilter(() => hidePopup),
    []
  );
  useGridFilterDisplay({ afterGuiAttached });

  useEffect(() => setUnappliedModel(model), [model]);

  const onChange = (value, checked) => {
    const next = new Set(effectiveSelected);
    if (checked) next.add(value);
    else next.delete(value);

    if (optionValues.length > 0 && next.size === optionValues.length) {
      setUnappliedModel(null);
    } else {
      setUnappliedModel([...next]);
    }
  };

  const setAll = () => setUnappliedModel(null);
  const setNone = () => setUnappliedModel([]);

  const apply = () => {
    onModelChange(unappliedModel);
    if (closeFilter) closeFilter();
  };

  return (
    <div className="custom-filter">
      <div>{filterLabel}</div>
      <hr />
      <div style={{ marginBottom: 4 }}>
        <button type="button" className="tetv-quick-link" onClick={setAll}>
          All
        </button>
        <button type="button" className="tetv-quick-link" onClick={setNone}>
          None
        </button>
      </div>
      <div style={{ maxHeight: 220, overflowY: 'auto', minWidth: 180 }}>
        {optionValues.length === 0 && (
          <div style={{ color: '#888', fontSize: 12 }}>(no values loaded)</div>
        )}
        {optionValues.map((value) => (
          <div key={value}>
            <input
              type="checkbox"
              id={`ivf-${innerFieldType}-${value}`}
              checked={effectiveSelected.has(value)}
              onChange={(e) => onChange(value, e.target.checked)}
            />
            <label htmlFor={`ivf-${innerFieldType}-${value}`}>
              {' '}
              {valueLabels?.[value] || value}
            </label>
          </div>
        ))}
      </div>
      <hr />
      <button onClick={apply}>Apply</button>
    </div>
  );
};

// Filter handlers (SCRUM-7180): the grid filters with doesFilterPass from the
// applied model; the component only shows and edits the selection.
const InnerValueFilter = {
  component: InnerValueFilterDisplay,
  doesFilterPass: ({ model, data, node, handlerParams }) =>
    innerValuePasses(
      model,
      data,
      handlerParams?.colDef?.field,
      handlerParams?.filterParams,
      node ? handlerParams?.getValue?.(node) : undefined
    ),
};

export default InnerValueFilter;
