import { migrateSelectionColumnState, SELECTION_COLUMN_ID } from './gridSelectionColumn';

describe('migrateSelectionColumnState', () => {
  test('renames the legacy checkbox column to AG Grid\'s selection column, keeping its place and width', () => {
    const saved = [
      { colId: '__select', width: 44 },
      { colId: '__ids', width: 180 },
      { colId: '__title', width: 320 },
    ];
    expect(migrateSelectionColumnState(saved, '__select')).toEqual([
      { colId: SELECTION_COLUMN_ID, width: 44 },
      { colId: '__ids', width: 180 },
      { colId: '__title', width: 320 },
    ]);
  });

  test('leaves a layout saved with the new id alone', () => {
    const saved = [{ colId: SELECTION_COLUMN_ID, width: 50 }, { colId: 'topic_name' }];
    expect(migrateSelectionColumnState(saved, 'select')).toEqual(saved);
  });

  test('drops the legacy entry when both ids are present', () => {
    const saved = [{ colId: 'select', width: 50 }, { colId: SELECTION_COLUMN_ID, width: 50 }, { colId: 'topic_name' }];
    expect(migrateSelectionColumnState(saved, 'select')).toEqual([
      { colId: SELECTION_COLUMN_ID, width: 50 },
      { colId: 'topic_name' },
    ]);
  });

  test('only touches the legacy id it is given', () => {
    const saved = [{ colId: 'select' }, { colId: '__select' }];
    expect(migrateSelectionColumnState(saved, '__select')).toEqual([
      { colId: 'select' },
      { colId: SELECTION_COLUMN_ID },
    ]);
  });

  test('passes through a missing state', () => {
    expect(migrateSelectionColumnState(undefined, '__select')).toBeUndefined();
    expect(migrateSelectionColumnState(null, '__select')).toBeNull();
  });
});
