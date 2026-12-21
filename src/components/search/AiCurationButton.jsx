import React, {useState} from 'react';
import {useSelector} from 'react-redux';
import {Modal} from 'react-bootstrap';
import Button from 'react-bootstrap/Button';
import {FontAwesomeIcon} from '@fortawesome/react-fontawesome';
import {faRobot} from '@fortawesome/free-solid-svg-icons';
import {api} from '../../api';

// AI Curation Assistant deep link (SCRUM-6211, AI Curation side KANBAN-2295):
// /open?reference=<AGRKB curie> opens the paper in Chat when it is already in
// the curator's library, otherwise lands in Add Literature with it resolved.
const AI_CURATION_URL = import.meta.env.REACT_APP_AI_CURATION_URL || 'https://ai-curation.alliancegenome.org';

export const aiCurationUrl = (curie) =>
    `${AI_CURATION_URL.replace(/\/+$/, '')}/open?reference=${encodeURIComponent(curie)}`;

// Start the text conversion the assistant imports, so it is done (or in
// flight, which the assistant attaches to) by the time the paper opens. The
// request only queues the job; a failure must not block opening the paper.
export const requestConversion = (curie) =>
    api.get(`/reference/referencefile/conversion_request/${encodeURIComponent(curie)}`)
        .catch(err => console.warn(`Conversion request for ${curie} failed`, err));

// Opens a reference in the AI Curation Assistant in a new window. Without a
// main PDF (for the searched MOD) the assistant has little to work with, so the
// curator confirms first. `variant` is "card" for the search result card's icon
// rail and "grid" for the TET grid's IDs cell.
const AiCurationButton = ({curie, variant = 'card'}) => {
    const [confirming, setConfirming] = useState(false);
    const isSignedIn = useSelector(state => state.isLogged?.isSignedIn);
    const cognitoObserver = useSelector(state => state.isLogged?.cognitoObserver);
    const hasMainPdf = useSelector(state => Boolean(state.search?.curiePDFIDsMap?.[curie]));

    // the conversion request needs a curator login, like the TET editor
    if (!curie || !isSignedIn || cognitoObserver) return null;

    const open = () => {
        setConfirming(false);
        // open first, inside the click, so the browser does not block the window
        window.open(aiCurationUrl(curie), '_blank', 'noopener,noreferrer');
        requestConversion(curie);
    };
    const onClick = () => (hasMainPdf ? open() : setConfirming(true));
    const title = 'Open in the AI Curation Assistant';

    return (
        <>
            {variant === 'grid' ? (
                <button type="button" className="tetv-ref-action tetv-ref-action-ai"
                        onClick={onClick} title={title} aria-label={title}>
                    <FontAwesomeIcon icon={faRobot}/>
                    <span className="tetv-ref-action-label">AI</span>
                </button>
            ) : (
                <Button className="redirect-ai-curation-button" onClick={onClick} title={title} aria-label={title}>
                    <FontAwesomeIcon icon={faRobot} size='2x'/>
                    <p className="ai-curation-button-text">AI Curation</p>
                </Button>
            )}
            <Modal show={confirming} onHide={() => setConfirming(false)}>
                <Modal.Header closeButton>
                    <Modal.Title>No main PDF</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    {curie} has no main PDF uploaded. Do you want to go to the AI Curation Assistant anyway?
                </Modal.Body>
                <Modal.Footer>
                    <Button variant="secondary" onClick={() => setConfirming(false)}>No</Button>
                    <Button variant="primary" onClick={open}>Yes</Button>
                </Modal.Footer>
            </Modal>
        </>
    );
};

export default AiCurationButton;
