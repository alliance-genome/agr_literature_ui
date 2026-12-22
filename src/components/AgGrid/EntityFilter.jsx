import React from 'react';
import { useSelector } from 'react-redux';
import { MultiFilterDisplay, makeMultiFilter } from './MultiFilter';

// `items` arrives via colDef.filterParams (SCRUM-6618): curie-valued
// {value, label} options for server-side filtering. Without it, fall back to
// the legacy redux name list (client-side grids).
const EntityFilterDisplay = ({ model, onModelChange, items, serverMode }) => {
    const allEntities = useSelector(state => state.biblio.allEntities);
    const curieMode = !!(serverMode || (items && items.length > 0));
    return (
        <MultiFilterDisplay
            model={model}
            onModelChange={onModelChange}
            items={curieMode ? (items || []) : (allEntities || [])}
            label="entity_name"
        />
    );
};

// Curie mode (server-side, or items given) matches `entity`. The name-list
// fallback holds names, so it must match `entity_name` (review finding).
const EntityFilter = makeMultiFilter(EntityFilterDisplay, ({ items, serverMode }) =>
    (serverMode || (items && items.length > 0)) ? 'entity' : 'entity_name');

export default EntityFilter;
