// The (?) help on the author-person screen: one click-to-open button, and the text
// for each section in curator terms, including the workflow status beside its
// dropdown -- all of the page's help text is here.
import OverlayTrigger from 'react-bootstrap/OverlayTrigger';
import Popover from 'react-bootstrap/Popover';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faQuestionCircle } from '@fortawesome/free-regular-svg-icons';

const LIST = { paddingLeft: '1.1rem', marginBottom: '0.4rem' };
const PARA = { marginBottom: '0.4rem' };

// Click-to-open like the search-bar and query-builder ?s, with the same outline icon,
// so every ? in the app behaves alike. A native <button> so it is keyboard operable.
// Sized to the small text beside it, not the 20px the header ?s use.
export const HelpButton = ({ label, overlay }) => (
  <OverlayTrigger trigger="click" placement="bottom-start" rootClose overlay={overlay}>
    <button
      type="button"
      aria-label={label}
      aria-haspopup="dialog"
      style={{
        display: 'inline-flex', alignItems: 'center', border: 'none', padding: 0,
        background: 'none', color: 'inherit', lineHeight: 1, cursor: 'pointer',
        verticalAlign: 'middle', marginRight: '0.3rem',
      }}
    >
      <FontAwesomeIcon
        icon={faQuestionCircle}
        style={{ width: '0.95rem', height: '0.95rem', color: '#666' }}
      />
    </button>
  </OverlayTrigger>
);

// Long enough to need a scroll on a small screen rather than run off the bottom.
const helpPopover = (id, title, body) => (
  <Popover id={id} style={{ maxWidth: '34rem' }}>
    <Popover.Title as="h3">{title}</Popover.Title>
    <Popover.Content style={{ maxHeight: '70vh', overflowY: 'auto' }}>{body}</Popover.Content>
  </Popover>
);

export const AUTHORS_HELP = helpPopover('biblio-person-authors-help', 'Authors and suggestions', (
  <>
    <p style={PARA}>
      <strong>Where it comes from.</strong> Author names, order and affiliations usually come
      from PubMed; corrections go in the Editor tab. Older PubMed records often list an
      affiliation only for the first author.
    </p>
    <p style={PARA}>
      <strong>Already connected.</strong> Each week, authors whose ORCID or email clearly
      matches a person are connected automatically. A connected author shows
      &ldquo;linked to AGRKB:&hellip;&rdquo;, which opens that person in a new tab.
    </p>
    {/* Mirrors the sort key in the API's author_person_matching.py: keep them in step. */}
    <p style={PARA}>
      <strong>Suggestions</strong> appear for authors with no person (or one marked for
      removal). Best first:
    </p>
    <ol style={LIST}>
      <li>Same ORCID or email, when the weekly job would link it.</li>
      <li>Same ORCID or email that the job refused, so you decide: different surname, ORCID
        differs, or an email several people share.</li>
      <li>Same surname (accents and punctuation ignored, so García-López = Garcia Lopez). For
        a name stored only as &ldquo;Doe AJ&rdquo;, the other word is also tried as the
        surname.</li>
    </ol>
    <p style={PARA}>Within each, these come first:</p>
    <ul style={LIST}>
      <li>someone in the same lab as, or linked by lineage to, a person already on the paper;</li>
      <li>then by first name: full, partial (Chris / Christopher), initial only, no first name;</li>
      <li>then fewer conflicts (a different middle initial ranks lower);</li>
      <li>then more papers with this paper&rsquo;s authors;</li>
      <li>then more times connected under this name.</li>
    </ul>
    <p style={PARA}>
      &ldquo;First name differs&rdquo; (same initial, different name) is always last. So is
      anyone a curator removed from this author before. People already on the paper are
      never suggested.
    </p>
    <p style={PARA}>
      Up to 8 show, &ldquo;show all&rdquo; goes to 20, and beyond that use the person search.
      &ldquo;N people named Doe J&rdquo; counts the name matches. A red ORCID warning means
      the ORCID is also on another author of this paper, so it wasn&rsquo;t linked
      automatically.
    </p>
    <p style={PARA}>
      <strong>Badges:</strong> ORCID / email match · &hellip;different surname · &hellip;ORCID
      differs · email shared by several people · first name matches / partly matches /
      initial matches / surname only / first name differs · same lab as a co-author ·
      lineage with a co-author · middle initial differs · a curator unlinked this before ·
      N papers with co-authors · linked under this name N times before
    </p>
    <p style={PARA}>
      <strong>Each suggestion line</strong> shows the name, AGRKB id, ORCID, current
      institution, and badges.
    </p>
    <p style={PARA}><strong>Choosing someone.</strong></p>
    <ul style={LIST}>
      <li>Click a suggestion, or search for a person yourself.</li>
      <li>A compare box then shows what the paper has next to what is stored on that person.</li>
      <li>&ldquo;confirm selection&rdquo; collapses the list to one line, and
        &ldquo;change&rdquo; reopens it.</li>
      <li>&ldquo;clear selection&rdquo; undoes the choice.</li>
    </ul>
    <p style={PARA}><strong>Create.</strong> Tick &ldquo;create&rdquo; to make a new person from this author.</p>
    <ul style={LIST}>
      <li>Standard name and last name are required. First, middle, ORCID (the id only) and
        email are optional.</li>
      <li>Tick any number of current and old institutions from the numbered list in
        Institutions. All of the author&rsquo;s own affiliations start ticked as current.</li>
      <li>&ldquo;address&rdquo; marks the current institution that supplies the address,
        webpage and comment, the author&rsquo;s first affiliation to start; a person has one
        address. Every current institution with a lab adds the person to that lab.</li>
    </ul>
    <p style={PARA}>
      <strong>Corresponding.</strong> Tick or untick &ldquo;corresponding&rdquo; on any
      author, linked or not, to set whether they are a corresponding author of this paper
      &mdash; the same flag as the Editor&rsquo;s &ldquo;corresponding&rdquo;. It turns purple
      until Commit saves it.
    </p>
    <p style={PARA}>
      <strong>Remove.</strong> &ldquo;remove&rdquo; on a connected author marks the link to be
      removed. Suggestions then open, so you can connect someone else in the same Commit.
      &ldquo;undo&rdquo; puts the link back.
    </p>
    <p style={{ marginBottom: 0 }}>
      <strong>Commit.</strong> Nothing is saved until you press Commit; that includes links,
      creates, removals, corresponding authors and the workflow status. The ? beside the workflow status explains
      how the status is chosen. Nothing here can be changed, and no suggestions are loaded,
      unless the paper is in author-person curation for your MOD.
    </p>
  </>
));

