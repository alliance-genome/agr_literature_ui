import {
  chunkIds,
  MATCH_CHUNK_SIZE,
  reasonLabels,
  candidateBadges,
  warningLabels,
  nameFrequencyLine,
  matchUpdate,
  authorsNeedingMatches,
  stagedInstitutionsFromAuthors,
  affiliationParts,
  draftFromAuthor,
  validateDraft,
  buildPersonPayload,
  buildCommitPlan,
  toggleInstitution,
  statusSkipReason,
  addressInstitution,
  correspondingChanged,
  appendStagedInstitution,
  parseAffiliation,
  stagedCountryPatch,
  allAuthorsConnected,
  relinksSamePerson,
  suggestWorkflowStatus,
  AUTHOR_PERSON_IN_PROGRESS,
  AUTHOR_PERSON_BLOCKED,
  duplicatePersonErrors,
  AUTHOR_PERSON_STATUSES,
  AUTHOR_PERSON_DONE,
} from './authorPersonDraft';

describe('chunkIds', () => {
  test('splits ids into ordered chunks of the given size', () => {
    expect(chunkIds([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  test('returns no chunks for no ids', () => {
    expect(chunkIds([], 25)).toEqual([]);
  });

  test('chunks of 25 by default size constant', () => {
    expect(MATCH_CHUNK_SIZE).toBe(25);
    const ids = Array.from({ length: 60 }, (_, i) => i);
    expect(chunkIds(ids, MATCH_CHUNK_SIZE).map((c) => c.length)).toEqual([25, 25, 10]);
  });
});

describe('reasonLabels', () => {
  test('turns API reasons into curator-facing text, in order', () => {
    expect(reasonLabels(['orcid', 'name_initial', 'lab', 'previously_unlinked']))
      .toEqual(['ORCID match', 'initial matches', 'same lab as a co-author',
        'a curator unlinked this before']);
  });

  test('marks a same-initial person whose first name differs', () => {
    expect(reasonLabels(['name_differs'])).toEqual(['first name differs']);
  });

  test('passes an unknown reason through unchanged', () => {
    expect(reasonLabels(['some_new_reason'])).toEqual(['some_new_reason']);
  });

  test('handles a missing list', () => {
    expect(reasonLabels(undefined)).toEqual([]);
  });
});

describe('candidateBadges', () => {
  test('lists the reasons, then shared papers and earlier links when there are any', () => {
    expect(candidateBadges({ reasons: ['name_full', 'lab'], coauthor_papers: 3, prior_links: 1 }))
      .toEqual(['first name matches', 'same lab as a co-author', '3 papers with co-authors',
        'linked under this name once before']);
  });

  test('pluralizes earlier links and leaves out zero counts', () => {
    expect(candidateBadges({ reasons: ['name_initial'], coauthor_papers: 0, prior_links: 8 }))
      .toEqual(['initial matches', 'linked under this name 8 times before']);
    expect(candidateBadges({ reasons: [], coauthor_papers: 1, prior_links: 0 }))
      .toEqual(['1 paper with co-authors']);
  });

  test('handles a missing candidate', () => {
    expect(candidateBadges(undefined)).toEqual([]);
  });

  test('shows a repeated reason once, so each badge has its own key', () => {
    expect(candidateBadges({ reasons: ['orcid', 'orcid', 'name_full'] }))
      .toEqual(['ORCID match', 'first name matches']);
  });
});

describe('warningLabels', () => {
  test('explains a shared ORCID', () => {
    expect(warningLabels(['orcid_shared_on_paper'])).toEqual([
      'This ORCID is on another author of this paper too; it was not linked automatically.',
    ]);
  });

  test('passes an unknown warning through unchanged', () => {
    expect(warningLabels(['other'])).toEqual(['other']);
  });

  test('shows a repeated warning once', () => {
    expect(warningLabels(['orcid_shared_on_paper', 'orcid_shared_on_paper'])).toHaveLength(1);
  });
});

describe('authorsNeedingMatches', () => {
  const authors = [
    { author_id: 1, person_id: 7 },
    { author_id: 2 },
    { author_id: 3, person_curie: 'AGRKB:P3' },
    { author_id: 4 },
  ];

  test('lists the unlinked authors, in order, when the curator can edit', () => {
    expect(authorsNeedingMatches(authors, true)).toEqual([2, 4]);
  });

  test('asks for nothing when the paper is locked for this curator', () => {
    // Not in author-person curation, or the curator's MOD has no such workflow:
    // suggestions could not be used, so they are not fetched.
    expect(authorsNeedingMatches(authors, false)).toEqual([]);
  });
});

describe('matchUpdate', () => {
  const jane = { curie: 'AGRKB:P1', display_name: 'Jane Doe' };
  const result = {
    author_id: 11,
    candidates: [{ person: jane, reasons: ['name_full'], coauthor_papers: 0, prior_links: 0 }],
    candidate_total: 3,
    name_frequency: 5,
    warnings: ['orcid_shared_on_paper'],
  };

  test('stores the people, badges and counts of each answered author', () => {
    const update = matchUpdate([11], [result]);
    expect(update.matches).toEqual({ 11: [jane] });
    expect(update.state).toEqual({ 11: 'done' });
    expect(update.info[11]).toEqual({
      badges: { 'AGRKB:P1': ['first name matches'] },
      total: 3,
      nameFrequency: 5,
      warnings: ['orcid_shared_on_paper'],
    });
    expect(update.people).toEqual([jane]);
  });

  test('marks an author the response left out as failed, not still searching', () => {
    const update = matchUpdate([11, 12], [result]);
    expect(update.state).toEqual({ 11: 'done', 12: 'error' });
    expect(update.matches[12]).toEqual([]);
  });

  test('marks every author failed when the response is not a list', () => {
    expect(matchUpdate([11, 12], { detail: 'oops' }).state).toEqual({ 11: 'error', 12: 'error' });
    expect(matchUpdate([11], null).state).toEqual({ 11: 'error' });
  });

  test('clears what an earlier search showed for a failed author', () => {
    // A failed retry must not leave the earlier warnings and name count on the row.
    expect(matchUpdate([11], null).info).toEqual({ 11: null });
  });

  test('ignores answers for authors that were not asked about', () => {
    const update = matchUpdate([12], [result]);
    expect(update.state).toEqual({ 12: 'error' });
    expect(update.matches[11]).toBeUndefined();
  });

  test('skips a candidate without a person curie', () => {
    const update = matchUpdate([11], [{ ...result, candidates: [{ reasons: [] }, ...result.candidates] }]);
    expect(update.matches[11]).toEqual([jane]);
  });
});

describe('nameFrequencyLine', () => {
  test('counts people sharing the surname and given initial', () => {
    expect(nameFrequencyLine({ last_name: 'Wang', first_name: 'Xiaofei' }, 166))
      .toBe('166 people named Wang X');
  });

  test('is singular for one person', () => {
    expect(nameFrequencyLine({ last_name: 'Doe', first_initial: 'J' }, 1)).toBe('1 person named Doe J');
  });

  test('leaves out the initial when the author has none', () => {
    expect(nameFrequencyLine({ last_name: 'Doe' }, 3)).toBe('3 people named Doe');
  });

  test('uses the full name when the author has no last name', () => {
    expect(nameFrequencyLine({ name: 'Doe AJ', last_name: null, first_name: null }, 2))
      .toBe('2 people named Doe AJ');
  });

  test('is empty when nobody shares the name', () => {
    expect(nameFrequencyLine({ last_name: 'Doe', first_name: 'Ann' }, 0)).toBe('');
  });
});

describe('stagedInstitutionsFromAuthors', () => {
  const authors = [
    { author_id: 1, affiliations: ['Caltech, Pasadena, CA', 'HHMI'] },
    { author_id: 2, affiliations: ['Caltech, Pasadena, CA'] },
    { author_id: 3, affiliations: ['MRC LMB, Cambridge'] },
  ];

  test('emits one numbered object per distinct affiliation across all authors', () => {
    const staged = stagedInstitutionsFromAuthors(authors);
    expect(staged.map((s) => s.number)).toEqual([1, 2, 3]);
    expect(staged.map((s) => s.raw)).toEqual([
      'Caltech, Pasadena, CA', 'HHMI', 'MRC LMB, Cambridge',
    ]);
  });

  test('keeps the whole raw line in the institution field', () => {
    // Until the country list loads (stagedCountryPatch), and for good when the name
    // can't be told: nothing is silently dropped.
    const [first] = stagedInstitutionsFromAuthors(authors);
    expect(first.institution).toBe('Caltech, Pasadena, CA');
    // The parse also splits the same line across the address fields; institution is
    // not reduced to the leftovers.
    expect(first.street).toBe('Caltech');
    expect(first.city).toBe('Pasadena');
    expect(first.state).toBe('CA');
    expect(first.webpage).toBe('');
    expect(first.comment).toBe('');
    expect(first.lab).toBe(null);
  });

  test('fills the address fields it can read off the affiliation', () => {
    const [caltech] = stagedInstitutionsFromAuthors([
      { author_id: 1, affiliations: ['Division of Biology, Caltech, Pasadena, CA 91125, USA'] },
    ]);
    expect(caltech.city).toBe('Pasadena');
    expect(caltech.state).toBe('CA');
    expect(caltech.postal_code).toBe('91125');
    // country is a vocabulary term id, chosen once the list has loaded; the text waits
    expect(caltech.country).toBe('');
    expect(caltech.countryText).toBe('USA');
  });

  test('treats affiliations differing only in surrounding whitespace as one', () => {
    const staged = stagedInstitutionsFromAuthors([
      { author_id: 1, affiliations: ['Caltech'] },
      { author_id: 2, affiliations: ['  Caltech  '] },
    ]);
    expect(staged).toHaveLength(1);
  });

  test('ignores blank affiliations, missing arrays and null authors', () => {
    expect(stagedInstitutionsFromAuthors([
      { author_id: 1, affiliations: ['', '   ', null] },
      { author_id: 2 },
      null,
    ])).toEqual([]);
    expect(stagedInstitutionsFromAuthors(null)).toEqual([]);
  });

  test('numbers stay stable as later affiliations are added', () => {
    // The numbers are how each author's form refers to a staged object, so the
    // first affiliation must keep number 1 however many follow it.
    const staged = stagedInstitutionsFromAuthors(authors);
    const more = stagedInstitutionsFromAuthors([...authors, { author_id: 4, affiliations: ['EMBL'] }]);
    expect(more.slice(0, 3).map((s) => s.number)).toEqual(staged.map((s) => s.number));
    expect(more[3]).toMatchObject({ number: 4, raw: 'EMBL' });
  });
});

describe('draftFromAuthor', () => {
  test('seeds the name fields from the author', () => {
    const d = draftFromAuthor({ author_id: 7, first_name: 'Ann', last_name: 'Doe' });
    expect(d.authorId).toBe(7);
    expect(d.fields.first_name).toBe('Ann');
    expect(d.fields.last_name).toBe('Doe');
    expect(d.fields.middle_name).toBe('');
  });

  test('prefers the author name for display_name', () => {
    const d = draftFromAuthor({ author_id: 1, name: 'Ann J Doe', first_name: 'Ann', last_name: 'Doe' });
    expect(d.fields.display_name).toBe('Ann J Doe');
  });

  test('composes display_name from first and last when the author has no name', () => {
    // Same composition BiblioEditor already uses when it fills in a missing name.
    const d = draftFromAuthor({ author_id: 1, first_name: 'Ann', last_name: 'Doe' });
    expect(d.fields.display_name).toBe('Ann Doe');
  });

  test('keeps the bare orcid id in the field, without the prefix', () => {
    // The curator edits the id; the ORCID: prefix is re-applied when the payload
    // is built, so a round trip cannot end up with ORCID:ORCID:...
    expect(draftFromAuthor({ author_id: 1, orcid: 'ORCID:0000-0002-1825-0097' }).fields.orcid)
      .toBe('0000-0002-1825-0097');
    expect(draftFromAuthor({ author_id: 1, orcid: null }).fields.orcid).toBe('');
  });

  test('starts in mode none with nothing selected or chosen', () => {
    const d = draftFromAuthor({ author_id: 1, last_name: 'Doe' });
    expect(d.mode).toBe('none');
    expect(d.selectedPerson).toBe(null);
    expect(d.instChoices).toEqual([]);
    expect(d.oldInstChoices).toEqual([]);
    expect(d.addressInst).toBe(null);
    expect(d.createdPersonCurie).toBe(null);
  });

  test('records an existing person link so the panel can show it as already done', () => {
    const d = draftFromAuthor({ author_id: 1, last_name: 'Doe', person_curie: 'AGRKB:101000000000012' });
    expect(d.existingPersonCurie).toBe('AGRKB:101000000000012');
    expect(d.isLinked).toBe(true);
  });

  test('counts an author linked when only person_id is present', () => {
    // The reference endpoint serialises AuthorModel with jsonable_encoder, and the
    // model has a person_id column but no person_curie property -- only the author
    // endpoint computes that. Keying off the curie alone made every link vanish on
    // reload and the author look unreconciled.
    const d = draftFromAuthor({ author_id: 1, last_name: 'Doe', person_id: 4471 });
    expect(d.isLinked).toBe(true);
    expect(d.existingPersonId).toBe(4471);
    expect(d.existingPersonCurie).toBe(null);
  });

  test('is not linked when neither person_id nor person_curie is present', () => {
    const d = draftFromAuthor({ author_id: 1, last_name: 'Doe' });
    expect(d.isLinked).toBe(false);
    expect(d.existingPersonId).toBe(null);
  });

  test('picks the staged institution matching the author own affiliation', () => {
    // The paper already says where each author is. Making the curator re-pick it from
    // a dropdown is asking them to retype what was extracted for them.
    const staged = stagedInstitutionsFromAuthors([
      { author_id: 1, affiliations: ['Caltech'] },
      { author_id: 2, affiliations: ['MRC LMB'] },
    ]);
    expect(draftFromAuthor({ author_id: 2, affiliations: ['MRC LMB'] }, staged).instChoices).toEqual([2]);
    expect(draftFromAuthor({ author_id: 1, affiliations: ['Caltech'] }, staged).instChoices).toEqual([1]);
  });

  test('matches an affiliation that differs only by surrounding whitespace', () => {
    // stagedInstitutionsFromAuthors trims when deduplicating, so the lookup has to too
    // or an author whose string has a stray space matches nothing.
    const staged = stagedInstitutionsFromAuthors([{ author_id: 1, affiliations: ['Caltech'] }]);
    expect(draftFromAuthor({ author_id: 1, affiliations: ['  Caltech  '] }, staged).instChoices).toEqual([1]);
  });

  test('ticks every affiliation an author lists, the first supplying the address', () => {
    const staged = stagedInstitutionsFromAuthors([
      { author_id: 1, affiliations: ['Caltech', 'HHMI'] },
    ]);
    expect(draftFromAuthor({ author_id: 1, affiliations: ['HHMI', 'Caltech'] }, staged))
      .toMatchObject({ instChoices: [2, 1], addressInst: 2, oldInstChoices: [] });
  });

  test('leaves the choice empty with no affiliation, no match, or no staged list', () => {
    const staged = stagedInstitutionsFromAuthors([{ author_id: 1, affiliations: ['Caltech'] }]);
    expect(draftFromAuthor({ author_id: 1 }, staged).instChoices).toEqual([]);
    expect(draftFromAuthor({ author_id: 1, affiliations: ['Nowhere'] }, staged).instChoices).toEqual([]);
    expect(draftFromAuthor({ author_id: 1, affiliations: ['Caltech'] }).instChoices).toEqual([]);
  });

  test('never guesses an old institution', () => {
    // The paper says where someone is, never where they used to be.
    const staged = stagedInstitutionsFromAuthors([{ author_id: 1, affiliations: ['Caltech'] }]);
    expect(draftFromAuthor({ author_id: 1, affiliations: ['Caltech'] }, staged).oldInstChoices)
      .toEqual([]);
  });
});

describe('validateDraft', () => {
  const staged = stagedInstitutionsFromAuthors([
    { author_id: 1, affiliations: ['Caltech', 'HHMI'] },
  ]);
  const createDraft = (over = {}) => ({
    ...draftFromAuthor({ author_id: 1, name: 'Ann Doe', first_name: 'Ann', last_name: 'Doe' }),
    mode: 'create',
    instChoices: [1],
    ...over,
  });

  test('a fully filled create draft has no errors', () => {
    expect(validateDraft(createDraft(), staged)).toEqual([]);
  });

  test('requires a last name', () => {
    // person_editor.cgi refuses the same thing ("No lastname chosen for AID"), and
    // PersonNameSchemaCreate rejects a blank last_name with a 422.
    const d = createDraft();
    d.fields = { ...d.fields, last_name: '  ' };
    expect(validateDraft(d, staged)).toEqual([expect.stringMatching(/last name/i)]);
  });

  test('requires a display name', () => {
    const d = createDraft();
    d.fields = { ...d.fields, display_name: '' };
    expect(validateDraft(d, staged)).toEqual([expect.stringMatching(/display name/i)]);
  });

  test('allows a create with no institution at all', () => {
    // PersonSchemaPost makes institutions optional, and plenty of authors give no
    // affiliation the curator can vouch for. person_editor.cgi demanded one; ABC
    // does not, and neither does this.
    expect(validateDraft(createDraft({ instChoices: [] }), staged)).toEqual([]);
    expect(validateDraft(createDraft({ instChoices: [], oldInstChoices: [2] }), staged))
      .toEqual([]);
  });

  test('rejects the same institution as both current and old', () => {
    // Both dropdowns draw from the same staged list, so this is now a click away.
    // For a person being created it is self-contradictory, and it would post two
    // person_institution rows with the same name, one of them already retired.
    expect(validateDraft(createDraft({ instChoices: [1], oldInstChoices: [1] }), staged))
      .toEqual([expect.stringMatching(/same institution|current and old/i)]);
  });

  test('allows different institutions as current and old', () => {
    expect(validateDraft(createDraft({ instChoices: [1], oldInstChoices: [2] }), staged)).toEqual([]);
  });

  test('rejects an orcid containing a colon, which would make an invalid curie', () => {
    // PersonCrossReferenceSchemaCreate demands exactly one colon, and the payload
    // already supplies the ORCID: prefix.
    const d = createDraft();
    d.fields = { ...d.fields, orcid: 'ORCID:0000-0002' };
    expect(validateDraft(d, staged)).toEqual([expect.stringMatching(/orcid/i)]);
  });

  test('rejects a chosen institution whose name has been blanked out', () => {
    const blanked = staged.map((s) => (s.number === 1 ? { ...s, institution: '  ' } : s));
    expect(validateDraft(createDraft(), blanked))
      .toEqual([expect.stringMatching(/institution/i)]);
  });

  test('rejects an institution choice that names no staged object', () => {
    expect(validateDraft(createDraft({ instChoices: [99] }), staged))
      .toEqual([expect.stringMatching(/institution/i)]);
  });

  test('link and none drafts are never invalid', () => {
    // Linking an existing person is a PATCH; none of the create rules apply.
    expect(validateDraft({ ...createDraft(), mode: 'link', instChoices: [] }, staged)).toEqual([]);
    expect(validateDraft(draftFromAuthor({ author_id: 1 }), staged)).toEqual([]);
  });

  test('reports every problem at once rather than stopping at the first', () => {
    const d = createDraft({ instChoices: [99] });
    d.fields = { ...d.fields, last_name: '', display_name: '' };
    expect(validateDraft(d, staged)).toHaveLength(3);
  });
});

describe('buildPersonPayload', () => {
  const NOW = '2026-09-15T12:00:00.000Z';
  const staged = [
    {
      ...stagedInstitutionsFromAuthors([{ author_id: 1, affiliations: ['Caltech'] }])[0],
      institution: 'Caltech',
      street: '1200 E California Blvd',
      city: 'Pasadena',
      state: 'CA',
      postal_code: '91125',
      country: '233',
      webpage: 'https://caltech.edu',
      comment: 'seen on the 2019 paper',
    },
    { ...stagedInstitutionsFromAuthors([{ author_id: 1, affiliations: ['MRC LMB'] }])[0], number: 2, institution: 'MRC LMB' },
  ];
  const draft = () => ({
    ...draftFromAuthor({
      author_id: 1, name: 'Ann J Doe', first_name: 'Ann', last_name: 'Doe',
      orcid: 'ORCID:0000-0002-1825-0097',
    }),
    mode: 'create',
    instChoices: [1],
  });

  test('sends the display name and a primary name row', () => {
    const p = buildPersonPayload(draft(), staged, NOW);
    expect(p.display_name).toBe('Ann J Doe');
    expect(p.names).toEqual([
      { first_name: 'Ann', middle_name: null, last_name: 'Doe', is_primary: true },
    ]);
  });

  test('re-applies the ORCID prefix to the bare id', () => {
    expect(buildPersonPayload(draft(), staged, NOW).cross_references)
      .toEqual([{ curie: 'ORCID:0000-0002-1825-0097' }]);
  });

  test('omits cross_references entirely when there is no orcid', () => {
    const d = draft();
    d.fields = { ...d.fields, orcid: '' };
    expect(buildPersonPayload(d, staged, NOW)).not.toHaveProperty('cross_references');
  });

  test('takes the address, webpage and comment from the current institution', () => {
    const p = buildPersonPayload(draft(), staged, NOW);
    expect(p.street_address).toBe('1200 E California Blvd');
    expect(p.city).toBe('Pasadena');
    expect(p.state).toBe('CA');
    expect(p.postal_code).toBe('91125');
    expect(p.country).toBe(233);
    expect(p.webpage).toEqual(['https://caltech.edu']);
    expect(p.notes).toEqual([{ note: 'seen on the 2019 paper' }]);
  });

  test('marks old institutions with date_made_old_institution and leaves the current one unmarked', () => {
    const p = buildPersonPayload({ ...draft(), instChoices: [1], oldInstChoices: [2] }, staged, NOW);
    expect(p.institutions).toEqual([
      { institution: 'Caltech' },
      { institution: 'MRC LMB', date_made_old_institution: NOW },
    ]);
  });

  test('an old-only draft sends no address, since the address follows the current institution', () => {
    const p = buildPersonPayload({ ...draft(), instChoices: [], oldInstChoices: [1] }, staged, NOW);
    expect(p.institutions).toEqual([{ institution: 'Caltech', date_made_old_institution: NOW }]);
    expect(p).not.toHaveProperty('city');
    expect(p).not.toHaveProperty('street_address');
  });

  test('includes an email only when one was entered', () => {
    const d = draft();
    expect(buildPersonPayload(d, staged, NOW)).not.toHaveProperty('emails');
    d.fields = { ...d.fields, email: 'ann@caltech.edu' };
    expect(buildPersonPayload(d, staged, NOW).emails).toEqual([{ email_address: 'ann@caltech.edu' }]);
  });

  test('never sends active_status or privacy, leaving the server defaults alone', () => {
    const p = buildPersonPayload(draft(), staged, NOW);
    expect(p).not.toHaveProperty('active_status');
    expect(p).not.toHaveProperty('privacy');
  });
});

describe('buildCommitPlan', () => {
  const NOW = '2026-09-15T12:00:00.000Z';
  const staged = [{
    ...stagedInstitutionsFromAuthors([{ author_id: 1, affiliations: ['Caltech'] }])[0],
    lab: 'WB:WBPerson1234', labLabel: 'PS — Sternberg',
  }];
  const base = (over) => ({
    ...draftFromAuthor({ author_id: 41, name: 'Ann Doe', first_name: 'Ann', last_name: 'Doe' }),
    ...over,
  });

  test('skips untouched drafts entirely', () => {
    expect(buildCommitPlan([base()], staged, NOW)).toEqual([]);
  });

  test('a link draft is a single author patch', () => {
    const plan = buildCommitPlan(
      [base({ mode: 'link', selectedPerson: { curie: 'AGRKB:101000000000012' } })], staged, NOW,
    );
    expect(plan).toHaveLength(1);
    expect(plan[0].personCurie).toBe('AGRKB:101000000000012');
    expect(plan[0].steps.map((s) => s.kind)).toEqual(['linkAuthor']);
    expect(plan[0].steps[0].author_id).toBe(41);
  });

  test('a create draft creates the person, links the lab, then patches the author', () => {
    // laboratory_person cannot be nested in PersonSchemaPost, so the lab link is a
    // separate call that can only run once the person exists.
    const plan = buildCommitPlan([base({ mode: 'create', instChoices: [1] })], staged, NOW);
    expect(plan[0].steps.map((s) => s.kind)).toEqual(['createPerson', 'linkLab', 'linkAuthor']);
    expect(plan[0].personCurie).toBe(null);
    expect(plan[0].steps[1].laboratory_curie).toBe('WB:WBPerson1234');
  });

  test('omits the lab step when the chosen institution has no lab', () => {
    const noLab = [{ ...staged[0], lab: null }];
    const plan = buildCommitPlan([base({ mode: 'create', instChoices: [1] })], noLab, NOW);
    expect(plan[0].steps.map((s) => s.kind)).toEqual(['createPerson', 'linkAuthor']);
  });

  test('a retry after the person was already created does not create a second one', () => {
    // The decisive rule: MATI's counter does not roll back, so re-running the
    // create after a failed lab link or author patch would burn another AGRKB id
    // and leave a duplicate person behind.
    const plan = buildCommitPlan(
      [base({ mode: 'create', instChoices: [1], createdPersonCurie: 'AGRKB:101000000000441' })],
      staged, NOW,
    );
    expect(plan[0].steps.map((s) => s.kind)).toEqual(['linkLab', 'linkAuthor']);
    expect(plan[0].personCurie).toBe('AGRKB:101000000000441');
  });

  test('carries the built person payload on the create step', () => {
    const plan = buildCommitPlan([base({ mode: 'create', instChoices: [1] })], staged, NOW);
    expect(plan[0].steps[0].payload.display_name).toBe('Ann Doe');
    expect(plan[0].steps[0].payload.institutions).toEqual([{ institution: 'Caltech' }]);
  });

  test('plans each author separately and keeps them in order', () => {
    const plan = buildCommitPlan([
      base({ authorId: 41, mode: 'create', instChoices: [1] }),
      base({ authorId: 42 }),
      base({ authorId: 43, mode: 'link', selectedPerson: { curie: 'AGRKB:101000000000012' } }),
    ], staged, NOW);
    expect(plan.map((p) => p.authorId)).toEqual([41, 43]);
  });

  test('handles no drafts at all', () => {
    expect(buildCommitPlan([], staged, NOW)).toEqual([]);
    expect(buildCommitPlan(null, staged, NOW)).toEqual([]);
  });
});

describe('appendStagedInstitution', () => {
  const seeded = stagedInstitutionsFromAuthors([{ author_id: 1, affiliations: ['Caltech'] }]);

  test('adds a blank entry numbered after the existing ones', () => {
    // Not every person's institution appears in this paper's affiliations, so the
    // curator has to be able to stage a place the extraction never saw.
    const next = appendStagedInstitution(seeded);
    expect(next).toHaveLength(2);
    expect(next[1]).toMatchObject({ number: 2, institution: '', raw: '', lab: null });
  });

  test('leaves the existing entries untouched', () => {
    const next = appendStagedInstitution(seeded);
    expect(next[0]).toEqual(seeded[0]);
  });

  test('numbers past the highest in use rather than by array length', () => {
    // Numbers are how an author's draft refers to an institution, so reusing one
    // would silently repoint a choice at a different place.
    const gapped = [{ ...seeded[0], number: 5 }];
    expect(appendStagedInstitution(gapped)[1].number).toBe(6);
  });

  test('starts at 1 when nothing is staged yet', () => {
    expect(appendStagedInstitution([])[0].number).toBe(1);
    expect(appendStagedInstitution(null)[0].number).toBe(1);
  });
});

describe('buildCommitPlan — not redoing work already committed', () => {
  const NOW = '2026-09-16T12:00:00.000Z';
  const staged = [{
    ...stagedInstitutionsFromAuthors([{ author_id: 1, affiliations: ['Caltech'] }])[0],
    lab: 'WB:WBPerson1234', labLabel: 'PS',
  }];
  const base = (over) => ({
    ...draftFromAuthor({ author_id: 41, name: 'Ann Doe', first_name: 'Ann', last_name: 'Doe' }),
    ...over,
  });

  test('skips a link whose person is already the committed one', () => {
    // Committing again after adding a fourth author must not re-send the three
    // already done.
    expect(buildCommitPlan([base({
      mode: 'link',
      selectedPerson: { curie: 'AGRKB:12' },
      committedPersonCurie: 'AGRKB:12',
    })], staged, NOW)).toEqual([]);
  });

  test('re-plans a link the curator has pointed at a different person', () => {
    // Replacing an existing link is exactly what should still go through.
    const plan = buildCommitPlan([base({
      mode: 'link',
      selectedPerson: { curie: 'AGRKB:99' },
      committedPersonCurie: 'AGRKB:12',
    })], staged, NOW);
    expect(plan).toHaveLength(1);
    expect(plan[0].personCurie).toBe('AGRKB:99');
  });

  test('skips a create whose person was already created and linked', () => {
    expect(buildCommitPlan([base({
      mode: 'create',
      instChoices: [1],
      createdPersonCurie: 'AGRKB:441',
      committedPersonCurie: 'AGRKB:441',
    })], staged, NOW)).toEqual([]);
  });

  test('still plans a create whose person exists but was never linked', () => {
    // Partial failure: the person was minted, the link failed. The create step is
    // gone but the rest must still run.
    const plan = buildCommitPlan([base({
      mode: 'create', instChoices: [1], createdPersonCurie: 'AGRKB:441',
    })], staged, NOW);
    expect(plan[0].steps.map((s) => s.kind)).toEqual(['linkLab', 'linkAuthor']);
  });

  test('omits the lab step when that lab is already linked to this person', () => {
    // laboratory_person has no unique constraint, so a second POST of the same pair
    // silently creates a duplicate row.
    const plan = buildCommitPlan([base({
      mode: 'create',
      instChoices: [1],
      createdPersonCurie: 'AGRKB:441',
      labsLinked: ['WB:WBPerson1234'],
    })], staged, NOW);
    expect(plan[0].steps.map((s) => s.kind)).toEqual(['linkAuthor']);
  });

  test('plans the lab step again when the chosen institution now names a different lab', () => {
    const plan = buildCommitPlan([base({
      mode: 'create',
      instChoices: [1],
      createdPersonCurie: 'AGRKB:441',
      labsLinked: ['WB:WBPersonOTHER'],
    })], staged, NOW);
    expect(plan[0].steps.map((s) => s.kind)).toEqual(['linkLab', 'linkAuthor']);
  });
});

describe('parseAffiliation', () => {
  // Best-effort only. Every field it fills is one the curator would otherwise retype,
  // and every field it cannot place is left blank rather than guessed -- a wrong
  // prefill is worse than an empty one, because it has to be noticed before it is
  // fixed.
  test('reads a full US affiliation, the rest becoming the street', () => {
    expect(parseAffiliation('Division of Biology, Caltech, Pasadena, CA 91125, USA'))
      .toEqual({
        street: 'Division of Biology\nCaltech',
        city: 'Pasadena', state: 'CA', postal_code: '91125', country: 'USA',
      });
  });

  test('reads a country and city with no postal code', () => {
    expect(parseAffiliation('MRC Laboratory of Molecular Biology, Cambridge, UK'))
      .toEqual({
        street: 'MRC Laboratory of Molecular Biology',
        city: 'Cambridge', state: '', postal_code: '', country: 'UK',
      });
  });

  test('keeps the order of the segments it puts in the street', () => {
    // These are address lines, so "Division of Biology, Caltech" must not come back
    // reversed or re-sorted -- the order is the address.
    expect(parseAffiliation('Room 216, Kerckhoff, Caltech, Pasadena, CA 91125, USA').street)
      .toBe('Room 216\nKerckhoff\nCaltech');
  });

  test('reads a UK postcode', () => {
    expect(parseAffiliation('Wellcome Trust, Hinxton, CB10 1SA, United Kingdom'))
      .toMatchObject({ city: 'Hinxton', postal_code: 'CB10 1SA', country: 'United Kingdom' });
  });

  test('reads a bare US zip with no state', () => {
    expect(parseAffiliation('Harvard Medical School, Boston, 02115, USA'))
      .toMatchObject({ city: 'Boston', postal_code: '02115', country: 'USA' });
  });

  test('takes a bare two-letter state only when it is a real US state', () => {
    expect(parseAffiliation('Some Lab, Pasadena, CA, USA')).toMatchObject({ city: 'Pasadena', state: 'CA' });
    // ZZ is not a state, so it must not be mistaken for one -- it falls through to city.
    expect(parseAffiliation('Some Lab, Springfield, ZZ, USA')).toMatchObject({ state: '' });
  });

  test('puts a lone segment in the street, with no city to guess at', () => {
    expect(parseAffiliation('Caltech'))
      .toEqual({ street: 'Caltech', city: '', state: '', postal_code: '', country: '' });
    expect(parseAffiliation('HHMI'))
      .toEqual({ street: 'HHMI', city: '', state: '', postal_code: '', country: '' });
  });

  test('never consumes the only segment as a city', () => {
    // "Caltech, USA" leaves one segment once the country is taken. That segment is the
    // place, not the city it sits in, so it becomes the street instead.
    expect(parseAffiliation('Caltech, USA')).toEqual({
      street: 'Caltech', city: '', state: '', postal_code: '', country: 'USA',
    });
  });

  test('ignores a trailing contact email', () => {
    // PubMed affiliations routinely end with "Electronic address: ...".
    expect(parseAffiliation('Caltech, Pasadena, CA 91125, USA. Electronic address: ann@caltech.edu'))
      .toMatchObject({ city: 'Pasadena', state: 'CA', postal_code: '91125', country: 'USA' });
  });

  test('handles blank and missing input', () => {
    const empty = { street: '', city: '', state: '', postal_code: '', country: '' };
    expect(parseAffiliation('')).toEqual(empty);
    expect(parseAffiliation(null)).toEqual(empty);
    expect(parseAffiliation(undefined)).toEqual(empty);
  });
});

describe('parseAffiliation city, state and postal code', () => {
  test.each([
    ['Dept A, Kyushu University, Fukuoka 812-8582, Japan.', 'Fukuoka', '', '812-8582'],
    ['Dept A, Kyushu University, Fukuoka, 812-8582, Japan', 'Fukuoka', '', '812-8582'],
    ['Institut Pasteur, 75015 Paris, France', 'Paris', '', '75015'],
    ['University of Tübingen, D-72076 Tübingen, Germany', 'Tübingen', '', 'D-72076'],
    ['Vrije Universiteit, 1081 HV Amsterdam, The Netherlands', 'Amsterdam', '', '1081 HV'],
    ['Karolinska Institutet, SE-171 77 Stockholm, Sweden', 'Stockholm', '', 'SE-171 77'],
    ['University of Copenhagen, 2200 Copenhagen, Denmark', 'Copenhagen', '', '2200'],
    ['University of Cambridge, Cambridge CB2 1QN, UK', 'Cambridge', '', 'CB2 1QN'],
    ['Peking University, Beijing 100871, China', 'Beijing', '', '100871'],
    ['University of Toronto, Toronto, ON M5S 3E1, Canada', 'Toronto', 'ON', 'M5S 3E1'],
    ['University of Toronto, Toronto, Ontario, Canada', 'Toronto', 'Ontario', ''],
    ['Monash University, Melbourne, Victoria 3800, Australia', 'Melbourne', 'Victoria', '3800'],
    ['Caltech, Pasadena CA 91125, USA', 'Pasadena', 'CA', '91125'],
    ['MIT, Cambridge, Massachusetts 02139, USA', 'Cambridge', 'Massachusetts', '02139'],
    ['Dept A, Columbia University, New York, USA', 'New York', '', ''],
    ['Southern Medical University, Guangzhou, 510515, Guangdong, China', 'Guangzhou', 'Guangdong', '510515'],
    ['Nantong University, Nantong, Jiangsu Province, China', 'Nantong', 'Jiangsu Province', ''],
    ['University of Oxford, Oxford OX1 3RE, England, UK', 'Oxford', 'England', 'OX1 3RE'],
    ['Carleton University, Ottawa, Ontario, Canada K1S 5B6', 'Ottawa', 'Ontario', 'K1S 5B6'],
    ['Anhui University, Hefei 230012, P. R. China', 'Hefei', '', '230012'],
    ['Washington University, St. Louis, Missouri 63110, USA', 'St. Louis', 'Missouri', '63110'],
    ['Columbia University, New York, New York 10027, USA', 'New York', 'New York', '10027'],
  ])('%s', (raw, city, state, postal_code) => {
    expect(parseAffiliation(raw)).toMatchObject({ city, state, postal_code });
  });

  test.each([
    ['University of Ljubljana, Ljubljana, Slovenia.', 'Slovenia'],
    ['Anhui University, Hefei 230012, P. R. China', 'China'],
    ["Anhui University, Hefei, People's Republic of China", 'China'],
    ['Carleton University, Ottawa, Ontario, Canada K1S 5B6', 'Canada'],
  ])('reads the country of %s', (raw, country) => {
    expect(parseAffiliation(raw).country).toBe(country);
  });

  test('does not read a street or box number as a postal code', () => {
    expect(parseAffiliation('Some Lab, 1000 Main Street, USA').postal_code).toBe('');
    expect(parseAffiliation('Some Lab, PO Box 1234, Norway').postal_code).toBe('');
  });

  test('does not read an institution as the city', () => {
    expect(parseAffiliation('Dept A, University of Oslo, Norway'))
      .toMatchObject({ city: '', street: 'Dept A\nUniversity of Oslo' });
  });
});

describe('stagedCountryPatch', () => {
  const terms = [
    { value: 1, label: 'Japan', synonyms: ['JP'] },
    { value: 2, label: 'United States of America', synonyms: ['USA'] },
    { value: 3, label: 'France', synonyms: [] },
    { value: 4, label: 'Canada', synonyms: [] },
    { value: 5, label: 'Korea', is_obsolete: true, synonyms: [] },
  ];
  const stage = (raw) => stagedInstitutionsFromAuthors([{ affiliations: [raw] }])[0];

  test('fills in the Kyushu example', () => {
    const inst = stage('Department of Clinical Chemistry and Laboratory Medicine, Kyushu University '
      + 'Graduate School of Medical Sciences, Fukuoka 812-8582, Japan.');
    expect({ ...inst, ...stagedCountryPatch(inst, terms) }).toMatchObject({
      institution: 'Kyushu University Graduate School of Medical Sciences; Fukuoka, Japan',
      street: 'Department of Clinical Chemistry and Laboratory Medicine\n'
        + 'Kyushu University Graduate School of Medical Sciences',
      city: 'Fukuoka', state: '', postal_code: '812-8582', country: '1', countryText: '',
    });
  });

  test('fills in the Caltech example, with the country list\'s name', () => {
    const inst = stage('Division of Biology, California Institute of Technology, Pasadena, CA 91125, USA.');
    expect({ ...inst, ...stagedCountryPatch(inst, terms) }).toMatchObject({
      institution: 'California Institute of Technology; Pasadena CA, United States of America',
      street: 'Division of Biology\nCalifornia Institute of Technology',
      city: 'Pasadena', state: 'CA', postal_code: '91125', country: '2',
    });
  });

  test('leaves Cedex out of the institution but not the city', () => {
    const inst = stage('Institut Pasteur, 75724 Paris Cedex 15, France');
    expect(inst.city).toBe('Paris Cedex 15');
    expect(stagedCountryPatch(inst, terms).institution).toBe('Institut Pasteur; Paris, France');
  });

  test('does not take a street for the institution', () => {
    const inst = stage('Mount Sinai Hospital, 600 University Avenue, Toronto, ON M5G 1X5, Canada');
    expect(stagedCountryPatch(inst, terms).institution).toBe('Mount Sinai Hospital; Toronto ON, Canada');
  });

  test.each([
    ['Austrian example', 'Austrian Center of Biological Resources and Applied Mycology, Institute of Applied '
      + 'Microbiology, University of Natural Resources and Applied Life Sciences, Vienna, Austria.',
    'University of Natural Resources and Applied Life Sciences; Vienna, Austria'],
    ['college', 'College of Life Sciences, Zhejiang University, Hangzhou 310058, China',
      'Zhejiang University; Hangzhou, China'],
    ['hospital', 'Department of Ophthalmology, Zhongshan Hospital, Fudan University, Shanghai, China',
      'Fudan University; Shanghai, China'],
  ])('uses the university when an institute, college or hospital is beside it (%s)', (_, raw, want) => {
    const more = [...terms, { value: 6, label: 'Austria', synonyms: [] }, { value: 7, label: 'China', synonyms: [] }];
    expect(stagedCountryPatch(stage(raw), more).institution).toBe(want);
  });

  test('reads a Korean postal code off the city', () => {
    const more = [...terms, { value: 8, label: 'Republic of Korea', synonyms: [] }];
    const inst = stage('Department of Biology, Institute of Basic Sciences, Seoul 136-742, Republic of Korea.');
    expect(inst).toMatchObject({ city: 'Seoul', postal_code: '136-742' });
    expect(stagedCountryPatch(inst, more).institution)
      .toBe('Institute of Basic Sciences; Seoul, Republic of Korea');
  });

  test.each([
    ['two universities', 'University of Kyoto, University of Tokyo, Tokyo, Japan'],
    ['two parts name one, neither a university', 'Institute of Genetics, Tokyo Hospital, Tokyo, Japan'],
    ['no part names one', 'Some Lab, Tokyo, Japan'],
    ['there is no city', 'University of Tokyo, Japan'],
  ])('sets only the country, keeping the whole line, when %s', (_, raw) => {
    expect(stagedCountryPatch(stage(raw), terms)).toEqual({ country: '1', countryText: '' });
  });

  test('keeps an institution the curator already edited', () => {
    const inst = { ...stage('Caltech Institute, Pasadena, CA 91125, USA'), institution: 'Caltech' };
    expect(stagedCountryPatch(inst, terms)).toEqual({ country: '2', countryText: '' });
  });

  test('is null with no country text, an unknown or obsolete one, or one already set', () => {
    expect(stagedCountryPatch(stage('Caltech, Pasadena, CA'), terms)).toBe(null);
    expect(stagedCountryPatch(stage('Seoul National University, Seoul, Korea'), terms)).toBe(null);
    expect(stagedCountryPatch({ ...stage('University of Tokyo, Tokyo, Japan'), country: '1' }, terms)).toBe(null);
  });
});

describe('author-person workflow statuses', () => {
  test('are the four author-person curation states, Done being complete', () => {
    expect(AUTHOR_PERSON_STATUSES.map((s) => s.atp)).toEqual(
      ['ATP:0000109', 'ATP:0000377', 'ATP:0000376', 'ATP:0000378'],
    );
    expect(AUTHOR_PERSON_DONE).toBe('ATP:0000378');
  });
});

describe('allAuthorsConnected', () => {
  const draft = (over) => ({
    ...draftFromAuthor({ author_id: 41, name: 'Ann Doe', last_name: 'Doe' }),
    ...over,
  });

  test('true when every author is already linked', () => {
    expect(allAuthorsConnected([draft({ isLinked: true }), draft({ isLinked: true })])).toBe(true);
  });

  test('counts staged links and creates as connected, since Commit will make them', () => {
    expect(allAuthorsConnected([
      draft({ isLinked: true }),
      draft({ mode: 'link', selectedPerson: { curie: 'AGRKB:1' } }),
      draft({ mode: 'create' }),
    ])).toBe(true);
  });

  test('false while any author is left with no person', () => {
    expect(allAuthorsConnected([draft({ isLinked: true }), draft()])).toBe(false);
  });

  test('a staged unlink with nothing replacing it leaves that author unconnected', () => {
    expect(allAuthorsConnected([draft({ isLinked: true, pendingUnlink: true })])).toBe(false);
  });

  test('a staged unlink replaced by a new link is still connected', () => {
    expect(allAuthorsConnected([draft({
      isLinked: true, pendingUnlink: true, mode: 'link', selectedPerson: { curie: 'AGRKB:2' },
    })])).toBe(true);
  });

  test('link mode without a chosen person does not count', () => {
    expect(allAuthorsConnected([draft({ mode: 'link', selectedPerson: null })])).toBe(false);
  });

  test('a paper with no authors counts as connected, so it can be marked Done', () => {
    // Sort grants "needed" with no regard to authors, so a zero-author paper must be
    // closable the same way an all-linked one is.
    expect(allAuthorsConnected([])).toBe(true);
  });
});

describe('buildCommitPlan — staged removals', () => {
  const NOW = '2026-11-10T12:00:00.000Z';
  const draft = (authorId, over) => ({
    ...draftFromAuthor({ author_id: authorId, name: 'Ann Doe', last_name: 'Doe', person_id: 7 }),
    ...over,
  });

  test('a staged unlink with no replacement is a single unlink step', () => {
    const plan = buildCommitPlan([draft(41, { pendingUnlink: true })], [], NOW);
    expect(plan).toEqual([{
      kind: 'unlink',
      authorId: 41,
      personCurie: null,
      steps: [{ kind: 'unlinkAuthor', author_id: 41 }],
    }]);
  });

  test('a linked author with no staged unlink plans nothing', () => {
    expect(buildCommitPlan([draft(41)], [], NOW)).toEqual([]);
  });

  test('a staged unlink replaced by a link unlinks first, then links', () => {
    const plan = buildCommitPlan([draft(41, {
      pendingUnlink: true, mode: 'link', selectedPerson: { curie: 'AGRKB:9' },
    })], [], NOW);
    expect(plan.map((p) => [p.kind, p.authorId])).toEqual([['unlink', 41], ['link', 41]]);
  });

  test('a swap frees both people before either is linked', () => {
    // 1 holds P and 2 holds Q; the curator swaps them. Replacement PATCHes alone would
    // each be refused by uq_author_ref_person while the other author still held its
    // person.
    const plan = buildCommitPlan([
      draft(1, { pendingUnlink: true, mode: 'link', selectedPerson: { curie: 'AGRKB:Q' } }),
      draft(2, { pendingUnlink: true, mode: 'link', selectedPerson: { curie: 'AGRKB:P' } }),
    ], [], NOW);
    expect(plan.map((p) => [p.kind, p.authorId, p.personCurie])).toEqual([
      ['unlink', 1, null], ['unlink', 2, null], ['link', 1, 'AGRKB:Q'], ['link', 2, 'AGRKB:P'],
    ]);
  });

  test('a chain frees every person before any is linked', () => {
    const plan = buildCommitPlan([
      draft(1, { pendingUnlink: true, mode: 'link', selectedPerson: { curie: 'AGRKB:Q' } }),
      draft(2, { pendingUnlink: true, mode: 'create' }),
    ], [], NOW);
    expect(plan.map((p) => [p.kind, p.authorId])).toEqual([
      ['unlink', 1], ['unlink', 2], ['link', 1], ['create', 2],
    ]);
  });

  test('each staged stub removal deletes that person-only row', () => {
    const plan = buildCommitPlan([], [], NOW, [501, 502]);
    expect(plan).toEqual([
      { kind: 'removeStub', authorId: 501, personCurie: null, steps: [{ kind: 'deleteAuthorRow', author_id: 501 }] },
      { kind: 'removeStub', authorId: 502, personCurie: null, steps: [{ kind: 'deleteAuthorRow', author_id: 502 }] },
    ]);
  });

  test('frees people before anything links them: unlinks, stub removals, then links', () => {
    // uq_author_ref_person allows a person once per paper, so moving a person from one
    // author to another only works if the old link is gone before the new one is made.
    const plan = buildCommitPlan([
      draft(1, { isLinked: false, existingPersonId: null, mode: 'link', selectedPerson: { curie: 'AGRKB:7' } }),
      draft(2, { pendingUnlink: true, mode: 'link', selectedPerson: { curie: 'AGRKB:8' } }),
      draft(3, { pendingUnlink: true }),
    ], [], NOW, [900]);
    expect(plan.map((p) => [p.kind, p.authorId])).toEqual([
      ['unlink', 2], ['unlink', 3], ['removeStub', 900], ['link', 1], ['link', 2],
    ]);
  });

  test('link and create plans say which they are', () => {
    const plan = buildCommitPlan([
      draft(1, { isLinked: false, mode: 'create' }),
      draft(2, { isLinked: false, mode: 'link', selectedPerson: { curie: 'AGRKB:3' } }),
    ], [], NOW);
    expect(plan.map((p) => p.kind).sort()).toEqual(['create', 'link']);
  });
});

describe('relinking the same person, and one person on two authors', () => {
  const NOW = '2026-11-10T12:00:00.000Z';
  const linked = (authorId, curie, over) => ({
    ...draftFromAuthor({ author_id: authorId, name: 'Ann Doe', last_name: 'Doe', person_id: 7 }),
    existingPersonCurie: curie,
    ...over,
  });
  const open = (authorId, over) => ({
    ...draftFromAuthor({ author_id: authorId, name: 'Bo Roe', last_name: 'Roe' }),
    ...over,
  });
  const authors = [
    { author_id: 1, author_order: 1, name: 'Ann Doe' },
    { author_id: 2, author_order: 2, name: 'Bo Roe' },
    { author_id: 3, author_order: 3, name: 'Cy Poe' },
  ];

  test('unlink then relink of the same person is recognised and plans nothing', () => {
    const d = linked(1, 'AGRKB:1', {
      pendingUnlink: true, mode: 'link', selectedPerson: { curie: 'AGRKB:1', name: 'Ann' },
    });
    expect(relinksSamePerson(d)).toBe(true);
    expect(buildCommitPlan([d], [], NOW)).toEqual([]);
  });

  test('unlink then link of a different person is still a replacement', () => {
    const d = linked(1, 'AGRKB:1', {
      pendingUnlink: true, mode: 'link', selectedPerson: { curie: 'AGRKB:2', name: 'B' },
    });
    expect(relinksSamePerson(d)).toBe(false);
    expect(buildCommitPlan([d], [], NOW).map((p) => p.kind)).toEqual(['unlink', 'link']);
  });

  test('two authors staged to the same person are both flagged', () => {
    const drafts = {
      1: open(1, { mode: 'link', selectedPerson: { curie: 'AGRKB:9', name: '' } }),
      2: open(2, { mode: 'link', selectedPerson: { curie: 'AGRKB:9', name: '' } }),
      3: open(3),
    };
    const errors = duplicatePersonErrors(authors, drafts);
    expect(Object.keys(errors).sort()).toEqual(['1', '2']);
    expect(errors[1][0]).toMatch(/AGRKB:9 is also on author 2\. Bo Roe/);
  });

  test('staging a person another author keeps a link to is flagged', () => {
    const drafts = {
      1: linked(1, 'AGRKB:9'),
      2: open(2, { mode: 'link', selectedPerson: { curie: 'AGRKB:9', name: '' } }),
    };
    expect(Object.keys(duplicatePersonErrors(authors, drafts)).sort()).toEqual(['1', '2']);
  });

  test('moving a person off an author whose link is staged for removal is allowed', () => {
    const drafts = {
      1: linked(1, 'AGRKB:9', { pendingUnlink: true }),
      2: open(2, { mode: 'link', selectedPerson: { curie: 'AGRKB:9', name: '' } }),
    };
    expect(duplicatePersonErrors(authors, drafts)).toEqual({});
  });

  test('distinct people and creates are never flagged', () => {
    const drafts = {
      1: linked(1, 'AGRKB:1'),
      2: open(2, { mode: 'link', selectedPerson: { curie: 'AGRKB:2', name: '' } }),
      3: open(3, { mode: 'create' }),
    };
    expect(duplicatePersonErrors(authors, drafts)).toEqual({});
  });
});

describe('suggestWorkflowStatus', () => {
  const NOW = '2026-11-12T12:00:00.000Z';
  const NEEDED = 'ATP:0000109';
  const linked = (authorId, curie, over) => ({
    ...draftFromAuthor({ author_id: authorId, name: 'Ann Doe', last_name: 'Doe', person_id: 7 }),
    existingPersonCurie: curie,
    ...over,
  });
  const open = (authorId, over) => ({
    ...draftFromAuthor({ author_id: authorId, name: 'Bo Roe', last_name: 'Roe' }),
    ...over,
  });
  const pick = (curie) => ({ mode: 'link', selectedPerson: { curie, name: '' } });
  const suggest = (drafts, stored, stubs = []) => suggestWorkflowStatus(
    buildCommitPlan(drafts, [], NOW, stubs), drafts, stored,
  );

  test('nothing staged keeps the stored status, even on a fully linked paper', () => {
    expect(suggest([linked(1, 'AGRKB:1'), linked(2, 'AGRKB:2')], NEEDED)).toBe(NEEDED);
    expect(suggest([], NEEDED)).toBe(NEEDED);
  });

  test('connecting the last author selects Done', () => {
    expect(suggest([linked(1, 'AGRKB:1'), open(2, pick('AGRKB:2'))], NEEDED)).toBe(AUTHOR_PERSON_DONE);
    expect(suggest([linked(1, 'AGRKB:1'), open(2, { mode: 'create' })], NEEDED)).toBe(AUTHOR_PERSON_DONE);
  });

  test('connecting all authors overrides Blocked', () => {
    expect(suggest([open(1, pick('AGRKB:1'))], AUTHOR_PERSON_BLOCKED)).toBe(AUTHOR_PERSON_DONE);
  });

  test('a replacement on a fully linked paper is a curator action, so Done', () => {
    const drafts = [linked(1, 'AGRKB:1', { pendingUnlink: true, ...pick('AGRKB:9') }), linked(2, 'AGRKB:2')];
    expect(suggest(drafts, NEEDED)).toBe(AUTHOR_PERSON_DONE);
  });

  test('connecting some but not all authors selects In progress', () => {
    expect(suggest([open(1, pick('AGRKB:1')), open(2)], NEEDED)).toBe(AUTHOR_PERSON_IN_PROGRESS);
    expect(suggest([open(1, pick('AGRKB:1')), open(2)], AUTHOR_PERSON_DONE)).toBe(AUTHOR_PERSON_IN_PROGRESS);
  });

  test('a partial connection leaves Blocked alone', () => {
    expect(suggest([open(1, pick('AGRKB:1')), open(2)], AUTHOR_PERSON_BLOCKED)).toBe(AUTHOR_PERSON_BLOCKED);
  });

  test('a removal from Done selects In progress', () => {
    const drafts = [linked(1, 'AGRKB:1', { pendingUnlink: true }), linked(2, 'AGRKB:2')];
    expect(suggest(drafts, AUTHOR_PERSON_DONE)).toBe(AUTHOR_PERSON_IN_PROGRESS);
  });

  test('a removal from any other status leaves it alone', () => {
    const drafts = [linked(1, 'AGRKB:1', { pendingUnlink: true }), linked(2, 'AGRKB:2')];
    expect(suggest(drafts, NEEDED)).toBe(NEEDED);
    expect(suggest(drafts, AUTHOR_PERSON_BLOCKED)).toBe(AUTHOR_PERSON_BLOCKED);
    expect(suggest(drafts, AUTHOR_PERSON_IN_PROGRESS)).toBe(AUTHOR_PERSON_IN_PROGRESS);
  });

  test('removing a person who is not an author never changes the status', () => {
    const drafts = [linked(1, 'AGRKB:1')];
    expect(suggest(drafts, AUTHOR_PERSON_DONE, [501])).toBe(AUTHOR_PERSON_DONE);
    expect(suggest([open(1)], AUTHOR_PERSON_DONE, [501])).toBe(AUTHOR_PERSON_DONE);
  });

  test('removing then relinking the same person is no change', () => {
    const drafts = [linked(1, 'AGRKB:1', { pendingUnlink: true, ...pick('AGRKB:1') })];
    expect(suggest(drafts, AUTHOR_PERSON_BLOCKED)).toBe(AUTHOR_PERSON_BLOCKED);
  });
});

describe('corresponding author', () => {
  const draft = (over, author = {}) => ({
    ...draftFromAuthor({ author_id: 41, name: 'Ann Doe', last_name: 'Doe', ...author }),
    ...over,
  });

  test('a draft starts from the stored flag, unchanged', () => {
    expect(draft({}, { corresponding_author: true })).toMatchObject({ corresponding: true, correspondingStored: true });
    expect(draft({}, { corresponding_author: null })).toMatchObject({ corresponding: false, correspondingStored: false });
    expect(correspondingChanged(draft({}, { corresponding_author: true }))).toBe(false);
  });

  test('nothing is planned until the box is changed, and undoing it plans nothing again', () => {
    expect(buildCommitPlan([draft({})], [])).toEqual([]);
    expect(buildCommitPlan([draft({ corresponding: false }, { corresponding_author: false })], [])).toEqual([]);
  });

  test('a change is its own step, setting the flag either way', () => {
    expect(buildCommitPlan([draft({ corresponding: true })], [])).toEqual([{
      kind: 'corresponding',
      authorId: 41,
      personCurie: null,
      steps: [{ kind: 'setCorresponding', author_id: 41, value: true }],
    }]);
    const [plan] = buildCommitPlan([draft({ corresponding: false }, { corresponding_author: true })], []);
    expect(plan.steps).toEqual([{ kind: 'setCorresponding', author_id: 41, value: false }]);
  });

  test('works on a linked author and goes after the link changes', () => {
    const linked = draft({ corresponding: true }, { person_id: 7 });
    const creating = { ...draft({ mode: 'create', corresponding: true }), authorId: 42 };
    expect(buildCommitPlan([linked, creating], []).map((p) => [p.kind, p.authorId]))
      .toEqual([['create', 42], ['corresponding', 41], ['corresponding', 42]]);
  });

  test('is still planned when the link change itself is a no-op', () => {
    const relink = draft({
      corresponding: true, isLinked: true, pendingUnlink: true, mode: 'link',
      existingPersonCurie: 'AGRKB:7', selectedPerson: { curie: 'AGRKB:7' },
    });
    expect(buildCommitPlan([relink], []).map((p) => p.kind)).toEqual(['corresponding']);
  });

  test('does not move the suggested workflow status', () => {
    const plan = buildCommitPlan([draft({ corresponding: true })], []);
    expect(suggestWorkflowStatus(plan, [draft({ corresponding: true })], 'ATP:0000109')).toBe('ATP:0000109');
  });
});

describe('several affiliations in one string', () => {
  const OSLO = 'Department of Biosciences, University of Oslo, P.O. Box 1066, Blindern, NO-0316 Oslo, Norway';
  const NTNU = 'Department of Clinical and Molecular Medicine, Norwegian University of Science and Technology, '
    + '7491, Trondheim, Norway';
  const STOLAV = "Clinic of Laboratory Medicine, St. Olav's Hospital, Trondheim, Norway";
  const CRESCO = 'CRESCO - Centre for Embryology and Healthy Development, University of Oslo and Oslo University '
    + 'Hospital, Oslo, Norway';
  // AGRKB:101000001187885, as PubMed gives it.
  const authors = [
    { author_id: 1, author_order: 1, affiliations: [`${OSLO}.`] },
    { author_id: 6, author_order: 6, affiliations: [`${NTNU}; ${STOLAV}.`] },
    { author_id: 7, author_order: 7, affiliations: [`${NTNU}; ${STOLAV}.`] },
    { author_id: 8, author_order: 8, affiliations: [`${OSLO}; ${CRESCO}.`] },
  ];

  test('splits a ";"-joined string when every part is a whole affiliation', () => {
    expect(affiliationParts(`${NTNU}; ${STOLAV}.`)).toEqual([NTNU, `${STOLAV}.`]);
  });

  test('keeps one address written with ";" for commas whole, and parses it', () => {
    const raw = 'Fishery Survey of India; Beach Road; Visakhapatnam; Andhra Pradesh; India.';
    expect(affiliationParts(raw)).toEqual([raw]);
    const [inst] = stagedInstitutionsFromAuthors([{ author_id: 1, affiliations: [raw] }]);
    expect(inst).toMatchObject({ raw, countryText: 'India' });
    expect(inst.street).toMatch(/^Fishery Survey of India\nBeach Road/);
    expect(inst.street).not.toContain(';');
  });

  test('drops an email part rather than refusing to split', () => {
    expect(affiliationParts(`${NTNU}; Electronic address: someone@ntnu.no; ${STOLAV}`)).toEqual([NTNU, STOLAV]);
    expect(affiliationParts(`${NTNU};`)).toEqual([NTNU]);
    expect(affiliationParts(`${NTNU}; and.`)).toEqual([NTNU]);
  });

  test('gives each affiliation its own number, once per paper, with the authors who gave it', () => {
    const staged = stagedInstitutionsFromAuthors(authors);
    expect(staged.map((s) => [s.number, s.raw, s.authorOrders])).toEqual([
      [1, `${OSLO}.`, [1, 8]],
      [2, NTNU, [6, 7]],
      [3, `${STOLAV}.`, [6, 7]],
      [4, `${CRESCO}.`, [8]],
    ]);
    expect(staged[1]).toMatchObject({ city: 'Trondheim', postal_code: '7491', countryText: 'Norway' });
  });

  test('ticks all of each author\'s affiliations, the first giving the address', () => {
    const staged = stagedInstitutionsFromAuthors(authors);
    expect(authors.map((a) => draftFromAuthor(a, staged).instChoices)).toEqual([[1], [2, 3], [2, 3], [1, 4]]);
    expect(authors.map((a) => draftFromAuthor(a, staged).addressInst)).toEqual([1, 2, 2, 1]);
  });

  test('shortens each part on its own', () => {
    const terms = [{ value: 9, label: 'Norway', synonyms: [] }];
    const staged = stagedInstitutionsFromAuthors(authors);
    expect(stagedCountryPatch(staged[1], terms).institution)
      .toBe('Norwegian University of Science and Technology; Trondheim, Norway');
    expect(stagedCountryPatch(staged[2], terms).institution).toBe("St. Olav's Hospital; Trondheim, Norway");
  });
});

describe('several institutions per person', () => {
  const NOW = '2026-12-18T12:00:00.000Z';
  const inst = (number, institution, over = {}) => ({
    ...stagedInstitutionsFromAuthors([{ author_id: 1, affiliations: [institution] }])[0],
    number, institution, ...over,
  });
  const staged = [
    inst(1, 'NTNU; Trondheim, Norway', { city: 'Trondheim', lab: 'WB:LAB1' }),
    inst(2, "St. Olav's Hospital; Trondheim, Norway", { city: 'Trondheim', street: 'Clinic', lab: 'WB:LAB2' }),
    inst(3, 'NTNU; Trondheim, Norway', { lab: 'WB:LAB1' }),
    inst(4, 'University of Oslo; Oslo, Norway', { city: 'Oslo' }),
  ];
  const draft = (over) => ({
    ...draftFromAuthor({ author_id: 41, name: 'Lars Hagen', last_name: 'Hagen' }),
    mode: 'create',
    ...over,
  });

  test('toggleInstitution keeps current and old apart and moves the address along', () => {
    let d = draft({});
    d = { ...d, ...toggleInstitution(d, 1, 'current') };
    expect(d).toMatchObject({ instChoices: [1], addressInst: 1 });
    d = { ...d, ...toggleInstitution(d, 2, 'current'), addressInst: 2 };
    d = { ...d, ...toggleInstitution(d, 2, 'old') };
    expect(d).toMatchObject({ instChoices: [1], oldInstChoices: [2], addressInst: 1 });
    d = { ...d, ...toggleInstitution(d, 1, 'current') };
    expect(d).toMatchObject({ instChoices: [], addressInst: null });
    d = { ...d, ...toggleInstitution(d, 2, 'current') };
    expect(d).toMatchObject({ instChoices: [2], oldInstChoices: [], addressInst: 2 });
  });

  test('addressInstitution falls back to the first current one', () => {
    expect(addressInstitution(draft({ instChoices: [2, 1], addressInst: 1 }))).toBe(1);
    expect(addressInstitution(draft({ instChoices: [2, 1], addressInst: 4 }))).toBe(2);
    expect(addressInstitution(draft({ instChoices: [] }))).toBe(null);
  });

  test('sends every ticked institution once, and the address of the marked one', () => {
    const p = buildPersonPayload(draft({ instChoices: [1, 2, 3], oldInstChoices: [4], addressInst: 2 }), staged, NOW);
    expect(p.institutions).toEqual([
      { institution: 'NTNU; Trondheim, Norway' },
      { institution: "St. Olav's Hospital; Trondheim, Norway" },
      { institution: 'University of Oslo; Oslo, Norway', date_made_old_institution: NOW },
    ]);
    expect(p).toMatchObject({ street_address: 'Clinic', city: 'Trondheim' });
  });

  test('links the lab of every current institution once, skipping labs already linked', () => {
    const steps = (over) => buildCommitPlan([draft(over)], staged, NOW)[0].steps
      .filter((s) => s.kind === 'linkLab').map((s) => s.laboratory_curie);
    expect(steps({ instChoices: [1, 2, 3], oldInstChoices: [] })).toEqual(['WB:LAB1', 'WB:LAB2']);
    expect(steps({ instChoices: [1, 2], createdPersonCurie: 'AGRKB:441', labsLinked: ['WB:LAB1'] }))
      .toEqual(['WB:LAB2']);
    expect(steps({ instChoices: [4], oldInstChoices: [2] })).toEqual([]);
  });

  test('flags each institution ticked as both current and old', () => {
    expect(validateDraft(draft({ instChoices: [1, 2], oldInstChoices: [2] }), staged))
      .toEqual(['Institution 2 cannot be both current and old.']);
  });
});

describe('statusSkipReason', () => {
  const ok = (kind) => ({ kind, ok: true });
  const bad = (kind) => ({ kind, ok: false });
  const IN_PROGRESS = 'ATP:0000377';

  test('writes the status when the link changes went through', () => {
    expect(statusSkipReason([ok('link'), ok('create')], AUTHOR_PERSON_DONE, false)).toBe(null);
  });

  test('never writes Done over a failed link change, even picked by hand', () => {
    expect(statusSkipReason([ok('link'), bad('create')], AUTHOR_PERSON_DONE, true)).toBe('partial');
    expect(statusSkipReason([bad('link')], AUTHOR_PERSON_DONE, true)).toBe('none');
  });

  test('skips an automatic status when no link change went through', () => {
    expect(statusSkipReason([bad('link')], IN_PROGRESS, false)).toBe('none');
    expect(statusSkipReason([bad('link')], IN_PROGRESS, true)).toBe(null);
  });

  test('a saved corresponding flag is no progress when every link change failed', () => {
    expect(statusSkipReason([bad('link'), ok('corresponding')], IN_PROGRESS, false)).toBe('none');
  });

  test('a failed corresponding flag does not hold back Done', () => {
    expect(statusSkipReason([ok('link'), bad('corresponding')], AUTHOR_PERSON_DONE, false)).toBe(null);
  });

  test('a commit of only corresponding flags leaves the status to be written', () => {
    expect(statusSkipReason([ok('corresponding')], IN_PROGRESS, true)).toBe(null);
  });
});
