import React, {useEffect, useMemo, useState} from 'react';
import {useDispatch, useSelector} from 'react-redux';
import Container from 'react-bootstrap/Container';
import Row from 'react-bootstrap/Row';
import Col from 'react-bootstrap/Col';
import {Link} from 'react-router-dom';
import {
    setGetReferenceCurieFlag,
    setReferenceCurie,
    downloadReferencefile
} from '../../actions/biblioActions';
import {Badge, Form, Modal} from 'react-bootstrap';
import {setSearchError, searchXref} from '../../actions/searchActions';
import Button from 'react-bootstrap/Button';
import {FontAwesomeIcon} from "@fortawesome/react-fontawesome";
import {faFilePdf, faPenSquare, faImage, faPeopleArrows} from "@fortawesome/free-solid-svg-icons";
import { api } from "../../api";
import { useHistory } from "react-router-dom";
import { normalizeDisplayPrefs, xrefPrefix, journalInfoFromCitation, stripMarkup } from './settings/searchDisplayPrefs';
import { xrefUrl } from '../../utils/xrefCurie';
import AiCurationButton from './AiCurationButton';

// Highlighted fields that hold a list of values; their matches are separate
// values, while the matches of a text field are passages from one text.
const LIST_HIGHLIGHT_FIELDS = ['keywords', 'mesh', 'authors', 'authors.orcid'];

// Repeated fragments are shown once: a MeSH heading is indexed once per
// qualifier, so "DNA Damage" can come back several times.
export const joinHighlightFragments = (field, fragments) => {
  if (!Array.isArray(fragments)) return fragments;
  return [...new Set(fragments)].join(LIST_HIGHLIGHT_FIELDS.includes(field) ? ', ' : ' &hellip; ');
};

const MatchingTextBox = (highlight) => {
  return (
    <div className="searchRow-other"> <span className="search-match-label">Matching metadata:</span>
      <table><tbody>
        {Object.keys(highlight.matches).map((match,index) => (
          <tr><td class="highlight-label">{match}</td><td class="highlight-value" dangerouslySetInnerHTML={{__html: joinHighlightFragments(match, highlight.matches[match])}} /></tr>
        ))}
      </tbody></table>
    </div>
  )
}

// SCRUM-7110: the full-text sentences that matched (signed-in users only),
// grouped by the Markdown file they come from, so each file's class and name are
// shown once. The API sends them HTML-escaped with the matches in <em>.
export const groupPassagesByFile = (passages) => {
  const groups = [];
  const byKey = new Map();
  for (const passage of passages || []) {
    const key = passage.file ? `rf-${passage.file.referencefile_id}` : `src-${passage.source}`;
    if (!byKey.has(key)) {
      const group = { file: passage.file || null, source: passage.source, passages: [] };
      byKey.set(key, group);
      groups.push(group);
    }
    byKey.get(key).passages.push(passage);
  }
  return groups;
};

// The indexed files are all Markdown; older API versions do not send the extension.
const fileName = (file) => `${file.display_name}.${file.file_extension || 'md'}`;

// The file a passage comes from: its name (that of the original file when
// known), then one link per format: "md" for the Markdown the sentences come
// from, and the original's extension ("pdf", "nxml", "docx", ...).
const FormatLink = ({ file, label, testId }) => {
  const dispatch = useDispatch();
  if (!file.referencefile_id) return null;
  return (
    <button className="button-to-link" data-testid={testId} title={`Download ${fileName(file)}`}
            style={{ marginLeft: '6px' }}
            onClick={() => dispatch(downloadReferencefile(file.referencefile_id, fileName(file)))}>
      {label}
    </button>
  );
};

const PassageFile = ({ file }) => {
  const source = file.source;
  return (
    <>
      <span data-testid="fulltext-passage-file-name">{source ? source.display_name : file.display_name}</span>
      <FormatLink file={file} label={file.file_extension || 'md'} testId="fulltext-passage-file-download" />
      {source && <FormatLink file={source} label={(source.file_extension || '').toLowerCase() || source.file_class}
                             testId="fulltext-passage-source-download" />}
    </>
  );
};

// One matching sentence. A long one (table text, a figure legend) comes cut
// around its matches, with the whole sentence in full_text to show on request.
const PassageItem = ({ passage }) => {
  const [whole, setWhole] = useState(false);
  return (
    <li>
      <span className="highlight-value"
            dangerouslySetInnerHTML={{ __html: whole && passage.full_text ? passage.full_text : passage.text }} />
      {passage.full_text &&
        <button className="button-to-link" data-testid="fulltext-passage-toggle"
                style={{ marginLeft: '6px', fontSize: '0.75rem' }}
                onClick={() => setWhole(!whole)}>
          {whole ? 'show less' : 'show whole sentence'}
        </button>}
    </li>
  );
};

