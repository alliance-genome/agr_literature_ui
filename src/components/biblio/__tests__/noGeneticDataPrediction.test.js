import { workflowWarnings } from '../noGeneticDataPrediction';

describe('workflowWarnings', () => {
  test('the warnings of a workflow response', () => {
    expect(workflowWarnings({ warnings: ['Conflict: x'] })).toEqual(['Conflict: x']);
    expect(workflowWarnings({ curation_tag: 'ATP:0000207', warnings: [] })).toEqual([]);
  });

  test('none for an older response or no response', () => {
    expect(workflowWarnings(null)).toEqual([]);
    expect(workflowWarnings(undefined)).toEqual([]);
    expect(workflowWarnings({ message: 'updated' })).toEqual([]);
  });
});
