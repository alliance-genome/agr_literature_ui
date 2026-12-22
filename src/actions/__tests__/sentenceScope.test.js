import { sentenceScopeError, SENTENCE_SCOPE_REQUIREMENT, scopeTheSearchRan } from '../searchActions';

// SCRUM-7110: a same-sentence search needs a keyword (searching all text
// fields) or a specific entity from the advanced search.
describe('sentenceScopeError', () => {
  const geneType = { type: 'tet', match: { entity_type: ['ATP:0000005'] } };
  const daf16 = { type: 'tet', match: { entity_type: ['ATP:0000005'], entity: ['WB:WBGene00000912'] } };

  it('is not checked for the other scopes', () => {
    expect(sentenceScopeError({ fulltext_scope: 'fulltext', query: '' })).toBeNull();
    expect(sentenceScopeError({ fulltext_scope: 'metadata', query: '' })).toBeNull();
  });

  it('refuses an entity type without a keyword or a specific entity', () => {
    const params = { fulltext_scope: 'sentence', query: '', query_fields: 'All',
                     tet_advanced_query: { operator: 'AND', children: [geneType] } };
    expect(sentenceScopeError(params)).toBe(SENTENCE_SCOPE_REQUIREMENT);
  });

  it('leaves a search with nothing to look for to the metadata search', () => {
    expect(sentenceScopeError({ fulltext_scope: 'sentence', query: '', query_fields: 'All' })).toBeNull();
  });

  it('leaves a topic alone to the API, which knows whether it has entity tags', () => {
    const topicOnly = { operator: 'AND', children: [{ type: 'tet', match: { topic: ['ATP:0000009'] } }] };
    expect(sentenceScopeError({ fulltext_scope: 'sentence', query: '', tet_advanced_query: topicOnly })).toBeNull();
  });

  it('accepts a keyword searched in all text fields', () => {
    expect(sentenceScopeError({ fulltext_scope: 'sentence', query: 'expressed', query_fields: 'All' })).toBeNull();
  });

  it('does not count a keyword searched in one field only, or only operators', () => {
    const tree = { operator: 'AND', children: [geneType] };
    expect(sentenceScopeError({ fulltext_scope: 'sentence', query: 'expressed', query_fields: 'Title',
                                tet_advanced_query: tree })).toBe(SENTENCE_SCOPE_REQUIREMENT);
    expect(sentenceScopeError({ fulltext_scope: 'sentence', query: ' + | ', query_fields: 'All',
                                tet_advanced_query: tree })).toBe(SENTENCE_SCOPE_REQUIREMENT);
  });

  it('accepts a specific entity, but not a negated one', () => {
    const tree = { operator: 'AND', children: [daf16, geneType] };
    expect(sentenceScopeError({ fulltext_scope: 'sentence', query: '', tet_advanced_query: tree })).toBeNull();
    const negated = { operator: 'AND', children: [{ ...daf16, negate: true }, geneType] };
    expect(sentenceScopeError({ fulltext_scope: 'sentence', query: '', tet_advanced_query: negated }))
      .toBe(SENTENCE_SCOPE_REQUIREMENT);
  });
});

// SCRUM-7110: the scope toggle follows the scope the API actually ran.
describe('scopeTheSearchRan', () => {
  it('moves a one-keyword sentence search to full text', () => {
    expect(scopeTheSearchRan('sentence', { scope: 'fulltext', switched_from_scope: 'sentence' })).toBe('fulltext');
  });

  it('moves a sentence or full-text search with nothing to look for to metadata', () => {
    expect(scopeTheSearchRan('sentence', null)).toBe('metadata');
    expect(scopeTheSearchRan('fulltext', undefined)).toBe('metadata');
  });

  it('leaves the scope alone when the API ran what was asked', () => {
    expect(scopeTheSearchRan('metadata', null)).toBeNull();
    expect(scopeTheSearchRan('sentence', { scope: 'sentence' })).toBeNull();
    expect(scopeTheSearchRan('fulltext', { scope: 'fulltext' })).toBeNull();
  });
});