export const FulltextPassagesBox = ({ reference }) => {
  const groups = groupPassagesByFile(reference.fulltext_passages);
  if (groups.length === 0) return null;
  const total = reference.fulltext_sentence_count;
  return (
    <div className="searchRow-other" data-testid="fulltext-passages">
      <span className="search-match-label">Matching fulltext sentences{total ? ` (${total.toLocaleString()})` : ''}:</span>
      {groups.map((group, g) => (
        <div key={g} style={{ marginTop: '2px' }}>
          <div style={{ fontSize: '0.75rem', color: '#6c757d' }} data-testid="fulltext-passage-file">
            <Badge variant={group.source === 'supplement' ? 'secondary' : 'info'} style={{ marginRight: '4px' }}>
              {group.file ? group.file.file_class : group.source}
            </Badge>
            {group.file && <PassageFile file={group.file} />}
          </div>
          <ul style={{ marginBottom: 0, paddingLeft: '1.2em' }}>
            {group.passages.map((passage, i) => <PassageItem key={i} passage={passage} />)}
          </ul>
        </div>
      ))}
    </div>
  );
};

// SCRUM-7110: a sentence search with a single keyword runs as a document
// search (one word is alone in any sentence it is in); the API reports
// it as switched_from_scope. Tell the user once per such search, unless they
// asked not to be told again.
export const SCOPE_SWITCH_NOTICE_KEY = 'abc.search.hideSentenceScopeSwitchNotice';

const scopeSwitchNoticeHidden = () => {
  try { return window.localStorage.getItem(SCOPE_SWITCH_NOTICE_KEY) === 'true'; }
  catch (e) { return false; }
};

export const ScopeSwitchNotice = () => {
  const info = useSelector(state => state.search.fulltextInfo);
  const [show, setShow] = useState(false);
  const [dontShowAgain, setDontShowAgain] = useState(false);
  useEffect(() => {
    if (info && info.switched_from_scope === 'sentence' && !scopeSwitchNoticeHidden()) {
      setDontShowAgain(false);
      setShow(true);
    }
  }, [info]);
  const close = () => {
    if (dontShowAgain) {
      try { window.localStorage.setItem(SCOPE_SWITCH_NOTICE_KEY, 'true'); } catch (e) { /* private mode */ }
    }
    setShow(false);
  };
  return (
    <Modal show={show} onHide={close} data-testid="scope-switch-notice">
      <Modal.Header closeButton>
        <Modal.Title style={{ fontSize: '1.1rem' }}>Switched to document search</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <p>
          A sentence search needs at least two things to find together, such as two keywords,
          or a keyword and an entity or entity type. This search has only one
          {info && (info.keywords || []).length === 1 ? <> (<strong>"{info.keywords[0]}"</strong>)</> : null},
          so it was run as a document search, which also finds the word in the title, abstract and
          other metadata. The search scope has been set to full text; add a second keyword or an entity
          and choose Sentence again for a sentence search.
        </p>
        {(info?.topics_without_entity_tags || []).length > 0 &&
          <p style={{ marginBottom: 0 }}>
            The selected topics have no tags naming an entity, so they only filter the papers and cannot be
            matched in a sentence.
          </p>}
        <Form.Check type="checkbox" id="scope-switch-dont-show" className="mt-3"
                    label="Don't show this message in the future"
                    checked={dontShowAgain} onChange={e => setDontShowAgain(e.target.checked)} />
      </Modal.Body>
      <Modal.Footer>
        <Button variant="primary" size="sm" onClick={close}>OK</Button>
      </Modal.Footer>
    </Modal>
  );
};

// SCRUM-7110: a sentence search whose candidate papers were capped says so,
// because then the paper count is not the full answer.
export const FulltextSummary = () => {
  const info = useSelector(state => state.search.fulltextInfo);
  if (!info || !info.truncated) return null;
  return (
    <div style={{ fontSize: '0.8rem', color: '#555', margin: '4px 0 8px' }} data-testid="fulltext-summary">
      Candidates capped: add a keyword or a filter to narrow.
    </div>
  );
};

