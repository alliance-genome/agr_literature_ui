// Pure logic behind the biblio Person panel (author -> person reconciliation).
//
// Everything here is free of React and of the api client so it can be tested
// directly: seeding drafts from author data, building the staged institution
// objects, validating a draft against what POST /person/ will actually accept,
// and turning a draft into its payloads.

import { foldName, matchCountry } from './countryTerm';

// Possible people for each author come from POST /person/candidates_for_authors,
// which does the matching server-side (SCRUM-6571). The panel asks for a reference's
// unlinked authors in chunks, a few chunks at a time, so a long author list fills in
// top down and one failed request only costs its own rows.
export const MATCH_CHUNK_SIZE = 25;

export const chunkIds = (ids, size) => {
  const chunks = [];
  for (let i = 0; i < ids.length; i += size) chunks.push(ids.slice(i, i + size));
  return chunks;
};

// Why a person was suggested, in curator words. The API's reason codes follow the
// SCRUM-6488 rule table; an unknown code shows as itself so a reason added to the
// API later is still visible before the UI learns its wording.
const REASON_LABELS = {
  orcid: 'ORCID match',
  email: 'email match',
  orcid_last_name_mismatch: 'ORCID match, different surname',
  email_last_name_mismatch: 'email match, different surname',
  email_orcid_conflict: 'email match, ORCID differs',
  email_ambiguous_person: 'email shared by several people',
  name_full: 'first name matches',
  name_prefix: 'first name partly matches',
  name_initial: 'initial matches',
  surname_only: 'surname only',
  name_differs: 'first name differs',
  lab: 'same lab as a co-author',
  lineage: 'lineage with a co-author',
  middle_conflict: 'middle initial differs',
  previously_unlinked: 'a curator unlinked this before',
};

export const reasonLabels = (reasons) => (reasons || []).map((r) => REASON_LABELS[r] || r);

// Everything shown beside a suggested person: why it was suggested, then how often
// it has appeared with this paper's linked people and under this author's name.
export const candidateBadges = (candidate) => {
  if (!candidate) return [];
  const badges = reasonLabels(candidate.reasons);
  const papers = candidate.coauthor_papers || 0;
  const links = candidate.prior_links || 0;
  if (papers) badges.push(`${papers} ${papers === 1 ? 'paper' : 'papers'} with co-authors`);
  if (links) badges.push(`linked under this name ${links === 1 ? 'once' : `${links} times`} before`);
  // Each badge is keyed by its text, so a reason sent twice is shown once.
  return [...new Set(badges)];
};

const WARNING_LABELS = {
  orcid_shared_on_paper:
    'This ORCID is on another author of this paper too; it was not linked automatically.',
};

export const warningLabels = (warnings) => [...new Set((warnings || []).map((w) => WARNING_LABELS[w] || w))];

/**
 * The author ids to ask /person/candidates_for_authors about, in author order: the
 * unlinked authors, or none when the curator cannot edit this paper (it is not in
 * author-person curation, or their MOD has no such workflow), since suggestions
 * they cannot act on are a fetch for nothing.
 */
export const authorsNeedingMatches = (authors, editable) => (editable
  ? (authors || []).filter((a) => !(a.person_id || a.person_curie)).map((a) => a.author_id)
  : []);

/**
 * What one /person/candidates_for_authors answer means for each author it was asked
 * about: the people to suggest, what to show beside them, and the row's state.
 *
 * Every requested author ends up 'done' or 'error', so no row is left searching. An
 * author missing from the answer, or every author when the answer is not a list, is
 * 'error' with no people and null info -- clearing what an earlier search showed, so
 * a failed retry does not keep stale warnings or name counts. `people` is every
 * suggested person record, for the compare panel.
 */
export const matchUpdate = (requestedIds, data) => {
  const answered = {};
  for (const result of Array.isArray(data) ? data : []) {
    if (result && result.author_id != null) answered[result.author_id] = result;
  }
  const update = { matches: {}, info: {}, state: {}, people: [] };
  for (const id of requestedIds) {
    const result = answered[id];
    if (!result) {
      update.matches[id] = [];
      update.info[id] = null;
      update.state[id] = 'error';
      continue;
    }
    const candidates = (result.candidates || []).filter((c) => c && c.person && c.person.curie);
    update.matches[id] = candidates.map((c) => c.person);
    update.info[id] = {
      badges: Object.fromEntries(candidates.map((c) => [c.person.curie, candidateBadges(c)])),
      total: result.candidate_total || 0,
      nameFrequency: result.name_frequency || 0,
      warnings: result.warnings || [],
    };
    update.state[id] = 'done';
    update.people.push(...update.matches[id]);
  }
  return update;
};

// How common the author's name is among existing people, so a curator can weigh a
// name-only match: "166 people named Wang X" means little, "1 person" means a lot.
export const nameFrequencyLine = (author, nameFrequency) => {
  if (!nameFrequency) return '';
  const surname = (author && (author.last_name || '')).trim();
  const given = (author && (author.first_name || author.first_initial || '')).trim();
  // An author with only a full name ("Doe AJ") has no last name to show; the server may
  // have read either word as the surname, so show the name as written.
  const name = surname
    ? [surname, given ? given[0].toUpperCase() : ''].filter(Boolean).join(' ')
    : ((author && author.name) || '').trim();
  return `${nameFrequency} ${nameFrequency === 1 ? 'person' : 'people'} named ${name}`;
};