export const INSTITUTIONS_HELP = helpPopover('biblio-person-institutions-help', 'Institutions', (
  <>
    <ul style={LIST}>
      <li>Each different affiliation on this paper is listed once and numbered, so that
        authors at the same place share it, with the numbers of the authors who gave it.
        An author with several affiliations (written with &ldquo;;&rdquo; between them) gets
        one entry for each. You can add others with &ldquo;+ add institution&rdquo;.</li>
      <li>The fields are filled in from the affiliation, which is shown above them; check
        them against it. The institution reads &ldquo;Name; City State, Country&rdquo;, or the
        whole affiliation when its name can&rsquo;t be told. Add any other affiliation after the
        country, such as &ldquo;; WormBase&rdquo;.</li>
      <li>When you create a person, the institutions you tick for them are copied onto that
        person, with the address, webpage and comment of the one marked
        &ldquo;address&rdquo;. No institution record is created in ABC.</li>
      <li>If you pick a lab here, a person created with this as a current institution is
        also added as a member of that existing lab.</li>
    </ul>
    <p style={{ marginBottom: 0 }}>
      Nothing here is saved unless an author uses it and you press Commit.
    </p>
  </>
));

export const STUBS_HELP = helpPopover('biblio-person-stubs-help', 'People who are not an Author', (
  <ul style={{ ...LIST, marginBottom: 0 }}>
    <li>These are people attached to the paper without being one of its authors. Usually a
      curator or an import knew the person belonged to the paper but not which author they
      were.</li>
    <li>Pick which author each one is, and Commit joins them: that author becomes linked to
      the person, and this entry goes away.</li>
    <li>&ldquo;remove&rdquo; deletes the entry instead.</li>
    <li>This section shows only when the paper has such people.</li>
  </ul>
));

// The rules suggestWorkflowStatus applies, in curator terms.
export const STATUS_HELP = (
  <Popover id="biblio-person-status-help" style={{ maxWidth: '30rem' }}>
    <Popover.Title as="h3">How the workflow status is set</Popover.Title>
    <Popover.Content>
      <p style={{ marginBottom: '0.4rem' }}>
        Connections and the status are changed only on this page, and only when you press
        Commit. The dropdown shows the status Commit will set, chosen from your changes:
      </p>
      <ul style={{ paddingLeft: '1.1rem', marginBottom: '0.4rem' }}>
        <li>No changes: the status stays as it is.</li>
        <li>You connect authors (link, create, or assign a person who is not an author) and every
          author will have a person: <strong>Done</strong>, from any status, including Blocked.</li>
        <li>You connect authors but some will still have no person: <strong>In progress</strong>,
          unless the paper is <strong>Blocked</strong>, which stays Blocked.</li>
        <li>You only remove connections: <strong>In progress</strong> if the paper was Done,
          otherwise the status stays as it is.</li>
        <li>Removing a person who is not an author never changes the status.</li>
      </ul>
      <p style={{ marginBottom: '0.4rem' }}>
        You can pick any status yourself before Commit; your choice is kept whatever else you change.
        To set a status without changing any connections, just pick it and Commit.
      </p>
      <p style={{ marginBottom: 0 }}>
        Done is not set if any change fails, and a status chosen for you is not set if every
        change fails; you are told why. Nothing can be changed here
        unless the paper already has an author-person workflow status for your MOD.
      </p>
    </Popover.Content>
  </Popover>
);

// Hover text on the status dropdown, for a curator who has not opened the ?.
export const STATUS_TITLE = 'Choosing a status stages it; it is written when you press the button, '
  + 'after the author changes. See the ? for how the status is chosen for you.';
