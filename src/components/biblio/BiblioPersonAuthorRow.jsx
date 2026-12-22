// One author's block: who they are on the paper, which existing people they might
// be, and the person to create if they are none of them.
//
// Every author renders at once -- there is no per-author collapse, because seeing the
// reference's authors together is the point. That makes vertical space the scarce
// resource, so the two things that are only sometimes needed collapse instead: the
// list of suggestions (a count until you open it) and, once a selection is confirmed,
// the comparison. person_editor.cgi fits an author in a couple of lines and this aims
// at the same.
import Row from 'react-bootstrap/Row';
import Col from 'react-bootstrap/Col';
import Form from 'react-bootstrap/Form';
import Alert from 'react-bootstrap/Alert';
import Button from 'react-bootstrap/Button';
import Spinner from 'react-bootstrap/Spinner';

import PersonCuriePicker from '../person/PersonCuriePicker';
import {
  nameFrequencyLine, warningLabels, correspondingChanged, toggleInstitution, addressInstitution,
} from '../../utils/authorPersonDraft';

// Enough suggestions to judge whether the right person is among them without a common
// name filling the screen. The server ranks them and sends at most 20; "show all"
// opens the rest of those, and past them the person search below is the way in.
const MATCHES_SHOWN = 8;

const orcidOf = (person) => {
  const xrefs = (person && person.cross_references) || [];
  const orcid = xrefs.find((x) => x && typeof x.curie === 'string' && x.curie.startsWith('ORCID:'));
  return orcid ? orcid.curie : '';
};

const nameLine = (person) => {
  const names = (person && person.names) || [];
  const primary = names.find((n) => n && n.is_primary) || names[0];
  if (!primary) return '';
  return [primary.first_name, primary.middle_name, primary.last_name].filter(Boolean).join(' ');
};

const institutionLines = (person) => {
  const insts = (person && person.institutions) || [];
  return {
    current: insts.filter((i) => i && !i.date_made_old_institution).map((i) => i.institution),
    old: insts.filter((i) => i && i.date_made_old_institution).map((i) => i.institution),
  };
};

const emailLine = (person) => {
  const emails = (person && person.emails) || [];
  const active = emails.filter((e) => e && !e.date_made_old_email);
  return (active.length ? active : emails).map((e) => e.email_address).filter(Boolean).join(', ');
};

// A person curie as a link to their Person page, opened in a new tab so the curator
// never loses a page of half-filled drafts to check one record. Same URL shape
// Person.js reads (?personCurie=) and LaboratoryDisplay already links with.
const PersonLink = ({ curie }) => (
  <a
    href={`/person?personCurie=${encodeURIComponent(curie)}`}
    target="_blank"
    rel="noopener noreferrer"
  >
    {curie}
  </a>
);

// An ORCID curie ("ORCID:0000-...") as a link to its orcid.org record, in a new tab,
// so the curator can check whose it is without leaving the drafts.
const OrcidLink = ({ curie }) => {
  if (!curie) return null;
  const id = curie.replace(/^ORCID:/, '');
  return (
    <a href={`https://orcid.org/${encodeURIComponent(id)}`} target="_blank" rel="noopener noreferrer">
      {curie}
    </a>
  );
};

/**
 * The selected person's stored values beside the values derived from the author.
 *
 * Deliberately read-only, with no swap or overwrite control: how a swap should
 * behave has not been settled with curators yet, and guessing would write the wrong
 * thing into records that are already correct. Showing the differences is what lets
 * that conversation happen against real data.
 */
