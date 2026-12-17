import React, { useState, useRef } from 'react';
import Button from 'react-bootstrap/Button';
import Form from 'react-bootstrap/Form';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faQuestionCircle } from '@fortawesome/free-regular-svg-icons';
import {Dropdown, InputGroup, Spinner} from 'react-bootstrap';
import {useDispatch, useSelector} from 'react-redux';
import {
    searchReferences,
    setSearchQuery,
    setSearchResultsPage,
    setAuthorFilter,
    setQueryFields,
    setFulltextScope,
    fulltextScopesApply,
    effectiveFulltextScope,
    FULLTEXT_ONLY_FIELD,
    FULLTEXT_SOURCES,
    toggleFulltextSource,
    setFulltextSources
} from '../../actions/searchActions';

const SearchBar = () => {
    const searchLoading = useSelector(state => state.search.searchLoading);
    const searchQuery = useSelector(state => state.search.searchQuery);
    const fieldToSearch = useSelector(state => state.search.query_fields);
    const fulltextScope = useSelector(state => state.search.fulltextScope);
    const fulltextSources = useSelector(state => state.search.fulltextSources) || FULLTEXT_SOURCES.map(([v]) => v);

    const dispatch = useDispatch();

    const [showHelp, setShowHelp] = useState(false);
    const helpBtnRef = useRef(null);

    const toggleHelpPopup = () => {
        setShowHelp(!showHelp);
    };
    
    function updateSearchField(text){
      dispatch(setQueryFields(text));
      // "Full text" never searches the metadata
      if (text === FULLTEXT_ONLY_FIELD && fulltextScope === 'metadata') {
        dispatch(setFulltextScope('fulltext'));
      }
    }
    const fulltextOnly = fieldToSearch === FULLTEXT_ONLY_FIELD;

    return (
        <>
            <div style={{width: "100%", maxWidth: "40em", margin: "auto", padding: "0 10px", boxSizing: "border-box", position: "relative"}}>
                <InputGroup className="mb-2" style={{ flexWrap: "nowrap", alignItems: "stretch" }}>
                    <Dropdown>
                        <Dropdown.Toggle variant="success" id="dropdown-basic" className="inputGroupLeft" style={{ height: "100%", borderRadius: "0.25rem 0 0 0.25rem" }}>
                            {fulltextOnly ? 'Full text' : fieldToSearch}
                        </Dropdown.Toggle>
                        <Dropdown.Menu>
                            <Dropdown.Item onClick={() => updateSearchField('All')}>All text fields</Dropdown.Item>
                            <Dropdown.Item onClick={() => updateSearchField(FULLTEXT_ONLY_FIELD)}
                                           title="The words are looked for only in the papers' full text and supplements, never in their title, abstract or other metadata">
                                Full text
                            </Dropdown.Item>
                            <Dropdown.Item onClick={() => updateSearchField('Citation')}>Citation</Dropdown.Item>
                            <Dropdown.Item onClick={() => updateSearchField('Title')}>Title</Dropdown.Item>
                            <Dropdown.Item onClick={() => updateSearchField('Abstract')}>Abstract</Dropdown.Item>
                            <Dropdown.Item onClick={() => updateSearchField('Author')}>Author</Dropdown.Item>
                            <Dropdown.Item onClick={() => updateSearchField('ORCID')}>ORCID</Dropdown.Item>
                            <Dropdown.Item onClick={() => updateSearchField('Keyword')}>PubMed Keyword</Dropdown.Item>
                            <Dropdown.Item onClick={() => updateSearchField('Curie')}>Alliance Curie</Dropdown.Item>
                            <Dropdown.Item onClick={() => updateSearchField('Xref')}>Cross Reference</Dropdown.Item>
                        </Dropdown.Menu>
                    </Dropdown>
                    <Form.Control inline="true" type="text" id="titleField" name="titleField" value={searchQuery}
                                  style={{ minWidth: "0", flex: "1" }}
                                  onChange={(e) => dispatch(setSearchQuery(e.target.value))}
                                  onKeyPress={(event) => {
                                      if (event.charCode === 13) {
                                        dispatch(setSearchResultsPage(1));
                                        dispatch(setAuthorFilter(''));
                                        dispatch(searchReferences());
                                      }
                                  }}
                    />
                    <Button inline="true" style={{minWidth: "4em"}} className="inputGroupCenter"
                            onClick={() => {
                              dispatch(setSearchResultsPage(1));
                              dispatch(setAuthorFilter(''));
                              dispatch(searchReferences());
                            }}>
                        {searchLoading ? (
                          <Spinner animation="border" size="sm" />
                        ) : (
                          <>
                            <span>Search</span>
                          </>
                        )}
                    </Button>
                    <Button ref={helpBtnRef} variant="light" onClick={toggleHelpPopup} style={{ marginLeft: '5px', padding: '0', background: 'none', border: 'none', flexShrink: 0 }}>
                        <FontAwesomeIcon icon={faQuestionCircle} style={{ width: '20px', height: '20px' }} />
                    </Button>
                    {showHelp && (
                        <div style={{
                            position: 'absolute',
                            top: helpBtnRef.current.offsetTop + helpBtnRef.current.offsetHeight + 5 + 'px',
                            right: '10px',
                            width: 'min(300px, calc(100vw - 40px))',
                            padding: '10px',
                            fontSize: '0.8rem',
                            backgroundColor: '#EBF5FB',
                            boxShadow: '0 4px 8px rgba(0,0,0,0.1)',
                            textAlign: 'left',
                            zIndex: 1000,
                        }}>
                            <p>The search feature is enabled with wildcard functionality. For instance, querying 'act' would return documents containing any words starting with 'act' (e.g., actin, activities). To find exact matches use double quotes to find exact string matches; for example if you want returns for fish but not fishing use "fish" in your search.</p>Additionally, it supports boolean logic searches using the "AND" and "OR" operators. For example, a search for 'actin AND binding' will only retrieve documents that include both "actin" and "binding". Conversely, a search for 'actin OR binding' will return documents containing either "actin", "binding", or both.
                        </div>
                    )}

                </InputGroup>
                {/* SCRUM-7110: where the typed text (and, for sentences, the selected
                    entities) is looked for. "Sentence" needs a keyword or a
                    specific entity; the search refuses it otherwise. Hidden when
                    a metadata-only field (Title, Author, ...) is searched: then
                    the search is always a metadata search. "Full text"
                    disables Metadata. */}
                {fulltextScopesApply(fieldToSearch) && <div style={{ fontSize: '0.85rem', textAlign: 'left', marginTop: '-4px', marginBottom: '6px' }}
                     data-testid="fulltext-scope">
                    <span style={{ marginRight: '8px' }}>Search in:</span>
                    {[
                        ['metadata', 'Metadata', 'Title, abstract, keywords and the other indexed fields, as before'],
                        ['fulltext', 'Full text', 'The words can be anywhere in a paper: title, abstract and the other indexed fields, or its full text and supplements'],
                        ['sentence', 'Sentence', 'The keywords and the selected entities, entity types and topics (in the facets or the advanced search) must all be in one sentence of a paper\'s full text or supplements. A topic or entity type without a specific entity matches any entity tagged under it on that paper: e.g. topic "gene" + "expression" finds sentences with "expression" and one of the paper\'s genes.'],
                    ].map(([value, label, title]) => (
                        <Form.Check key={value} inline type="radio" name="fulltextScope" id={`fulltext-scope-${value}`}
                                    label={label}
                                    title={fulltextOnly && value === 'metadata' ? 'Not available with "Full text"' : title}
                                    disabled={fulltextOnly && value === 'metadata'}
                                    checked={effectiveFulltextScope(fieldToSearch, fulltextScope) === value}
                                    onChange={() => dispatch(setFulltextScope(value))} />
                    ))}
                    {/* SCRUM-7110: which parts of the papers the full-text scopes
                        look in; at least one stays selected */}
                    {effectiveFulltextScope(fieldToSearch, fulltextScope) !== 'metadata' &&
                        <span data-testid="fulltext-sources" style={{ marginLeft: '8px', paddingLeft: '8px', borderLeft: '1px solid #ccc' }}>
                            {FULLTEXT_SOURCES.map(([value, label]) => {
                                const checked = fulltextSources.includes(value);
                                const onlyOne = checked && fulltextSources.length === 1;
                                return (
                                    <Form.Check key={value} inline type="checkbox" id={`fulltext-source-${value}`}
                                                label={label} checked={checked} disabled={onlyOne}
                                                title={onlyOne ? 'At least one of main text and supplements is searched' : undefined}
                                                onChange={() => dispatch(setFulltextSources(toggleFulltextSource(fulltextSources, value)))} />
                                );
                            })}
                        </span>}
                </div>}
            </div>
        </>
    )
}

export default SearchBar;
