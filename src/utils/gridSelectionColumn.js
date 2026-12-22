import { SELECTION_COLUMN_ID } from 'ag-grid-community';

// AG Grid's row-selection API (SCRUM-7179) draws the checkbox column itself,
// with the fixed colId SELECTION_COLUMN_ID. Our grids used to define their own
// checkbox column ('__select' in the TET grid, 'select' in Quick Topic), and
// curators' saved layouts still list it under that id. Rename it so a saved
// layout still covers every column: otherwise the TET grid treats it as partial
// and stops restoring the column order.
export const migrateSelectionColumnState = (columnState, legacyColId) => {
  if (!Array.isArray(columnState)) return columnState;
  const hasNew = columnState.some((c) => c?.colId === SELECTION_COLUMN_ID);
  return columnState
    // A layout saved after the change already has the new id; keep that entry.
    .filter((c) => !(hasNew && c?.colId === legacyColId))
    .map((c) => (c?.colId === legacyColId ? { ...c, colId: SELECTION_COLUMN_ID } : c));
};

export { SELECTION_COLUMN_ID };
