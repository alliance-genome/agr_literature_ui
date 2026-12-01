// FB "no genetic data" helpers for the WF editor.
//
// The classifier's prediction used to be shown on the Manual Indexing row, with a
// tick/cross to validate it (SCRUM-6670). SCRUM-6996 removed it for all MODs: the
// prediction is seen and validated in the Topic Entity Tags table, and a curator's
// "no genetic data" tag and the "won't manually index" status keep each other in
// sync on the API side (SCRUM-6672 / SCRUM-7000).

// SCRUM-7000: the warnings a workflow tag transition or PATCH response carries, e.g. a
// conflict between the curator's manual indexing change and their "genetic data" topic tag.
// The change itself was saved; these are for the curator to resolve.
export const workflowWarnings = (result) => (
  Array.isArray(result?.warnings) ? result.warnings.filter(Boolean) : []
);
