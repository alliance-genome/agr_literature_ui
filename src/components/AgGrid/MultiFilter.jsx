import { useGridFilterDisplay } from 'ag-grid-react';
import React, { useCallback, useEffect, useState } from 'react';
import Select from 'react-select';

// `items` may be plain strings (legacy: display names, matched client-side via
// `label`) or {value, label} objects (SCRUM-6618: curie values with resolved
// name labels, for grids whose filtering happens server-side). The filter
// model is always the array of selected item VALUES. `valueField` names the
// row field the values match (defaults to `label` for the legacy string mode).
//
// Filter handlers (SCRUM-7180): the grid filters with the column's
// `filter.doesFilterPass`, from the APPLIED model, so this component only
// shows and edits the selection. It keeps the unapplied choice in local state
// and applies it with its own Apply button, as before.

/** Whether a row passes: its `field` value is one of the selected values. */
export const multiFilterPasses = (model, data, field) => {
    if (!Array.isArray(model)) return true;
    return model.includes(data?.[field]);
};

/** Column `filter` definition for a MultiFilter-style component. `fieldFor`
 *  gives the row field to match from the column's filterParams. With the
 *  infinite row model the server filters and doesFilterPass never runs. */
export const makeMultiFilter = (component, fieldFor) => ({
    component,
    doesFilterPass: ({ model, data, handlerParams }) =>
        multiFilterPasses(model, data, fieldFor(handlerParams?.filterParams || {})),
});

export const MultiFilterDisplay = ({ model: rawModel, onModelChange, items, label }) => {
    const model = Array.isArray(rawModel) ? rawModel : null;
    const [closeFilter, setCloseFilter] = useState();
    const [unappliedModel, setUnappliedModel] = useState(model);
    const options = (items || []).map((item) =>
        item && typeof item === 'object' ? item : { value: item, label: item }
    );
    const afterGuiAttached = useCallback(({ hidePopup }) => {
        setCloseFilter(() => hidePopup);
    }, []);

    // Only the popup's hidePopup is needed from the grid.
    useGridFilterDisplay({ afterGuiAttached });

    useEffect(() => {
        setUnappliedModel(model);
    }, [model]);

    const onItemsChangeCheckbox = ({ target: { value, checked } }) => {
        let newModel = [];
        value = value === 'None' ? null : value;
        if (checked) {
            newModel = unappliedModel ? unappliedModel.concat([value]) : [value];
        } else {
            newModel = unappliedModel.filter(f => f !== value);
        }
        setUnappliedModel(newModel.length === 0 ? null : newModel);
    };

    const onItemsChangeTypeAhead = (selectedOptions) => {
        const newModel = selectedOptions ? selectedOptions.map(option => option.value) : [];
        setUnappliedModel(newModel.length === 0 ? null : newModel);
    };

    const onClick = () => {
        onModelChange(unappliedModel);
        if (closeFilter) {
            closeFilter();
        }
    };

    const customStyles = {
        menu: (provided) => ({
            ...provided,
            zIndex: 9999,
        }),
        menuList: (provided) => ({
            ...provided,
            maxHeight: 200, 
        }),
        dropdownIndicator: () => ({
            display: 'none'
        }),
    };

    const sortedOptions = options.slice().sort((a, b) => {
	if (a.label === null && b.label === null) return 0;
	if (a.label === null) return 1;
	if (b.label === null) return -1;
	return a.label.localeCompare(b.label);
    });
    const labelByValue = new Map(options.map((o) => [o.value, o.label]));

    return (
        <div className="custom-filter">
            <div>Select {label.replace("_name", "")}</div><hr/>
            {options.length <= 10 ? (
                sortedOptions.map((option) => {
                    const displayLabel = option.label ? option.label : 'None';
                    return (
                        <div key={option.value}>
                            <input
                                type="checkbox"
                                id={option.value}
                                value={option.value ? option.value : 'None'}
                                onChange={onItemsChangeCheckbox}
                                checked={Boolean(unappliedModel?.includes(option.value))}
                            />
                            <label htmlFor={option.value}> {displayLabel}</label>
                        </div>
                    );
                })
            ) : (
                <div style={{ height: '250px' }}>
                    <Select
                        isMulti
                        defaultMenuIsOpen={true}
                        menuIsOpen={true}
                        styles={customStyles}
                        options={sortedOptions.map((o) => ({ value: o.value, label: o.label ? o.label : 'None' }))}
                        onChange={onItemsChangeTypeAhead}
                        value={unappliedModel
                            ? unappliedModel.map((v) => ({ value: v, label: labelByValue.get(v) || v || 'None' }))
                            : []}
                    />
                </div>
            )}
            <hr/><button onClick={onClick}>Apply</button>
        </div>
    );
};

// Used directly with filterParams { label, valueField } (e.g. Data Novelty).
const MultiFilter = makeMultiFilter(MultiFilterDisplay, (fp) => fp.valueField || fp.label);

export default MultiFilter;