export const ComparePanel = ({ person, fields }) => {
  if (!person) return null;
  const insts = institutionLines(person);
  const rows = [
    ['display name', fields.display_name, person.display_name],
    ['name', [fields.first_name, fields.middle_name, fields.last_name].filter(Boolean).join(' '), nameLine(person)],
    ['orcid',
      fields.orcid ? <OrcidLink curie={`ORCID:${fields.orcid}`} /> : '',
      orcidOf(person) ? <OrcidLink curie={orcidOf(person)} /> : ''],
    ['email', fields.email, emailLine(person)],
    ['institution', '', insts.current.join('; ')],
    ['old institution', '', insts.old.join('; ')],
  ];
  return (
    <div style={{ margin: '0.2rem 0', padding: '0.25rem 0.4rem', background: '#f7f7f7', border: '1px solid #ddd' }}>
      <div className="biblio-person-muted">
        <strong>Compare</strong> — read-only; nothing here is written.
      </div>
      <Row style={{ fontWeight: 'bold', fontSize: '0.8rem' }}>
        <Col sm="3">field</Col>
        <Col sm="4">from this paper</Col>
        <Col sm="5">stored on <PersonLink curie={person.curie} /></Col>
      </Row>
      {rows.map(([label, fromPaper, stored]) => (
        <Row key={label} style={{ fontSize: '0.8rem' }}>
          <Col sm="3">{label}</Col>
          <Col sm="4" style={{ color: '#666' }}>{fromPaper || <span>&mdash;</span>}</Col>
          <Col sm="5">{stored || <span style={{ color: '#999' }}>&mdash;</span>}</Col>
        </Row>
      ))}
    </div>
  );
};

