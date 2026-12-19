// The numbered staged institution objects, shared by every author on the page.
//
// These are page scratch, never database rows -- the same idea as
// person_editor.cgi's numbered institution editors. Affiliation strings repeat
// heavily across a paper's authors (twelve authors commonly share three places), so
// a curator fills in an address once here and every author who was there refers to
// it by number.
//
// Three rows per institution, not one field per row: with several institutions on a
// page that also lists every author, a column-per-field layout is the difference
// between reading the screen and scrolling it.
import { useEffect } from 'react';
import Row from 'react-bootstrap/Row';
import Col from 'react-bootstrap/Col';
import Form from 'react-bootstrap/Form';
import Alert from 'react-bootstrap/Alert';
import Button from 'react-bootstrap/Button';

import LabCuriePicker from '../person/LabCuriePicker';
import CountryPicker from '../person/CountryPicker';
import { useVocabulary } from '../../hooks/useVocabulary';
import { stagedCountryPatch } from '../../utils/authorPersonDraft';
import { HelpButton, INSTITUTIONS_HELP } from './BiblioPersonHelp';

const BiblioPersonInstitutionStaging = ({ staged, onChange, onAdd, disabled }) => {
  // Country is a "country" vocabulary term (SCRUM-6260). The affiliation parser reads
  // it as text (countryText); once the list (with synonyms, so "USA" is found) has
  // loaded, a staged institution whose text names a country gets that term, and its
  // institution becomes "Name; City State, Country" when the name can be told. Text
  // that names no country stays as a hint beside an unset country.
  const countryVocab = useVocabulary('country', { synonyms: true });
  useEffect(() => {
    if (!countryVocab.terms) return;
    staged.forEach((inst) => {
      const patch = stagedCountryPatch(inst, countryVocab.terms);
      if (patch) onChange(inst.number, patch);
    });
  }, [countryVocab.terms, staged, onChange]);

  const field = (inst, key, placeholder, extra = {}) => (
    <Form.Control
      type="text"
      size="sm"
      placeholder={placeholder}
      aria-label={`institution ${inst.number} ${placeholder}`}
      disabled={disabled}
      value={inst[key]}
      onChange={(e) => onChange(inst.number, { [key]: e.target.value })}
      {...extra}
    />
  );

  return (
    <div className="biblio-person-staging biblio-person-section">
      <Row>
        <Col sm="12">
          <strong>Institutions</strong>{' '}
          <HelpButton label="Where institutions come from" overlay={INSTITUTIONS_HELP} />
          <span className="biblio-person-muted">
            — numbered for reference only; nothing here is saved until an author above
            chooses it and you commit.
          </span>
        </Col>
      </Row>

      {staged.length === 0 ? (
        <Alert variant="warning">
          No author on this reference has an affiliation. Add an institution below, or
          link authors to existing people without one.
        </Alert>
      ) : null}

      {staged.map((inst) => (
        <div key={inst.number} className="biblio-person-staged-inst">
          <Row>
            <Col sm="12" className="biblio-person-muted">
              <strong>[{inst.number}]</strong>{' '}
              {/* The affiliation exactly as it appears on the paper, so a curator can
                  check the fields below, which are filled from it, against it. */}
              {inst.raw || <span>added by hand — not from this paper</span>}
              {inst.authorOrders && inst.authorOrders.length > 0 ? (
                <span>
                  {' '}— author{inst.authorOrders.length > 1 ? 's' : ''} {inst.authorOrders.join(', ')}
                </span>
              ) : null}
            </Col>
          </Row>
          <Row>
            <Col sm="5">
              {/* Resizable like street, so a long affiliation can be read whole. Still
                  one line of text: a newline typed into it becomes a space. */}
              {field(inst, 'institution', 'institution', {
                as: 'textarea',
                rows: 2,
                onChange: (e) => onChange(inst.number, { institution: e.target.value.replace(/\s*\n\s*/g, ' ') }),
              })}
            </Col>
            <Col sm="7">
              {/* Multiline: person_editor.cgi gives an address four street rows. ABC
                  stores one scalar street_address, so the newlines ride along in it. */}
              {field(inst, 'street', 'street address', { as: 'textarea', rows: 2 })}
            </Col>
          </Row>
          <Row>
            <Col sm="3">{field(inst, 'city', 'city')}</Col>
            <Col sm="1">{field(inst, 'state', 'state')}</Col>
            <Col sm="2">{field(inst, 'postal_code', 'postal')}</Col>
            <Col sm="2">
              <CountryPicker
                id={`staged-inst-country-${inst.number}`}
                size="sm"
                disabled={disabled}
                value={inst.country || ''}
                onChange={(v) => onChange(inst.number, { country: v, countryText: '' })}
              />
              {inst.countryText && !inst.country ? (
                <div className="biblio-person-muted">"{inst.countryText}" is not in the country list</div>
              ) : null}
            </Col>
            <Col sm="4">
              {/* An existing laboratory, not free text: laboratory_person links two
                  independently-created objects by curie, so there is nothing to type.
                  The picker puts exact strain-designation hits above name matches. */}
              <LabCuriePicker
                id={`staged-inst-lab-${inst.number}`}
                value={inst.lab}
                valueLabel={inst.labLabel}
                disabled={disabled}
                placeholder="lab"
                onChange={(picked) => onChange(inst.number, {
                  lab: picked ? picked.curie : null,
                  labLabel: picked ? (picked.strain_designation || picked.name || '') : '',
                })}
              />
            </Col>
          </Row>
          <Row>
            <Col sm="4">{field(inst, 'webpage', 'webpage')}</Col>
            <Col sm="8">{field(inst, 'comment', 'comment')}</Col>
          </Row>
        </div>
      ))}

      {/* After the list, where a new entry will actually appear: appendStagedInstitution
          numbers past the highest in use and adds to the end, so the button sits next to
          the blank row it creates. Not every person's institution is on this paper, so a
          curator who knows where someone is needs somewhere to put it. */}
      <Row>
        <Col sm="12">
          <Button size="sm" variant="outline-secondary" disabled={disabled} onClick={onAdd}>
            + add institution
          </Button>
        </Col>
      </Row>
    </div>
  );
};

export default BiblioPersonInstitutionStaging;
