import React from 'react';
import { useSelector } from 'react-redux';
import { MultiFilterDisplay, makeMultiFilter } from './MultiFilter';

// `items` arrives via colDef.filterParams (SCRUM-6618): curie-valued
// {value, label} options for server-side filtering. Without it, fall back to
// the legacy redux name list (client-side grids).
const TopicFilterDisplay = ({ model, onModelChange, items, serverMode }) => {
    const allTopics = useSelector(state => state.biblio.allTopics);
    const curieMode = !!(serverMode || (items && items.length > 0));
    return (
        <MultiFilterDisplay
            model={model}
            onModelChange={onModelChange}
            items={curieMode ? (items || []) : (allTopics || [])}
            label="topic_name"
        />
    );
};

// Curie mode (server-side, or items given) matches `topic`. The name-list
// fallback holds names, so it must match `topic_name` (review finding); the
// client-side grids, BiblioWorkflow and QuickTopicAddition, pass no items.
const TopicFilter = makeMultiFilter(TopicFilterDisplay, ({ items, serverMode }) =>
    (serverMode || (items && items.length > 0)) ? 'topic' : 'topic_name');

export default TopicFilter;