const BiblioPersonAuthorRow = ({
  author, draft, staged, matches, matchState, matchInfo, selectedPersonDetail,
  errors, result, disabled, matchesOpen, showAllMatches,
  onToggleMatches, onRetryMatches, onToggleShowAll, onChange, onToggleUnlink, metaLabel, metaSlotClass, showMeta,
}) => {
  // isLinked, not the curie: an author loaded from the reference carries person_id but
  // no curie until it is resolved, and treating that gap as "unlinked" is what made a
  // reloaded page offer to create a person who already exists.
  //
  // A link staged to be removed counts as unlinked for everything below, so the
  // suggestions and create open up and a replacement can go in the same commit.
  const unlinkPending = !!(draft.isLinked && draft.pendingUnlink);
  const linked = !!draft.isLinked && !unlinkPending;
  const creating = draft.mode === 'create';
  const linking = draft.mode === 'link';
  const shown = showAllMatches ? matches : matches.slice(0, MATCHES_SHOWN);
  const info = matchInfo || { badges: {}, total: matches.length, nameFrequency: 0, warnings: [] };
  const frequency = nameFrequencyLine(author, info.nameFrequency);

  const setField = (key, value) => onChange({ fields: { ...draft.fields, [key]: value } });
  const meta = metaLabel ? metaLabel(author.updated_by, author.date_updated) : null;

  return (
    <div className="biblio-person-author">
      <div className="biblio-person-author-head">
        {/* Fixed-width and first, so every author's name starts at the same x position
            however many suggestions were found. */}
        {/* An already-linked author gets neither slot's content: there is nothing to
            suggest and nothing to create while the link stands. The slots stay in place
            so names keep their column. */}
        <span className="biblio-person-slot-possible">
          {linked || matchState === 'off' ? null : matchState === 'loading' ? (
            <span className="biblio-person-muted">
              <Spinner animation="border" size="sm" /> searching…
            </span>
          ) : matchState === 'error' ? (
            <span style={{ color: '#a00', fontSize: '0.85rem' }}>
              search failed{' '}
              <button type="button" className="biblio-person-toggle"
                disabled={disabled} onClick={onRetryMatches}>retry</button>
            </span>
          ) : (
            <button type="button" className="biblio-person-toggle"
              disabled={disabled} onClick={onToggleMatches}>
              {matches.length} suggestions {matchesOpen ? '▾' : '▸'}
            </button>
          )}
        </span>

        <span className="biblio-person-slot-create">
          {linked ? null : (
            <Form.Check
              type="checkbox"
              id={`create-${author.author_id}`}
              label="create"
              disabled={disabled || linking}
              checked={creating}
              onChange={(e) => onChange({ mode: e.target.checked ? 'create' : 'none' })}
            />
          )}
        </span>

        {/* Every author, linked or not: whether someone is a corresponding author has
            nothing to do with their person link. Staged like everything else here, and
            purple until Commit writes it, as the editor marks an unsaved value. */}
        <span
          className={`biblio-person-slot-corresponding${correspondingChanged(draft) ? ' updated' : ''}`}
          data-testid={`corresponding-slot-${author.author_id}`}
        >
          <Form.Check
            type="checkbox"
            id={`corresponding-${author.author_id}`}
            label="corresponding"
            disabled={disabled}
            checked={!!draft.corresponding}
            onChange={(e) => onChange({ corresponding: e.target.checked })}
          />
        </span>

        <span style={{ flex: 1, minWidth: 0 }}>
          <strong>
            {author.author_order === null || author.author_order === undefined
              ? '(no order)' : `${author.author_order}.`}{' '}
            {author.name || [author.first_name, author.last_name].filter(Boolean).join(' ') || '(unnamed)'}
          </strong>
          {author.affiliations && author.affiliations.length > 0 ? (
            <span className="biblio-person-muted"> · {author.affiliations.join(' | ')}</span>
          ) : null}
        </span>

        {/* The outcome trails the author info rather than taking a fixed slot: a curie
            plus a name is far wider than a count, and padding every row to fit one
            would undo the compaction the fixed slots buy. */}
        {draft.isLinked ? (
          <span style={{
            color: unlinkPending ? '#a00' : '#2a6', fontSize: '0.85rem', whiteSpace: 'nowrap',
          }}>
            {unlinkPending ? <span style={{ textDecoration: 'line-through' }}>linked to</span> : 'linked to'}{' '}
            {draft.existingPersonCurie
              ? <PersonLink curie={draft.existingPersonCurie} />
              // Still resolving from person_id, or -- since nothing retries it -- it
              // never will. Either way better than a dead link, but the two must not
              // look alike: an ellipsis on a terminal failure claims a request that
              // will never land.
              : draft.resolveFailed
                ? (
                  <span style={{ color: '#a00' }}>
                    person {draft.existingPersonId} (lookup failed)
                  </span>
                )
                : <span className="biblio-person-muted">person {draft.existingPersonId}…</span>}
            {draft.existingPersonName ? ` (${draft.existingPersonName})` : ''}
            {unlinkPending ? ' — will be unlinked on Commit' : ''}
            {' '}
            {/* Staged like everything else on the screen: nothing is written until
                Commit, and "undo" puts the link back as it was. */}
            <Button
              size="sm"
              variant={unlinkPending ? 'outline-secondary' : 'outline-danger'}
              disabled={disabled}
              onClick={onToggleUnlink}
            >
              {unlinkPending ? 'undo' : 'remove'}
            </Button>
          </span>
        ) : null}
        {!linked && linking && !matchesOpen ? (
          // Confirmed: the list and the comparison are gone and only the outcome stays,
          // which is all the curator needs while working further down the page.
          <span style={{ fontSize: '0.85rem', whiteSpace: 'nowrap' }}>
            → <strong><PersonLink curie={draft.selectedPerson.curie} /></strong>{' '}
            {draft.selectedPerson.name ? `(${draft.selectedPerson.name})` : ''}{' '}
            <button type="button" className="biblio-person-toggle"
              disabled={disabled} onClick={onToggleMatches}>change</button>
          </span>
        ) : null}

        {/* Last on the line, like the person and laboratory screens: who last touched
            this author row and when. Hidden entirely when both toggles are off. */}
        {showMeta ? (
          <span className={`biblio-person-muted ${metaSlotClass}`} title={meta || ''}>
            {meta}
          </span>
        ) : null}
      </div>

      {linked ? null : (
        <>
          {/* Red like the panel's other blocking alerts: the curator has to decide this
              one, because the weekly ORCID linking skipped it. */}
          {warningLabels(info.warnings).map((text) => (
            <div key={text} style={{ color: '#a00', fontSize: '0.85rem' }}>{text}</div>
          ))}

          {matchesOpen ? (
            <div style={{ borderLeft: '2px solid #eee', paddingLeft: '0.4rem' }}>
              {matchState === 'done' && matches.length === 0 ? (
                <div className="biblio-person-muted">
                  No existing person matches this name — create one below.
                </div>
              ) : null}
              {frequency ? <div className="biblio-person-muted">{frequency}</div> : null}

              {shown.map((person) => (
                <Form.Check
                  key={person.curie}
                  type="radio"
                  id={`match-${author.author_id}-${person.curie}`}
                  name={`match-${author.author_id}`}
                  disabled={disabled}
                  checked={!!(draft.selectedPerson && draft.selectedPerson.curie === person.curie)}
                  onChange={() => onChange({
                    mode: 'link',
                    selectedPerson: { curie: person.curie, name: person.display_name || '' },
                  })}
                  label={
                    <span>
                      {person.display_name || '(no name)'}{' '}
                      <span className="biblio-person-muted">
                        {person.curie}
                        {orcidOf(person) ? ` · ${orcidOf(person)}` : ''}
                        {institutionLines(person).current.length
                          ? ` · ${institutionLines(person).current.join('; ')}` : ''}
                      </span>
                      {(info.badges[person.curie] || []).map((badge) => (
                        <span key={badge} className="badge bg-light text-dark"
                          style={{ marginLeft: '0.3rem', fontWeight: 'normal' }}>
                          {badge}
                        </span>
                      ))}
                    </span>
                  }
                />
              ))}

              {matches.length > MATCHES_SHOWN ? (
                <button type="button" className="biblio-person-toggle" onClick={onToggleShowAll}>
                  {showAllMatches
                    ? 'show fewer'
                    : `showing ${MATCHES_SHOWN} of ${matches.length} — show all`}
                </button>
              ) : null}
              {info.total > matches.length ? (
                <div className="biblio-person-muted">
                  {`the ${matches.length} best of ${info.total} matches — use the person search for others`}
                </div>
              ) : null}

              <Row>
                <Col sm="7">
                  <PersonCuriePicker
                    id={`person-search-${author.author_id}`}
                    value={draft.selectedPerson ? draft.selectedPerson.curie : null}
                    valueName={draft.selectedPerson ? draft.selectedPerson.name : ''}
                    disabled={disabled}
                    placeholder="or search for a person yourself"
                    onChange={(picked) => onChange(
                      picked
                        ? { mode: 'link', selectedPerson: { curie: picked.curie, name: picked.name } }
                        : { mode: 'none', selectedPerson: null },
                    )}
                  />
                </Col>
                <Col sm="5">
                  {linking ? (
                    <>
                      <Button variant="outline-secondary" size="sm" disabled={disabled}
                        onClick={() => onChange({ mode: 'none', selectedPerson: null })}>
                        clear selection
                      </Button>{' '}
                      {/* Confirming is what collapses the list and the comparison.
                          Selecting alone must not, or a misclicked radio would hide the
                          evidence the curator needs to notice it was wrong. */}
                      <Button variant="primary" size="sm" disabled={disabled}
                        onClick={onToggleMatches}>
                        confirm selection
                      </Button>
                    </>
                  ) : null}
                </Col>
              </Row>

              {linking ? <ComparePanel person={selectedPersonDetail} fields={draft.fields} /> : null}
            </div>
          ) : null}

          {creating ? (
            <>
              <Row>
                <Col sm="2">
                  <Form.Control type="text" size="sm" placeholder="standard name"
                    aria-label={`display name for author ${author.author_id}`}
                    value={draft.fields.display_name}
                    onChange={(e) => setField('display_name', e.target.value)} />
                </Col>
                <Col sm="2">
                  <Form.Control type="text" size="sm" placeholder="first"
                    aria-label={`first name for author ${author.author_id}`}
                    value={draft.fields.first_name}
                    onChange={(e) => setField('first_name', e.target.value)} />
                </Col>
                <Col sm="1">
                  <Form.Control type="text" size="sm" placeholder="mid"
                    aria-label={`middle name for author ${author.author_id}`}
                    value={draft.fields.middle_name}
                    onChange={(e) => setField('middle_name', e.target.value)} />
                </Col>
                <Col sm="2">
                  <Form.Control type="text" size="sm" placeholder="last"
                    aria-label={`last name for author ${author.author_id}`}
                    value={draft.fields.last_name}
                    onChange={(e) => setField('last_name', e.target.value)} />
                </Col>
                <Col sm="3">
                  <Form.Control type="text" size="sm" placeholder="orcid (id only)"
                    aria-label={`orcid for author ${author.author_id}`}
                    value={draft.fields.orcid}
                    onChange={(e) => setField('orcid', e.target.value)} />
                </Col>
                <Col sm="2">
                  <Form.Control type="text" size="sm" placeholder="email"
                    aria-label={`email for author ${author.author_id}`}
                    value={draft.fields.email}
                    onChange={(e) => setField('email', e.target.value)} />
                </Col>
              </Row>
              {/* One line per numbered institution. A person can have several current
                  and several old institutions, but only one address: it comes from the
                  current one marked "address" (the author's first affiliation to start). */}
              {staged.length === 0 ? null : (
                <table className="biblio-person-inst-choice">
                  <thead>
                    <tr className="biblio-person-muted">
                      <th>current</th>
                      <th>old</th>
                      <th title="address, webpage and comment come from this one">address</th>
                      <th>institution</th>
                    </tr>
                  </thead>
                  <tbody>
                    {staged.map((inst) => {
                      const isCurrent = (draft.instChoices || []).includes(inst.number);
                      return (
                        <tr key={inst.number}>
                          <td>
                            <Form.Check type="checkbox" id={`cur-${author.author_id}-${inst.number}`}
                              aria-label={`current institution ${inst.number} for author ${author.author_id}`}
                              checked={isCurrent}
                              onChange={() => onChange(toggleInstitution(draft, inst.number, 'current'))} />
                          </td>
                          <td>
                            <Form.Check type="checkbox" id={`old-${author.author_id}-${inst.number}`}
                              aria-label={`old institution ${inst.number} for author ${author.author_id}`}
                              checked={(draft.oldInstChoices || []).includes(inst.number)}
                              onChange={() => onChange(toggleInstitution(draft, inst.number, 'old'))} />
                          </td>
                          <td>
                            <Form.Check type="radio" name={`address-${author.author_id}`}
                              id={`addr-${author.author_id}-${inst.number}`}
                              aria-label={`address from institution ${inst.number} for author ${author.author_id}`}
                              disabled={!isCurrent}
                              checked={isCurrent && addressInstitution(draft) === inst.number}
                              onChange={() => onChange({ addressInst: inst.number })} />
                          </td>
                          <td>[{inst.number}] {inst.institution || inst.raw || '(blank)'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </>
          ) : null}
        </>
      )}

      {/* Red, not the cream of an advisory alert: every one of these disables Commit. */}
      {errors.length > 0 ? (
        <Alert variant="danger">
          {errors.map((message) => <div key={message}>{message}</div>)}
        </Alert>
      ) : null}

      {/* Failures only: a successful commit re-renders the author as a linked row, which
          says the same thing in the place the curator already reads it. */}
      {result && !result.ok ? (
        <Alert variant="danger">
          <div>{result.message}</div>
          {result.removedPersonCurie ? (
            // Unlinks run first, so the old link is gone even though the new one failed.
            <div>
              The previous link to {result.removedPersonCurie} was removed by this commit, so
              this author has no person now.
            </div>
          ) : null}
          {result.createdPersonCurie ? (
            <div>
              {/* The person exists even though the rest failed. Saying so is what stops a
                  curator re-running the create and minting a second AGRKB id for the same
                  human -- the draft has already pinned itself to this curie. */}
              <strong><PersonLink curie={result.createdPersonCurie} /> was created</strong>
              {' '}and will not be created again; committing again retries only what failed.
            </div>
          ) : null}
        </Alert>
      ) : null}

      {/* Separate from the link result above: the flag is saved on its own, so either can
          fail while the other went through. The box stays purple until it is saved. */}
      {draft.correspondingError ? (
        <Alert variant="danger">
          {draft.correspondingError}. Committing again retries it.
        </Alert>
      ) : null}
    </div>
  );
};

export default BiblioPersonAuthorRow;
