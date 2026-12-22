// Filter handlers (SCRUM-7180): the TET grid's custom filters pass rows from
// the applied model, given to the column's filter.doesFilterPass.
import IdPrefixFilter, { idPrefixPasses } from '../IdPrefixFilter';
import InnerValueFilter, { innerValuePasses } from '../InnerValueFilter';
import { innerColumnPassesFilter } from '../../helpers/innerColumnUtils';

vi.mock('../../helpers/innerColumnUtils', () => ({
  innerColumnPassesFilter: vi.fn(() => true),
}));

const row = {
  curie: 'AGRKB:101000000000001',
  biblio: { cross_references: [{ curie: 'PMID:123' }, { curie: 'FB:FBrf0000001' }] },
  'ATP:0000005': [{ tag: 'a' }],
};

describe('IdPrefixFilter', () => {
  test('null model passes every row', () => {
    expect(idPrefixPasses(null, row)).toBe(true);
  });
  test('passes rows with one of the selected prefixes', () => {
    expect(idPrefixPasses(['PMID'], row)).toBe(true);
    expect(idPrefixPasses(['FB', 'DOI'], row)).toBe(true);
    expect(idPrefixPasses(['DOI'], row)).toBe(false);
  });
  test('the None choice (empty list) passes nothing', () => {
    expect(idPrefixPasses([], row)).toBe(false);
  });
  test('is a { component, doesFilterPass } object using the applied model', () => {
    expect(typeof IdPrefixFilter.component).toBe('function');
    expect(IdPrefixFilter.doesFilterPass({ model: ['AGRKB'], data: row })).toBe(true);
    expect(IdPrefixFilter.doesFilterPass({ model: ['DOI'], data: row })).toBe(false);
  });
});

describe('InnerValueFilter', () => {
  beforeEach(() => innerColumnPassesFilter.mockClear());

  test('reads the topic\'s tags by the column field and the kind and source filter from filterParams', () => {
    const filterParams = { innerFieldType: 'sources', sourceFilterModel: ['textpresso'] };
    innerValuePasses(['x'], row, 'ATP:0000005', filterParams);
    expect(innerColumnPassesFilter).toHaveBeenCalledWith('sources', [{ tag: 'a' }], ['x'], ['textpresso']);
  });

  test('doesFilterPass takes the field from the column and the params from the handler', () => {
    const handlerParams = {
      colDef: { field: 'ATP:0000005' },
      filterParams: { innerFieldType: 'tag', sourceFilterModel: null },
      getValue: vi.fn(() => 'unused'),
    };
    expect(typeof InnerValueFilter.component).toBe('function');
    InnerValueFilter.doesFilterPass({ model: ['y'], data: row, node: {}, handlerParams });
    expect(innerColumnPassesFilter).toHaveBeenCalledWith('tag', [{ tag: 'a' }], ['y'], null);
  });

  test('falls back to the cell value when the column has no field', () => {
    innerValuePasses(['z'], row, undefined, { innerFieldType: 'tag' }, 'cell');
    expect(innerColumnPassesFilter).toHaveBeenCalledWith('tag', 'cell', ['z'], undefined);
  });
});
