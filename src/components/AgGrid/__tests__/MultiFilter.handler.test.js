// Filter handlers (SCRUM-7180): the grid filters with the column's
// filter.doesFilterPass, called with the applied model and the row.
import MultiFilter, { multiFilterPasses } from '../MultiFilter';
import TopicFilter from '../TopicFilter';
import EntityTypeFilter from '../EntityTypeFilter';
import EntityFilter from '../EntityFilter';
import SpeciesFilter from '../SpeciesFilter';

const pass = (filter, model, data, filterParams = {}) =>
  filter.doesFilterPass({ model, data, handlerParams: { filterParams } });

describe('multiFilterPasses', () => {
  test('no model passes every row', () => {
    expect(multiFilterPasses(null, { topic: 'ATP:1' }, 'topic')).toBe(true);
  });
  test('a row passes when its field value is selected', () => {
    expect(multiFilterPasses(['ATP:1', 'ATP:2'], { topic: 'ATP:2' }, 'topic')).toBe(true);
    expect(multiFilterPasses(['ATP:1'], { topic: 'ATP:2' }, 'topic')).toBe(false);
  });
  test('an empty selection passes nothing', () => {
    expect(multiFilterPasses([], { topic: 'ATP:1' }, 'topic')).toBe(false);
  });
});

describe('filter definitions', () => {
  test('each is a { component, doesFilterPass } object', () => {
    for (const f of [MultiFilter, TopicFilter, EntityTypeFilter, EntityFilter, SpeciesFilter]) {
      expect(typeof f.component).toBe('function');
      expect(typeof f.doesFilterPass).toBe('function');
    }
  });

  test('MultiFilter matches filterParams.valueField, else label', () => {
    const row = { data_novelty: 'ATP:0000321', label_field: 'x' };
    expect(pass(MultiFilter, ['ATP:0000321'], row, { valueField: 'data_novelty', label: 'label_field' })).toBe(true);
    expect(pass(MultiFilter, ['x'], row, { label: 'label_field' })).toBe(true);
  });

  test('TopicFilter matches names without items, curies with items or serverMode', () => {
    const row = { topic: 'ATP:0000005', topic_name: 'gene expression' };
    // Client-side grids (BiblioWorkflow, QuickTopicAddition) pass no items: names.
    expect(pass(TopicFilter, ['gene expression'], row)).toBe(true);
    expect(pass(TopicFilter, ['ATP:0000005'], row)).toBe(false);
    expect(pass(TopicFilter, ['ATP:0000005'], row, { items: [{ value: 'ATP:0000005', label: 'gene expression' }] })).toBe(true);
    expect(pass(TopicFilter, ['ATP:0000005'], row, { serverMode: true })).toBe(true);
  });

  test('EntityTypeFilter and EntityFilter follow the same curie/name rule', () => {
    const row = { entity_type: 'ATP:0000005', entity_type_name: 'gene', entity: 'FB:FBgn1', entity_name: 'dpp' };
    expect(pass(EntityTypeFilter, ['gene'], row)).toBe(true);
    expect(pass(EntityTypeFilter, ['ATP:0000005'], row, { serverMode: true })).toBe(true);
    expect(pass(EntityFilter, ['dpp'], row)).toBe(true);
    expect(pass(EntityFilter, ['FB:FBgn1'], row, { serverMode: true })).toBe(true);
  });

  test('SpeciesFilter always matches species curies', () => {
    const row = { species: 'NCBITaxon:7227', species_name: 'Drosophila melanogaster' };
    expect(pass(SpeciesFilter, ['NCBITaxon:7227'], row)).toBe(true);
    expect(pass(SpeciesFilter, ['Drosophila melanogaster'], row)).toBe(false);
  });
});
