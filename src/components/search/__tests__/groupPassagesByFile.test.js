import { groupPassagesByFile } from '../SearchResults';

// SCRUM-7110: matching sentences are shown grouped by their file.
describe('groupPassagesByFile', () => {
  const main = { referencefile_id: 1, display_name: 'main_nxml', file_class: 'converted_merged_main' };
  const supp = { referencefile_id: 2, display_name: 'Table_S1', file_class: 'converted_merged_supplement' };

  it('groups by file in order of first appearance', () => {
    const groups = groupPassagesByFile([
      { text: 'a', source: 'main', file: main },
      { text: 'b', source: 'supplement', file: supp },
      { text: 'c', source: 'main', file: main },
    ]);
    expect(groups.map(g => [g.file.display_name, g.passages.map(p => p.text)])).toEqual([
      ['main_nxml', ['a', 'c']], ['Table_S1', ['b']],
    ]);
  });

  it('groups passages without file details by main / supplement', () => {
    const groups = groupPassagesByFile([{ text: 'a', source: 'main' }, { text: 'b', source: 'main' }]);
    expect(groups).toHaveLength(1);
    expect(groups[0].file).toBeNull();
  });

  it('handles no passages', () => {
    expect(groupPassagesByFile(undefined)).toEqual([]);
  });
});
