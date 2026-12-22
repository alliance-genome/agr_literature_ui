import React from 'react';
import { useSelector } from 'react-redux';
import { MultiFilterDisplay, makeMultiFilter } from './MultiFilter';

// `items` arrives via colDef.filterParams (SCRUM-6618): curie-valued
// {value, label} options for server-side filtering. Without it, fall back to
// the legacy redux name list, matching the hand-rolled checkbox filter this
// wrapper replaced.
const EntityTypeFilterDisplay = ({ model, onModelChange, items, serverMode }) => {
    const allEntityTypes = useSelector(state => state.biblio.allEntityTypes);
    const curieMode = !!(serverMode || (items && items.length > 0));
    return (
        <MultiFilterDisplay
            model={model}
            onModelChange={onModelChange}
            items={curieMode ? (items || []) : (allEntityTypes || [])}
            label="entity_type_name"
        />
    );
};

// Curie mode (server-side, or items given) matches `entity_type`. The name-list
// fallback holds names, so it must match `entity_type_name` (review finding).
const EntityTypeFilter = makeMultiFilter(EntityTypeFilterDisplay, ({ items, serverMode }) =>
    (serverMode || (items && items.length > 0)) ? 'entity_type' : 'entity_type_name');

export default EntityTypeFilter;
