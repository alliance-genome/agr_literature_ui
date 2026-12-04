// SCRUM-5697 / SCRUM-6815. The data_context a newly created tag should default to.
//
// The rule is per-MOD curation policy, which is the whole reason this lives in
// one place. ATP:0000325 "experimentally studied data" was deprecated in the
// 2026-10-30 ATP release and every MOD moved off it in one cutover. The terms
// are neutral since 2026-12 (ATP:0000406 "experimentally studied data",
// ATP:0000409 "supporting experimental data"): any of them goes on a topic-only,
// an entity or a mixed tag.
//   FB   -- ATP:0000405 experimental data on everything (Gillian).
//   ZFIN -- ATP:0000405 on topic tags, ATP:0000406 on entities (Ceri).
//   WB   -- ATP:0000406 experimentally studied data on every tag (2026-12-04),
//           so a topic tag makes the same claim as the entity tags.
//   everyone else -- ATP:0000405.
//
// Matching the backfill is load-bearing rather than cosmetic:
// check_for_duplicate_tags on the server filters on every field of the payload,
// so a curator re-adding a tag that already exists only gets the expected 409
// when the data_context agrees with the stored row. Keep in step with
// DATA_CONTEXT_DEFAULTS on the server (topic_entity_tag_crud).
export const DATA_CONTEXT_EXPERIMENTAL_DATA = "ATP:0000405";
export const DATA_CONTEXT_EXPERIMENTALLY_STUDIED_DATA = "ATP:0000406";

// [topic-only tag, tag with an entity]
export const DATA_CONTEXT_DEFAULTS = {
  WB: [DATA_CONTEXT_EXPERIMENTALLY_STUDIED_DATA, DATA_CONTEXT_EXPERIMENTALLY_STUDIED_DATA],
  FB: [DATA_CONTEXT_EXPERIMENTAL_DATA, DATA_CONTEXT_EXPERIMENTAL_DATA],
  ZFIN: [DATA_CONTEXT_EXPERIMENTAL_DATA, DATA_CONTEXT_EXPERIMENTALLY_STUDIED_DATA],
};
const DATA_CONTEXT_DEFAULT_OTHER_MODS = [DATA_CONTEXT_EXPERIMENTAL_DATA, DATA_CONTEXT_EXPERIMENTAL_DATA];

export const defaultDataContext = (modAbbreviation, hasEntity) => {
  const [topicOnly, withEntity] =
    DATA_CONTEXT_DEFAULTS[modAbbreviation] || DATA_CONTEXT_DEFAULT_OTHER_MODS;
  return hasEntity ? withEntity : topicOnly;
};

// The data_context of a curator's topic-level assessment (the grid's assess
// buttons and the bulk validation modal): the MOD's topic-only default, the same
// as curator_validation_data_context on the server. A positive tag validates
// only tags as general as itself or more, so the assessment is as specific as the
// MOD's own topic tags: ATP:0000406 for WB, ATP:0000405 for every other MOD.
export const curatorValidationDataContext = (modAbbreviation) =>
  defaultDataContext(modAbbreviation, false);

// SCRUM-6553. FB asked not to see the data context pulldown at all -- their
// tags uniformly take one value (ATP:0000405 since SCRUM-6815), so a choice is
// only a chance to diverge from it. Hiding the pulldown also means
// the saved value must ignore anything already in row state (an edited tag
// preloads its stored data_context) and always fall back to defaultDataContext.
export const hidesDataContextPulldown = (modAbbreviation) =>
  modAbbreviation === "FB";