const SearchResultItem = ({ reference }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const crossReferenceResults = useSelector(state => state.search.crossReferenceResults);
  // Display profile (SCRUM-6512): section order/visibility, xref prefix
  // selection, icons and the author->person link. null (no profile loaded)
  // normalizes to the defaults, which render the card exactly as before.
  // Select the raw value and memoize the normalization: normalizing inside the
  // selector returns a fresh object per call, and useSelector's === comparison
  // would then re-render every card on any dispatch anywhere in the app.
  const rawDisplayPrefs = useSelector(state => state.search.searchDisplayPrefs);
  const displayPrefs = useMemo(() => normalizeDisplayPrefs(rawDisplayPrefs), [rawDisplayPrefs]);
  const dispatch = useDispatch();

  const FileDownloadIcon = ({curie}) => {
      const curiePDFIDsMap = useSelector(state => state.search.curiePDFIDsMap);

      const downloadPDFfile = (referencefileId) => {
          api.get('/reference/referencefile/download_file/' + referencefileId, {
              responseType: 'blob'
          }).then(response => {
              const blob = new Blob([response.data], { type: 'application/pdf' });
              const pdfUrl = window.URL.createObjectURL(blob);
              window.open(pdfUrl, '_blank');
          })
      }

      return(
          curiePDFIDsMap[curie] ? <Button className = "file-download-button" onClick={() => downloadPDFfile(curiePDFIDsMap[curie])}><FontAwesomeIcon icon={faFilePdf} size= '3x'/></Button> : null
      )
  }

  const TETRedirect = ({ curie }) => {
    const history = useHistory(); // Correct usage of useHistory
    const isSignedIn = useSelector(state => state.isLogged.isSignedIn);
    // Observers are read-only: don't advertise the TET editor (the biblio
    // router would coerce it to display anyway) (SCRUM-6431). The image
    // indicator stays: file management is an observer-permitted read view.
    const cognitoObserver = useSelector(state => state.isLogged.cognitoObserver);
    const goToTET = () => {
        history.push(`/Biblio/?action=entity&referenceCurie=${curie}`); // Use backticks for template literals
    };
    return (
         (isSignedIn && !cognitoObserver) ?  <Button  className="redirect-TET-button"  onClick={goToTET}  >
                          <FontAwesomeIcon icon={faPenSquare} id="TET_icon_id" size='2x'/>
                          <p id="TET_text_id">TET</p>
                      </Button>  : null
    );
  };

  const ImageIndicator = ({ curie, imageCount }) => {
    const history = useHistory();
    const goToFileManagement = () => {
        history.push(`/Biblio/?action=filemanagement&referenceCurie=${curie}`);
    };
    return (
        <Button className="image-indicator"
                title={`${imageCount} image${imageCount === 1 ? '' : 's'} uploaded - click to manage files`}
                onClick={goToFileManagement}>
            <FontAwesomeIcon icon={faImage} size='3x'/>
        </Button>
    );
  };

  const PersonRedirect = ({ curie }) => {
    const history = useHistory();
    // Gate like the TET button (SCRUM-6431): the biblio router only routes
    // signed-in non-observers to the person screen — observers are coerced to
    // the display view and signed-out users get NoAccessAlert, so advertising
    // the icon to them is misleading (review finding).
    const isSignedIn = useSelector(state => state.isLogged.isSignedIn);
    const cognitoObserver = useSelector(state => state.isLogged.cognitoObserver);
    const goToPerson = () => {
        history.push(`/Biblio/?action=person&referenceCurie=${curie}`);
    };
    return (
        (isSignedIn && !cognitoObserver) ?
        <Button title="Open this paper's authors on the person screen"
                onClick={goToPerson}>
            <FontAwesomeIcon icon={faPeopleArrows} size='3x'/>
        </Button> : null
    );
  };

  function toggleAbstract() {
    setIsExpanded(!isExpanded);
  }

  function truncateAbstract(abstract, maxLength) {
    if (abstract === null) {
        return abstract
    }
      // remove specific HTML tags
    const cleanedAbstract = abstract.replace(/<\/?(strong|p)>/g, '');

    if (cleanedAbstract.length <= maxLength) return cleanedAbstract;
    return cleanedAbstract.substr(0, cleanedAbstract.lastIndexOf(' ', maxLength)) + ' ...';
  }

  function formatAbstract(abstract) {
        if (abstract === null) {
            return abstract
        }
        // ff <strong> tags are present, replace <p> with <br> and remove </p>
        if (abstract.includes('<strong>')) {
            return abstract.replace(/<p>/g, '<br>').replace(/<\/p>/g, '');
        }
        return abstract;
  }

  const determineUrl = (xref) => {
      // always use the URL privided by mod - through DQM submission
      // that is stored in cross_reference.pages,
      // falling back to the main URL when there is no page URL. An xref can be in
      // elasticsearch but missing from the database lookup (debezium out of sync);
      // xrefUrl then returns '' to keep the UI from crashing.
      return xrefUrl(crossReferenceResults[xref.curie]);
  };

  // Show every cross-reference type by default, including dataset xrefs
  // (PDB, GEO, ...), so curators can see the xref that matched their search.
  // The display profile can hide individual prefixes (SCRUM-6512).
  const displayedXrefs = (reference.cross_references || []).filter(
    (xref) => !displayPrefs.hiddenXrefPrefixes.includes(xrefPrefix(xref.curie))
  );

  // The action icons live in a card-level rail beside the sections (not inside
  // any section): they used to be absolutely positioned in the xref row, which
  // overlapped the card text once sections could be hidden or reordered
  // (curator finding). Children ordered to match the old left-to-right cluster:
  // person, images, TET, AI Curation Assistant (SCRUM-6211), PDF. The person
  // icon (its own toggle, separate from the other action icons) replaced the
  // "Authors :" label link.
  const icons = (displayPrefs.showIcons || displayPrefs.showPersonIcon) ? (
    <>
      {displayPrefs.showPersonIcon && (
          <PersonRedirect curie={reference.curie}/>
      )}
      {displayPrefs.showIcons && (
          <>
              {reference.image_count > 0 && (
                  <ImageIndicator curie={reference.curie} imageCount={reference.image_count}/>
              )}
              <TETRedirect curie={reference.curie}/>
              <AiCurationButton curie={reference.curie}/>
              <FileDownloadIcon curie = {reference.curie}/>
          </>
      )}
    </>
  ) : null;

  const showSection = (id) => !displayPrefs.hiddenSections.includes(id);

  // The card's customizable sections, rendered below the title in the
  // profile's order. Hiding a section that has no content is a no-op.
  const sectionRenderers = {
    xrefs: () => (
      showSection('xrefs') &&
      <Row key="xrefs"><Col><div className="searchRow-xref">
          <ul>
              <li>
                  <Link to={{pathname: "/Biblio", search: "?action=display&referenceCurie=" + reference.curie}}
                        onClick={() => {
                            dispatch(setReferenceCurie(reference.curie));
                            dispatch(setGetReferenceCurieFlag(true));
                        }}>
                      {reference.curie}
                  </Link>
              </li>
              {displayedXrefs.map((xref, i) => (
                  <li key={i}>
	<span className="obsolete">
	    {xref.is_obsolete === 'false' ? '' : 'obsolete '}
	</span>
                      <a href={determineUrl(xref)} rel="noreferrer noopener" target="_blank">
                          {xref.curie}
                      </a>
                      {xref.curie.startsWith('PMID:') && (
                          <div>
                              <a href={`https://europepmc.org/article/MED/${xref.curie.split(':')[1]}`}
                                 rel="noreferrer noopener" target="_blank">
                                  EuropePMC
                              </a>
                          </div>
                      )}
                  </li>
              ))}
          </ul>
      </div></Col></Row>
    ),
    authors: () => (
      // Author names are plain text, reserved for a future link to each
      // author's own person record; the route to the Biblio person screen is
      // the person icon in the card's action rail (SCRUM-6512).
      showSection('authors') &&
      <div key="authors" className="searchRow-other">Authors : {(reference.authors || []).map((author, i) => (
          <span key={i}>
              {i ? ' ' : ''}
              <span dangerouslySetInnerHTML={{__html: author.name}} />
          </span>
      ))}</div>
    ),
    pubDate: () => {
      if (!showSection('pubDate')) return null;
      // The journal the paper was published in, to the left of the publication
      // date (SCRUM-1463): lets corpus calls that hinge on the journal (e.g.
      // eLife's review model) happen from the card without toggling to the
      // biblio display. Falls back to the journal text in the citation. Both
      // render as plain text, so markup (<i>species</i>) is stripped.
      const journal = stripMarkup(reference.resource_title).trim() ||
        journalInfoFromCitation(reference.citation, reference.title);
      return (
        <div key="pubDate" className="searchRow-other">
          {journal && <span className="searchRow-journal">Journal: {journal}</span>}
          Publication Date: {reference.date_published}
        </div>
      );
    },
    abstract: () => (
      showSection('abstract') &&
      <div key="abstract" className="searchRow-other">
        Abstract:
        <div style={{ cursor: 'pointer' }} onClick={toggleAbstract}>
          <span dangerouslySetInnerHTML={{ __html: isExpanded ? formatAbstract(reference.abstract) : truncateAbstract(reference.abstract, 500) }} />
          <span style={{ color: 'blue', textDecoration: 'underline', marginLeft: '10px' }}>
            {isExpanded ? 'Show Less' : 'Show More'}
          </span>
        </div>
      </div>
    ),
    matchingText: () => (
      // the API sends an empty highlight when nothing matched (no query)
      showSection('matchingText') && Object.keys(reference.highlight || {}).length > 0
        ? <MatchingTextBox key="matchingText" matches={reference.highlight}/>
        : null
    ),
  };

  // Genome-scale summary badges (SCRUM-6614). The indexer collapses TET
  // groups above the large-scale threshold into one summary tag per
  // (entity type, topic); the API surfaces them on the hit as
  // large_scale_tags with resolved ATP names. Rendered outside the
  // customizable sections: saved section orders predate this and it is a
  // data-completeness signal, not a layout choice.
  // One badge per (entity type, topic): the indexer mints one summary tag per
  // sub-group (also split by data_provider, SEA group and owning MOD), so a
  // paper whose alleles span two providers would otherwise show two allele
  // badges that read like a bug (review finding). Sum the counts for display.
  const largeScaleSummaries = (() => {
    const byKey = new Map();
    for (const tag of reference.large_scale_tags || []) {
      const key = `${tag.entity_type || ''}|${tag.topic || ''}`;
      const entry = byKey.get(key) || {
        name: tag.entity_type_name || tag.topic_name || tag.entity_type || 'association',
        count: 0,
        hasCount: false,
      };
      if (tag.entity_count != null) {
        entry.count += tag.entity_count;
        entry.hasCount = true;
      }
      byKey.set(key, entry);
    }
    return [...byKey.values()];
  })();

  // "gene" -> "genes", "protein complex" -> "protein complexes"; names that
  // are already plural ("species") pass through.
  const pluralizeEntityName = (name) =>
    name.endsWith('s') ? name : (/(sh|ch|x|z)$/.test(name) ? `${name}es` : `${name}s`);

  const largeScaleBadges = largeScaleSummaries.length > 0 && (
    <div className="searchRow-other">
      {largeScaleSummaries.map((summary, i) => {
        const count = summary.hasCount ? `${summary.count.toLocaleString()} ` : '';
        return (
          <Badge key={i} variant="info" style={{ marginRight: '6px' }}
                 title="This paper's associations of this type exceed the display threshold; the full list is in the database and on the Biblio page.">
            {`${count}${pluralizeEntityName(summary.name)} (large-scale data)`}
          </Badge>
        );
      })}
    </div>
  );

  return (
    <Row>
      <Col className="Col-general Col-display Col-search" >
        <div className="d-flex">
          <div className="search-card-body">
            <div className="searchRow-title"><Link to={{pathname: "/Biblio", search: "?action=display&referenceCurie=" + reference.curie}} onClick={() => { dispatch(setReferenceCurie(reference.curie)); dispatch(setGetReferenceCurieFlag(true)); }}><span dangerouslySetInnerHTML={{__html: reference.title}} /></Link></div>
            {largeScaleBadges}
            {displayPrefs.sectionOrder.map((id) =>
              sectionRenderers[id] ? sectionRenderers[id]() : null
            )}
            <FulltextPassagesBox reference={reference} />
          </div>
          {icons && <div className="search-card-icons">{icons}</div>}
        </div>
      </Col>
    </Row>
  );
};