/**
 * The staged institution objects for a reference: one per distinct affiliation
 * across every author, numbered from 1. A string of several affiliations joined with
 * ";" counts as each of them (see affiliationParts).
 *
 * These are page scratch, never database rows. An author's draft refers to one by
 * its number for its current institution and another for an old one, exactly as
 * person_editor.cgi's inst_choice / old_inst_choice do. Affiliation strings repeat
 * heavily across a paper's authors, so parsing a place once and referencing it
 * from a dozen authors is the whole point.
 *
 * `institution` starts as the whole raw line, and parseAffiliation fills whatever
 * address fields it can read off it. Once the country is known, stagedCountryPatch
 * shortens `institution` to "Name; City State, Country" when it can tell which part
 * is the name; otherwise the whole line stays for the curator to shorten.
 */
// Countries as they actually appear at the end of affiliation strings in this corpus,
// including the abbreviations. Deliberately a list rather than a pattern: "USA" and
// "Japan" look nothing alike, and anything clever enough to match both would also
// match half the institution names.
const COUNTRIES = new Set([
  'usa', 'u.s.a', 'us', 'united states', 'united states of america',
  'uk', 'u.k', 'united kingdom', 'england', 'scotland', 'wales', 'northern ireland',
  'canada', 'japan', 'china', 'germany', 'france', 'italy', 'spain', 'portugal',
  'australia', 'new zealand', 'netherlands', 'the netherlands', 'belgium', 'switzerland',
  'austria', 'sweden', 'denmark', 'norway', 'finland', 'iceland', 'ireland',
  'israel', 'india', 'south korea', 'korea', 'republic of korea', 'taiwan', 'singapore',
  'brazil', 'mexico', 'argentina', 'chile', 'russia', 'poland', 'czech republic',
  'hungary', 'greece', 'turkey', 'south africa', 'egypt', 'thailand',
  'algeria', 'bangladesh', 'belarus', 'bulgaria', 'cameroon', 'colombia', 'costa rica',
  'croatia', 'cuba', 'cyprus', 'czechia', 'ecuador', 'estonia', 'ethiopia', 'ghana',
  'hong kong', 'indonesia', 'iran', 'iraq', 'jordan', 'kenya', 'kuwait', 'latvia', 'lebanon',
  'lithuania', 'luxembourg', 'malaysia', 'malta', 'morocco', 'nepal', 'nigeria', 'oman',
  'pakistan', 'panama', 'peru', 'philippines', 'qatar', 'romania', 'rwanda', 'saudi arabia',
  'senegal', 'serbia', 'slovakia', 'slovenia', 'sri lanka', 'sudan', 'syria', 'tanzania',
  'tunisia', 'türkiye', 'uganda', 'ukraine', 'united arab emirates', 'uruguay', 'venezuela',
  'vietnam', 'viet nam', 'zambia', 'zimbabwe',
]);
// "PR China", "P. R. China", "People's Republic of China".
const PR_CHINA = /^(the\s+)?(p\.?\s*r\.?|people[’']?s republic of)\s*china$/i;

const readCountry = (part) => {
  if (PR_CHINA.test(part)) return 'China';
  return COUNTRIES.has(part.toLowerCase()) ? part : '';
};

// Needed so a bare two-letter segment is only read as a state when it really is one;
// otherwise any two-letter abbreviation in an address would become a state.
const US_STATES = new Set([
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN',
  'IA', 'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV',
  'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN',
  'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY', 'DC',
]);

// A region written out, or a Canadian or Australian code, is the state and not the city
// ("Cambridge, Massachusetts, USA", "Toronto, ON M5S 3E1, Canada").
const REGION_CODES = {
  us: US_STATES,
  canada: new Set(['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT']),
  australia: new Set(['ACT', 'NSW', 'NT', 'QLD', 'SA', 'TAS', 'VIC', 'WA']),
};
const REGION_NAMES = {
  us: new Set([
    'alabama', 'alaska', 'arizona', 'arkansas', 'california', 'colorado', 'connecticut',
    'delaware', 'florida', 'georgia', 'hawaii', 'idaho', 'illinois', 'indiana', 'iowa',
    'kansas', 'kentucky', 'louisiana', 'maine', 'maryland', 'massachusetts', 'michigan',
    'minnesota', 'mississippi', 'missouri', 'montana', 'nebraska', 'nevada', 'new hampshire',
    'new jersey', 'new mexico', 'new york', 'north carolina', 'north dakota', 'ohio',
    'oklahoma', 'oregon', 'pennsylvania', 'rhode island', 'south carolina', 'south dakota',
    'tennessee', 'texas', 'utah', 'vermont', 'virginia', 'washington', 'west virginia',
    'wisconsin', 'wyoming',
  ]),
  canada: new Set([
    'alberta', 'british columbia', 'manitoba', 'new brunswick', 'newfoundland', 'nova scotia',
    'ontario', 'prince edward island', 'quebec', 'saskatchewan',
  ]),
  australia: new Set([
    'australian capital territory', 'new south wales', 'northern territory', 'queensland',
    'south australia', 'tasmania', 'victoria', 'western australia',
  ]),
  china: new Set([
    'anhui', 'fujian', 'gansu', 'guangdong', 'guangxi', 'guizhou', 'hainan', 'hebei',
    'heilongjiang', 'henan', 'hubei', 'hunan', 'inner mongolia', 'jiangsu', 'jiangxi', 'jilin',
    'liaoning', 'ningxia', 'qinghai', 'shaanxi', 'shandong', 'shanxi', 'sichuan', 'tibet',
    'xinjiang', 'yunnan', 'zhejiang',
  ]),
  uk: new Set(['england', 'scotland', 'wales', 'northern ireland']),
};
const REGION_KEYS = {
  '': 'us', usa: 'us', 'u.s.a': 'us', us: 'us', 'united states': 'us', 'united states of america': 'us',
  'u.k': 'uk', 'united kingdom': 'uk',
};

// Postal codes as they are written beside a city: "812-8582", "136-742" (Korea before
// 2015), "CB2 0QH", "M5S 3E1", "1081 HV", "SE-171 77", "01310-100", "D-72076", "75005".
const POSTAL = [
  '\\d{3}-\\d{4}',
  '\\d{3}-\\d{3}',
  '[A-Z]{1,2}\\d[A-Z\\d]?\\s*\\d[A-Z]{2}',
  '[A-Z]\\d[A-Z]\\s?\\d[A-Z]\\d',
  '\\d{4}\\s?[A-Z]{2}',
  '(?:[A-Z]{1,2}-)?\\d{3}\\s\\d{2,3}',
  '\\d{5}-\\d{3,4}',
  '(?:[A-Z]{1,2}-)?\\d{4,7}',
].join('|');
const POSTAL_ONLY = new RegExp(`^(?:${POSTAL})$`);
const POSTAL_FIRST = new RegExp(`^(${POSTAL})\\s+(.*\\D.*)$`);
const POSTAL_LAST = new RegExp(`^(.*\\D)\\s+(${POSTAL})$`);

// The words that mark the part of an affiliation naming the institution itself.
const INSTITUTION_WORD = /\b(universi|institut|college|hospital)/;
const UNIT_WORD = /\b(department|dept|division|school|faculty|center|centre|laborator|program|unit)/;
// "12 College Street", "PO Box 1234", "Room 2100": an address line, whatever it mentions.
const STREET_LINE = /^\d|\S\s+st$|\b(street|road|rd|avenue|ave|lane|drive|dr|boulevard|blvd|way|parkway|box|room|building|bldg|suite|floor)\b\.?(\s+[\w-]+)?$/;

const isStreetLine = (part) => STREET_LINE.test(foldName(part));
const namesInstitution = (part) => INSTITUTION_WORD.test(foldName(part)) && !isStreetLine(part);
const couldBeCity = (part) => !isStreetLine(part) && !INSTITUTION_WORD.test(foldName(part))
  && !UNIT_WORD.test(foldName(part));

// [rest, postal code] of the part holding the city: "Fukuoka 812-8582", "75005 Paris".
const splitPostal = (part) => {
  if (POSTAL_ONLY.test(part)) return ['', part];
  const last = part.match(POSTAL_LAST);
  if (last && !isStreetLine(part)) return [last[1], last[2]];
  const first = part.match(POSTAL_FIRST);
  if (first && couldBeCity(first[2])) return [first[2], first[1]];
  return [part, ''];
};

/**
 * Best-effort address fields read off a raw affiliation string.
 *
 * Affiliations are comma-separated and end with the broadest part, so this works
 * from the right: country, then postal/state, then city. It fills only what it can
 * identify and leaves the rest blank -- a wrong prefill is worse than an empty one,
 * because a curator has to notice it before they can fix it.
 *
 * `institution` is deliberately NOT returned: see stagedCountryPatch.
 */
export const parseAffiliation = (raw) => {
  const result = { street: '', city: '', state: '', postal_code: '', country: '' };
  if (raw === null || raw === undefined) return result;

  // PubMed affiliations routinely end with "Electronic address: someone@place.edu".
  const text = String(raw).split(/electronic address\s*:/i)[0];

  // A ";" here separates address parts like a comma: strings holding several
  // affiliations were already split apart by affiliationParts.
  const segments = text
    .split(/[,;]/)
    .map((part) => part.trim().replace(/\.$/, '').trim())
    .filter((part) => part && !part.includes('@'));

  if (segments.length === 0) return result;

  const last = () => segments[segments.length - 1];

  // The postal code off the last part, leaving what it was written with.
  const takePostal = () => {
    if (segments.length === 0 || result.postal_code) return;
    const [rest, postal] = splitPostal(last());
    if (!postal) return;
    result.postal_code = postal;
    segments.pop();
    if (rest) segments.push(rest);
  };

  result.country = readCountry(last());
  if (!result.country && readCountry(splitPostal(last())[0])) {
    // "Ottawa, Ontario, Canada K1S 5B6"
    takePostal();
    result.country = readCountry(last());
  }
  if (result.country) segments.pop();

  const country = result.country.toLowerCase();
  const region = REGION_KEYS[country] || country;
  const codes = REGION_CODES[region] || new Set();
  const names = REGION_NAMES[region] || new Set();

  takePostal();

  if (segments.length > 0) {
    const tail = last();
    // "Pasadena CA", the city and its state in one part.
    const cityCode = tail.match(/^(.+?)\s+([A-Z]{2,3})$/);
    if (codes.has(tail)) {
      result.state = segments.pop();
    } else if (cityCode && codes.has(cityCode[2])) {
      result.state = cityCode[2];
      segments[segments.length - 1] = cityCode[1];
    } else if (names.has(foldName(tail).replace(/ province$/, '')) && segments.length >= 3
      && couldBeCity(splitPostal(segments[segments.length - 2])[0] || segments[segments.length - 3])) {
      // Only with a city before it: in "Columbia University, New York, USA" it is the city.
      result.state = segments.pop();
    }
    // "Guangzhou 510515, Guangdong, China"
    takePostal();
  }

  // Only when something is left to be the place itself. "Caltech, USA" leaves one
  // segment, and that segment is the place, not the city it sits in.
  if (segments.length >= 2 && !namesInstitution(last())) {
    result.city = segments.pop();
    // "NTNU, 7491, Trondheim, Norway": the code on its own just before the city.
    if (!result.postal_code && segments.length >= 2 && POSTAL_ONLY.test(last())) {
      result.postal_code = segments.pop();
    }
  }

  // Whatever is left are the address lines, one per line in the order they were
  // written: the department, then the university it is in.
  result.street = segments.join('\n');

  return result;
};

/**
 * "Name; City State, Country" for a staged institution, the form Cecilia asked for:
 *   California Institute of Technology; Pasadena CA, United States of America
 *   Kyushu University Graduate School of Medical Sciences; Fukuoka, Japan
 * '' unless the name can be told and the city is known. The name is the one address
 * line naming an institution, or, when an institute, college or hospital sits beside a
 * university, the university (Cecilia, 2026-12-17).
 */
const UNIVERSITY_WORD = /\buniversi/;
const institutionName = (street) => {
  const found = (street || '').split('\n').filter(namesInstitution);
  if (found.length < 2) return found;
  return found.filter((line) => UNIVERSITY_WORD.test(foldName(line)));
};

export const institutionLine = ({ street, city, state }, countryName) => {
  const found = institutionName(street);
  const place = trimmed(city).replace(/\s+cedex(\s+\d+)?$/i, '');
  // A digit means a code was left in the city.
  if (found.length !== 1 || !place || /\d/.test(place) || !countryName) return '';
  return `${found[0]}; ${[place, trimmed(state)].filter(Boolean).join(' ')}, ${countryName}`;
};

/**
 * What a staged institution gains once the country list has loaded: the term its parsed
 * country text names, and the shortened institution, unless a curator already edited it.
 * null when the text names no current country.
 */
export const stagedCountryPatch = (inst, terms) => {
  if (inst.country || !inst.countryText) return null;
  const id = matchCountry(terms, inst.countryText);
  if (!id) return null;
  const patch = { country: id, countryText: '' };
  if (inst.institution === inst.raw) {
    const line = institutionLine(inst, terms.find((t) => String(t.value) === id).label);
    if (line) patch.institution = line;
  }
  return patch;
};

const stagedAddress = ({ country, ...address }) => ({ ...address, country: '', countryText: country });

// Parts after a ";" that are no affiliation: "Electronic address: someone@place.edu",
// a bare address, or the "and." PubMed leaves when it split a list of affiliations.
const NOT_AN_AFFILIATION = /^((electronic address\s*:\s*)?\S+@\S+|and\.?|\.)$/i;

/**
 * The separate affiliations in one author affiliation string. PubMed joins an
 * author's several affiliations with ";", e.g. "Dept A, NTNU, Trondheim, Norway; St.
 * Olav's Hospital, Trondheim, Norway". Split only when every part is a whole
 * affiliation (has its own commas): a few papers write one address with ";" in place
 * of commas ("Fishery Survey of India; Beach Road; Visakhapatnam; India"), and that
 * stays one.
 */
export const affiliationParts = (affiliation) => {
  const text = affiliation === null || affiliation === undefined ? '' : String(affiliation).trim();
  if (!text) return [];
  const parts = text.split(';').map((part) => part.trim()).filter((part) => part && !NOT_AN_AFFILIATION.test(part));
  // One affiliation and some leftovers ("…, Fukuoka, Japan; and.") is that affiliation.
  if (parts.length === 1 && text.includes(';')) return parts;
  return parts.length > 1 && parts.every((part) => part.includes(',')) ? parts : [text];
};

// The same affiliation, whether or not it closed its string: "…, Oslo, Norway." alone
// and "…, Oslo, Norway; CRESCO, …" are one place.
const affiliationKey = (part) => String(part).trim().replace(/[.\s]+$/, '');

const blankStagedInstitution = (number, raw = '', authorOrders = []) => ({
  number,
  raw,
  // The order numbers of the authors on this paper who gave it, for the curator.
  authorOrders,
  // The whole line until stagedCountryPatch can shorten it; `raw` always keeps it.
  institution: raw,
  // Supplies street, city, state and postal_code. The parsed country is text
  // (countryText); `country` is a "country" vocabulary term id (SCRUM-6260), which
  // the staging fills in when the text names a country it knows.
  ...stagedAddress(parseAffiliation(raw)),
  // Lab is an existing laboratory picked with LabCuriePicker, not free text:
  // laboratory_person links two independently-created objects by curie.
  lab: null,
  labLabel: '',
  webpage: '',
  comment: '',
});

/**
 * Stage one more institution, blank, numbered past every number already in use.
 *
 * Not every person's institution appears in the paper's affiliations -- a curator
 * who knows where someone actually is needs somewhere to put it. Numbering past the
 * highest in use rather than by array length matters because the numbers are how an
 * author's draft refers to an institution: reusing one would silently repoint an
 * existing choice at a different place.
 */
export const appendStagedInstitution = (staged) => {
  const list = Array.isArray(staged) ? staged : [];
  const highest = list.reduce((max, inst) => Math.max(max, (inst && inst.number) || 0), 0);
  return [...list, blankStagedInstitution(highest + 1)];
};

export const stagedInstitutionsFromAuthors = (authors) => {
  if (!Array.isArray(authors)) return [];
  const byKey = new Map();
  const staged = [];
  for (const author of authors) {
    if (!author || !Array.isArray(author.affiliations)) continue;
    const order = author.author_order;
    for (const affiliation of author.affiliations) {
      for (const raw of affiliationParts(affiliation)) {
        const key = affiliationKey(raw);
        let inst = byKey.get(key);
        if (!inst) {
          inst = blankStagedInstitution(staged.length + 1, raw, []);
          byKey.set(key, inst);
          staged.push(inst);
        }
        if (order !== null && order !== undefined && !inst.authorOrders.includes(order)) {
          inst.authorOrders.push(order);
        }
      }
    }
  }
  return staged;
};

// The author's name as a display_name. BiblioEditor composes a missing author name
// from first + last the same way (see its authors field handler), so a person
// created here is named what the editor would have called the author.
const displayNameForAuthor = (author) => {
  const name = (author.name || '').trim();
  if (name) return name;
  return [author.first_name, author.last_name]
    .map((part) => (part || '').trim())
    .filter(Boolean)
    .join(' ');
};

/**
 * A fresh working draft for one author.
 *
 * `fields` are seeded from the author but are only suggestions -- every one is
 * editable, and the curator overrides any of them freely.
 *
 * `createdPersonCurie` matters only after a partially failed commit: once the
 * person exists, the draft pins to its curie so a retry links the person it
 * already made instead of creating a second one. Person curies come from MATI,
 * whose counter does not roll back, so a duplicate create permanently burns an id.
 */
export const draftFromAuthor = (author, stagedInstitutions) => {
  const a = author || {};

  // The paper already says where this author is, so pre-select the matching staged
  // institution rather than making the curator re-pick what was extracted for them.
  // Matched by the same key stagedInstitutionsFromAuthors deduplicates by, so the
  // lookup finds its own entry.
  //
  // Every affiliation the author gave is ticked as current, in the order given -- each
  // part of a ";"-joined string too -- and the first supplies the address (Cecilia,
  // 2026-12-18). Never an old one: a paper says where someone is, not where they were.
  const stagedList = Array.isArray(stagedInstitutions) ? stagedInstitutions : [];
  const instChoices = [];
  for (const affiliation of (Array.isArray(a.affiliations) ? a.affiliations : [])) {
    for (const part of affiliationParts(affiliation)) {
      const matched = stagedList.find((inst) => inst && inst.raw
        && affiliationKey(inst.raw) === affiliationKey(part));
      if (matched && !instChoices.includes(matched.number)) instChoices.push(matched.number);
    }
  }
  // Store the bare id; buildPersonPayload re-applies the ORCID: prefix, so editing
  // and rebuilding cannot produce ORCID:ORCID:...
  const orcid = typeof a.orcid === 'string'
    ? a.orcid.replace(/^ORCID:/i, '').trim()
    : '';
  return {
    authorId: a.author_id,
    mode: 'none',
    selectedPerson: null,
    // person_id is the reliable signal, not person_curie. The reference endpoint
    // serialises AuthorModel through jsonable_encoder and the model has a person_id
    // column but no person_curie property -- only author_crud.show() computes the
    // curie. Keying off the curie alone made every link disappear on reload, so the
    // author looked unreconciled and its suggestions came back.
    existingPersonId: (a.person_id === null || a.person_id === undefined) ? null : a.person_id,
    existingPersonCurie: a.person_curie || null,
    isLinked: !!(a.person_id || a.person_curie),
    fields: {
      display_name: displayNameForAuthor(a),
      first_name: (a.first_name || '').trim(),
      middle_name: '',
      last_name: (a.last_name || '').trim(),
      orcid,
      email: '',
    },
    // Staged institution numbers. A person can have several current and several old
    // institutions but only one address, so addressInst names the current one that
    // supplies it (see toggleInstitution, which keeps it among instChoices).
    instChoices,
    oldInstChoices: [],
    addressInst: instChoices.length > 0 ? instChoices[0] : null,
    // Labs already linked to the person this draft created, so a retry never posts
    // the same laboratory_person pair twice.
    labsLinked: [],
    createdPersonCurie: null,
    // The author's corresponding-author flag, and what is stored, so Commit writes it
    // only when the curator changed it. Cecilia marks corresponding authors here
    // because her author work happens on this screen, not in the editor.
    corresponding: a.corresponding_author === true,
    correspondingStored: a.corresponding_author === true,
    correspondingError: '',
  };
};

/** Whether a draft's corresponding-author box differs from what is stored. */
export const correspondingChanged = (draft) => !!draft && !!draft.corresponding !== !!draft.correspondingStored;

const numberList = (value) => (Array.isArray(value) ? value : []);

/**
 * The staged institution that supplies a create draft's address, webpage and comment:
 * the one the curator marked, or the first current one if that is no longer ticked.
 */
export const addressInstitution = (draft) => {
  const current = numberList(draft && draft.instChoices);
  if (current.length === 0) return null;
  return current.includes(draft.addressInst) ? draft.addressInst : current[0];
};

/**
 * The draft patch for ticking or unticking staged institution `number` as current
 * (slot 'current') or old (slot 'old'). The two are exclusive: ticking one unticks the
 * other, since a person being created cannot be both at a place and gone from it. The
 * address follows the current list: the first one ticked supplies it, and unticking it
 * passes it to the next.
 */
export const toggleInstitution = (draft, number, slot) => {
  let current = numberList(draft && draft.instChoices);
  let old = numberList(draft && draft.oldInstChoices);
  if (slot === 'current') {
    current = current.includes(number) ? current.filter((n) => n !== number) : [...current, number];
    old = old.filter((n) => n !== number);
  } else {
    old = old.includes(number) ? old.filter((n) => n !== number) : [...old, number];
    current = current.filter((n) => n !== number);
  }
  const address = current.includes(draft && draft.addressInst) ? draft.addressInst : (current[0] ?? null);
  return { instChoices: current, oldInstChoices: old, addressInst: address };
};

const stagedByNumber = (staged, number) =>
  (Array.isArray(staged) ? staged : []).find((s) => s && s.number === number) || null;

/**
 * Everything wrong with a create draft, as curator-facing messages.
 *
 * These duplicate server-side rules on purpose. A person curie comes from MATI,
 * an external counter that does not roll back with the transaction, so every
 * POST /person/ that 422s permanently wastes an AGRKB id -- and a twelve-author
 * batch can waste twelve. Catching locally what the server would reject keeps
 * the commit from spending ids to discover what we already know.
 *
 * Only create drafts can be invalid: linking an existing person is a PATCH with a
 * curie, and an untouched draft is simply skipped.
 */
export const validateDraft = (draft, stagedInstitutions) => {
  if (!draft || draft.mode !== 'create') return [];
  const errors = [];
  const fields = draft.fields || {};

  if (!(fields.display_name || '').trim()) {
    errors.push('Display name is required.');
  }
  // PersonNameSchemaCreate rejects a blank last_name; person_editor.cgi refuses the
  // same thing before creating anyone.
  if (!(fields.last_name || '').trim()) {
    errors.push('Last name is required.');
  }
  // The payload supplies the ORCID: prefix, so the id itself must not contain a
  // colon -- PersonCrossReferenceSchemaCreate demands exactly one.
  if ((fields.orcid || '').includes(':')) {
    errors.push('ORCID must be the bare id, without an "ORCID:" prefix.');
  }

  // The same place as both current and old is self-contradictory for a person being
  // created, and would post two person_institution rows with the same name, one of
  // them already retired. (A person who left and later returned is a real case, but
  // that is an edit to an existing person, not a create.)
  const current = numberList(draft.instChoices);
  const old = numberList(draft.oldInstChoices);
  for (const number of current.filter((n) => old.includes(n))) {
    errors.push(`Institution ${number} cannot be both current and old.`);
  }

  // Institutions are optional: PersonSchemaPost makes them so, and plenty of authors
  // give no affiliation a curator would vouch for. person_editor.cgi required one;
  // that was its convention, not a constraint ABC shares. A chosen one still has to
  // be usable, so the checks below apply only to what was actually picked.
  for (const number of [...new Set([...current, ...old])]) {
    const staged = stagedByNumber(stagedInstitutions, number);
    if (!staged) {
      errors.push(`Institution ${number} is no longer on the page.`);
    } else if (!(staged.institution || '').trim()) {
      errors.push(`Institution ${number} has no name.`);
    }
  }
  return errors;
};

const trimmed = (value) => (value === null || value === undefined ? '' : String(value).trim());

/**
 * The POST /person/ body for a create draft.
 *
 * One request builds the whole person: PersonSchemaPost nests emails,
 * institutions, cross_references, names and notes. Labs are the exception --
 * laboratory_person is an association between two independently-created objects,
 * so it cannot be nested and is posted separately once the person exists.
 *
 * Every ticked institution is sent, current ones unmarked and old ones with
 * date_made_old_institution; the same name twice is sent once. The address, webpage
 * and comment come from the one current institution marked for the address
 * (addressInstitution): they describe where the person is, so an old-only draft
 * supplies none of them.
 * `now` is injected so the old-institution timestamp is testable.
 */
export const buildPersonPayload = (draft, stagedInstitutions, now = new Date().toISOString()) => {
  const fields = (draft && draft.fields) || {};
  const payload = { display_name: trimmed(fields.display_name) };

  payload.names = [{
    first_name: trimmed(fields.first_name) || null,
    middle_name: trimmed(fields.middle_name) || null,
    last_name: trimmed(fields.last_name),
    is_primary: true,
  }];

  const orcid = trimmed(fields.orcid);
  if (orcid) payload.cross_references = [{ curie: `ORCID:${orcid}` }];

  const email = trimmed(fields.email);
  if (email) payload.emails = [{ email_address: email }];

  // Two departments of one university both shorten to "Baylor College of Medicine;
  // Houston TX, …", and one person_institution row says it.
  const institutions = [];
  const named = new Set();
  const addInstitutions = (numbers, extra) => {
    for (const number of numberList(numbers)) {
      const inst = stagedByNumber(stagedInstitutions, number);
      const name = inst ? trimmed(inst.institution) : '';
      if (!name || named.has(name)) continue;
      named.add(name);
      institutions.push({ institution: name, ...extra });
    }
  };
  addInstitutions(draft && draft.instChoices, {});
  addInstitutions(draft && draft.oldInstChoices, { date_made_old_institution: now });
  if (institutions.length) payload.institutions = institutions;

  const current = stagedByNumber(stagedInstitutions, addressInstitution(draft));

  // Address, webpage and comment describe the place the person is now, so they are
  // only meaningful alongside a current institution.
  if (current) {
    // ABC stores one scalar street_address where person_editor.cgi has four street
    // rows; the staged object keeps them as one field and it maps straight across.
    if (trimmed(current.street)) payload.street_address = trimmed(current.street);
    if (trimmed(current.city)) payload.city = trimmed(current.city);
    if (trimmed(current.state)) payload.state = trimmed(current.state);
    if (trimmed(current.postal_code)) payload.postal_code = trimmed(current.postal_code);
    if (trimmed(current.country)) payload.country = Number(current.country);
    if (trimmed(current.webpage)) payload.webpage = [trimmed(current.webpage)];
    if (trimmed(current.comment)) payload.notes = [{ note: trimmed(current.comment) }];
  }

  // active_status and privacy are deliberately absent: the server defaults
  // ("active" / "hide_email") are what a newly created person should have, and
  // sending them would make this panel an authority on policy it does not own.
  return payload;
};

// The author-person curation workflow (SCRUM-6487). The process is the parent term;
// a reference is in it when it holds one of the four states, and only then may this
// screen change any author or reference-person link (SCRUM-6827).
export const AUTHOR_PERSON_PROCESS_ATP = 'ATP:0000375';
export const AUTHOR_PERSON_DONE = 'ATP:0000378';
export const AUTHOR_PERSON_IN_PROGRESS = 'ATP:0000377';
export const AUTHOR_PERSON_BLOCKED = 'ATP:0000376';
export const AUTHOR_PERSON_STATUSES = [
  { atp: 'ATP:0000109', label: 'Needed' },
  { atp: AUTHOR_PERSON_IN_PROGRESS, label: 'In progress' },
  { atp: AUTHOR_PERSON_BLOCKED, label: 'Blocked' },
  // "complete" in ATP; curators call it Done.
  { atp: AUTHOR_PERSON_DONE, label: 'Done' },
];

/**
 * Why a commit's workflow status must not be written, or null to write it. `results`
 * are the commit's results (failed unlinks already forgiven by the caller).
 *
 * Done is never written over a failed link change: some author would be left without
 * the person the curator meant. An automatic status is also skipped when no link change
 * went through at all: nothing moved, so there is no progress to record. A status picked
 * by hand is always written, Done aside. Corresponding-author flags count for neither:
 * the status is about authors having the right person, so a failed flag does not hold
 * Done back and a saved one is no progress.
 *
 * 'none' when no link change went through, 'partial' when only some did; the summary
 * words the two differently.
 */
export const statusSkipReason = (results, workflowStatus, pickedByHand) => {
  const links = (Array.isArray(results) ? results : []).filter((r) => r.kind !== 'corresponding');
  const applied = links.filter((r) => r.ok).length;
  const failed = links.length - applied;
  const reason = applied === 0 ? 'none' : 'partial';
  if (failed > 0 && workflowStatus === AUTHOR_PERSON_DONE) return reason;
  if (!pickedByHand && links.length > 0 && applied === 0) return reason;
  return null;
};

/** A draft whose author is linked now and is not staged to be unlinked. */
export const keepsExistingLink = (draft) => !!(draft && draft.isLinked && !draft.pendingUnlink);

/**
 * Whether every author will have a person once Commit has run: linked and staying so,
 * or staged to be linked or created. This is what selects Done automatically.
 *
 * True for a paper with no authors at all. Sort grants "needed" without looking at
 * authors, so a zero-author paper has to be closable the same way.
 */
export const allAuthorsConnected = (drafts) => (Array.isArray(drafts) ? drafts : []).every((draft) => (
  keepsExistingLink(draft)
  || (draft && draft.mode === 'link' && !!(draft.selectedPerson && draft.selectedPerson.curie))
  || (draft && draft.mode === 'create')
));

/**
 * The status the dropdown offers for what is staged, before any pick by the curator.
 * Worked out from the commit plan each time rather than tracked as changes happen,
 * so undoing everything always lands back on the stored status. The rules, agreed
 * with curators:
 *
 *   - Nothing staged: the stored status. Without a curator action it never changes.
 *   - A link or create staged (a "not an author" person assigned to an author is a
 *     link) and every author will have a person: Done, from any status, Blocked
 *     included. A replacement on a paper that was already fully linked counts.
 *   - Otherwise Blocked stays Blocked -- whoever set it had a reason.
 *   - A link or create staged, but not every author will have a person: In progress.
 *   - Only removals staged: In progress if the stored status is Done, else unchanged.
 *   - Removing a "not an author" person never affects the status: it only takes away
 *     something that should not have been there.
 *
 * A status the curator picks by hand overrides all of this (see BiblioPerson).
 */
export const suggestWorkflowStatus = (plan, drafts, storedStatus) => {
  const kinds = new Set((Array.isArray(plan) ? plan : []).map((p) => p.kind));
  const connects = kinds.has('link') || kinds.has('create');
  const removes = kinds.has('unlink');
  if (!connects && !removes) return storedStatus;
  if (connects && allAuthorsConnected(drafts)) return AUTHOR_PERSON_DONE;
  if (storedStatus === AUTHOR_PERSON_BLOCKED) return storedStatus;
  if (connects) return AUTHOR_PERSON_IN_PROGRESS;
  return storedStatus === AUTHOR_PERSON_DONE ? AUTHOR_PERSON_IN_PROGRESS : storedStatus;
};

/**
 * Whether a draft is staged to drop its link and then link the very same person again.
 * That is no change at all, so it is treated as one: the screen restores the link,
 * and the plan skips it rather than send an unlink and a relink.
 */
export const relinksSamePerson = (draft) => !!(draft && draft.isLinked && draft.pendingUnlink
  && draft.mode === 'link' && draft.existingPersonCurie && draft.selectedPerson
  && draft.selectedPerson.curie === draft.existingPersonCurie);

/**
 * authorId -> errors for every author that would end up on the same person as another
 * author of this paper. uq_author_ref_person allows a person once per reference, so
 * the API would refuse all but the first of them -- a half-applied commit, and Done
 * skipped -- after the curator had already been shown Done. Caught here instead, as
 * draft errors, which disable Commit until one of them is changed.
 *
 * A person counts for an author if the author keeps a link to them or is staged to
 * link to them. A staged unlink frees its person for another author: unlinks run
 * before links (see buildCommitPlan), so moving a person between authors still works.
 */
export const duplicatePersonErrors = (authors, drafts) => {
  const holders = new Map();
  for (const author of (Array.isArray(authors) ? authors : [])) {
    const draft = drafts && drafts[author.author_id];
    if (!draft) continue;
    let curie = null;
    if (keepsExistingLink(draft)) curie = draft.existingPersonCurie || null;
    else if (draft.mode === 'link' && draft.selectedPerson) curie = draft.selectedPerson.curie || null;
    if (!curie) continue;
    if (!holders.has(curie)) holders.set(curie, []);
    holders.get(curie).push(author);
  }
  const label = (author) => `${author.author_order}. ${author.name
    || [author.first_name, author.last_name].filter(Boolean).join(' ') || '(unnamed)'}`;
  const errors = {};
  for (const [curie, held] of holders) {
    if (held.length < 2) continue;
    for (const author of held) {
      const others = held.filter((a) => a !== author).map(label).join(', ');
      errors[author.author_id] = [
        `${curie} is also on author ${others} — a person can be linked to only one author of a paper.`,
      ];
    }
  }
  return errors;
};

/**
 * The ordered calls a commit has to make, one entry per author that is actually
 * doing something, plus one per staged stub removal. Untouched drafts produce nothing.
 *
 * Every change on the screen is staged, removals included, so the order matters:
 * uq_author_ref_person allows a person once per paper, and moving a person from one
 * author to another only works if the old link is gone first. So: every staged
 * unlink (replaced or not), then stub removals, then links and creates, then the
 * corresponding-author flags, which touch no link and can go in any order. Each plan
 * carries `kind` (unlink | removeStub | link | create | corresponding) so the caller
 * knows what a result means for the screen.
 *
 * A create is POST /person/, then one POST /laboratory_person/ per lab of its current
 * institutions, then PATCH /author/{id} -- because a lab link is an association and
 * cannot ride along in the person payload.
 *
 * The rule that matters most is the retry: once `createdPersonCurie` is set, the
 * create step is gone for good and the remaining steps use the curie already
 * minted. MATI's counter does not roll back, so re-creating after a failed lab
 * link or author patch would both burn a second AGRKB id and leave a duplicate
 * person behind. `personCurie` is null only when this run is the one that mints it.
 */
export const buildCommitPlan = (
  drafts, stagedInstitutions, now = new Date().toISOString(), stubIdsToRemove = [],
) => {
  const unlinks = [];
  const plans = [];
  const flags = [];
  for (const draft of (Array.isArray(drafts) ? drafts : [])) {
    // Before the skips below: the flag is its own change, whatever the link is doing.
    if (correspondingChanged(draft)) {
      flags.push({
        kind: 'corresponding',
        authorId: draft.authorId,
        personCurie: null,
        steps: [{ kind: 'setCorresponding', author_id: draft.authorId, value: !!draft.corresponding }],
      });
    }
    if (!draft || relinksSamePerson(draft)) continue;
    // Every staged unlink is sent on its own and first, even when a replacement
    // follows. A replacement PATCH alone would leave the old person on the author until
    // it ran, so a swap (1: P->Q, 2: Q->P) or a chain (1: P->Q, 2: Q->R) would have each
    // link refused by uq_author_ref_person while another author still held its person.
    if (draft.pendingUnlink && draft.isLinked) {
      unlinks.push({
        kind: 'unlink',
        authorId: draft.authorId,
        personCurie: null,
        steps: [{ kind: 'unlinkAuthor', author_id: draft.authorId }],
      });
    }
    if (draft.mode !== 'link' && draft.mode !== 'create') continue;

    if (draft.mode === 'link') {
      const curie = (draft.selectedPerson && draft.selectedPerson.curie) || null;
      // Already linked to exactly this person by an earlier commit, so there is
      // nothing to do. Pointing the draft at someone else clears the match and the
      // link is planned again -- replacing a link is still allowed.
      if (curie && curie === draft.committedPersonCurie) continue;
      plans.push({
        kind: 'link',
        authorId: draft.authorId,
        personCurie: curie,
        steps: [{ kind: 'linkAuthor', author_id: draft.authorId }],
      });
      continue;
    }

    const alreadyCreated = draft.createdPersonCurie || null;
    // Created AND linked by an earlier commit. Without this, committing again after
    // adding one more author re-sends every author already done.
    if (alreadyCreated && alreadyCreated === draft.committedPersonCurie) continue;

    const steps = [];
    if (!alreadyCreated) {
      steps.push({ kind: 'createPerson', payload: buildPersonPayload(draft, stagedInstitutions, now) });
    }
    // The lab of every current institution, each once. laboratory_person has no unique
    // constraint on (laboratory_id, person_id) and its crud does not dedupe, so
    // re-posting the same pair silently adds a duplicate row. Skipping the labs already
    // linked (labsLinked) is what keeps a retry from doing that.
    const labs = [];
    for (const number of numberList(draft.instChoices)) {
      const inst = stagedByNumber(stagedInstitutions, number);
      if (inst && inst.lab && !labs.includes(inst.lab) && !numberList(draft.labsLinked).includes(inst.lab)) {
        labs.push(inst.lab);
      }
    }
    for (const lab of labs) steps.push({ kind: 'linkLab', laboratory_curie: lab });
    steps.push({ kind: 'linkAuthor', author_id: draft.authorId });
    plans.push({ kind: 'create', authorId: draft.authorId, personCurie: alreadyCreated, steps });
  }
  // A person-only row is removed by deleting it: with no author_order, clearing its
  // person would leave ck_author_person_or_order unsatisfiable.
  const stubRemovals = (Array.isArray(stubIdsToRemove) ? stubIdsToRemove : []).map((stubId) => ({
    kind: 'removeStub',
    authorId: stubId,
    personCurie: null,
    steps: [{ kind: 'deleteAuthorRow', author_id: stubId }],
  }));
  return [...unlinks, ...stubRemovals, ...plans, ...flags];
};