const SearchResults = () => {
    const searchResults = useSelector(state => state.search.searchResults);
    const searchSuccess = useSelector(state => state.search.searchSuccess);
    const searchError = useSelector(state => state.search.searchError);
    const dispatch = useDispatch();

    return (
        <div style={{ width: '95%', margin: '0 auto' }}>
            {
                searchSuccess ? <><FulltextSummary /><ScopeSwitchNotice /></> : null
            }
            {
                searchResults.length > 0 && searchSuccess ?
                    <Container fluid style={{ padding: 0 }}>
                        {searchResults.map((reference, index) => (
                            <SearchResultItem key={`reference-${index}`} reference={reference} />
                        ))}
                    </Container> : null
            }
            {
                searchResults.length === 0 && searchSuccess ?
                    <div>
                        No Results found
                    </div> : null
            }
            <Modal show={searchError} onHide={() => dispatch(setSearchError(false))}>
                <Modal.Header closeButton>
                    <Modal.Title>Error</Modal.Title>
                </Modal.Header>
                <Modal.Body>Couldn't search references : {searchError}</Modal.Body>
                <Modal.Footer>
                    <Button variant="secondary" onClick={() => dispatch(setSearchError(false))}>
                        Close
                    </Button>
                </Modal.Footer>
            </Modal>
        </div>
    )
}

export default SearchResults;
