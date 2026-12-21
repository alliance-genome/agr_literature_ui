import React, { useEffect, useCallback, useRef, useState } from 'react';

import { signIn, signOut } from "../actions/loginActions";
import { showReauthModal } from "../actions/authActions";
import { useSelector, useDispatch, useStore } from 'react-redux';
import jwt_decode from 'jwt-decode';

import Button from 'react-bootstrap/Button';
import NavDropdown from 'react-bootstrap/NavDropdown';

import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faUserCircle } from '@fortawesome/free-solid-svg-icons';

// AWS Amplify imports
import { fetchAuthSession, signOut as amplifySignOut } from 'aws-amplify/auth';
import { Hub } from 'aws-amplify/utils';
import { TOKEN_SYNC_KEY, isSilentRefreshInFlight, isTokenExpiringWithin, trySilentRefresh } from '../utils/silentTokenRefresh';
import { isClearingSessionForReauth, rejectPendingRequests, retryPendingRequests } from '../api/apiClient';


const Login = () => {
    const loggedInUser = useSelector(state => state.isLogged.userId);
    const cognitoGroups = useSelector(state => state.isLogged.cognitoGroups);
    const accessToken = useSelector(state => state.isLogged.accessToken);
    const isSignedIn = useSelector(state => state.isLogged.isSignedIn);
    const reauthRequired = useSelector(state => state.isLogged.reauthRequired);

    const dispatch = useDispatch();
    const store = useStore();

    // Check current auth state and update Redux
    const checkAuthState = useCallback(async ({ requireSameActiveUser = false } = {}) => {
        try {
            const session = await fetchAuthSession();
            if (session.tokens?.idToken) {
                const idToken = session.tokens.idToken;
                const idTokenStr = session.tokens.idToken.toString();
                const nextUid = idToken?.payload?.sub || idToken?.payload?.uid || null;
                const liveState = store.getState().isLogged;
                if (requireSameActiveUser) {
                    if (!liveState.isSignedIn || (liveState.uid && nextUid && liveState.uid !== nextUid)) {
                        return;
                    }
                }
                if (idTokenStr === liveState.accessToken && liveState.isSignedIn) {
                    retryPendingRequests();
                    return;
                }
                const email = idToken?.payload?.email || null;
                const userId = email || nextUid || 'unknown';
                dispatch(signIn(userId, idTokenStr, email));
                retryPendingRequests();

                // Broadcast token update to other tabs
                try {
                    localStorage.setItem(TOKEN_SYNC_KEY, JSON.stringify({
                        timestamp: Date.now()
                    }));
                } catch (storageErr) {
                    console.warn('Unable to broadcast token update to sibling tabs:', storageErr);
                }
            } else {
                rejectPendingRequests(new Error('User signed out'));
                dispatch(signOut());
            }
        } catch (error) {
            console.log('Not authenticated:', error);
            rejectPendingRequests(new Error('User signed out'));
            dispatch(signOut());
        }
    }, [dispatch, store]);

    useEffect(() => {
        // Listen for auth events
        const hubListenerCancelToken = Hub.listen('auth', ({ payload }) => {
            switch (payload.event) {
                case 'signedIn':
                    console.log('User signed in');
                    checkAuthState();
                    break;
                case 'signedOut':
                    if (isClearingSessionForReauth()) {
                        break;
                    }
                    console.log('User signed out');
                    rejectPendingRequests(new Error('User signed out'));
                    dispatch(signOut());
                    break;
                case 'tokenRefresh':
                    console.log('Token refreshed');
                    checkAuthState({ requireSameActiveUser: true });
                    break;
                case 'tokenRefresh_failure': {
                    // If our proactive timer initiated this refresh, let the timer own the 90s grace-window prompt decision.
                    if (isSilentRefreshInFlight()) {
                        break;
                    }
                    const { accessToken: currentTok, isSignedIn: signedIn, reauthRequired: modalOpen } = store.getState().isLogged;
                    if (!signedIn || modalOpen) {
                        break;
                    }
                    if (!isTokenExpiringWithin(currentTok, 90000)) {
                        console.log('Token refresh failed event while current token still has >90s remaining; deferring re-auth modal');
                        break;
                    }
                    console.log('Token refresh failed event near expiry - showing re-auth modal');
                    dispatch(showReauthModal());
                    break;
                }
                default:
                    break;
            }
        });

        return () => {
            hubListenerCancelToken();
        };
    }, [dispatch, store, checkAuthState]);

    // Periodically check if token is about to expire; silently refresh via 30d refresh token first
    const tokenCheckIntervalRef = useRef(null);
    useEffect(() => {
        const checkTokenExpiration = async () => {
            const liveBefore = store.getState().isLogged;
            if (!liveBefore.accessToken || !liveBefore.isSignedIn || liveBefore.reauthRequired) {
                return;
            }
            try {
                const decodedToken = jwt_decode(liveBefore.accessToken);
                const expirationTime = decodedToken.exp * 1000; // Convert to milliseconds
                const currentTime = Date.now();
                // Proactively refresh 5 minutes before actual expiration; only show re-auth modal within 90s of expiry
                if (currentTime >= expirationTime - 300000) {
                    const freshToken = await trySilentRefresh(dispatch, {
                        getState: store.getState,
                        expectedUid: liveBefore.uid,
                        onTokenInstalled: retryPendingRequests,
                    });
                    const liveAfter = store.getState().isLogged;
                    if (
                        !freshToken &&
                        liveAfter.isSignedIn &&
                        !liveAfter.reauthRequired &&
                        Date.now() >= expirationTime - 90000
                    ) {
                        console.log('Token expiring soon and silent refresh failed - showing re-auth modal');
                        dispatch(showReauthModal());
                    }
                }
            } catch (error) {
                console.log('Error checking token expiration:', error);
            }
        };

        if (tokenCheckIntervalRef.current) {
            clearInterval(tokenCheckIntervalRef.current);
        }

        if (isSignedIn && accessToken && !reauthRequired) {
            checkTokenExpiration();
            // Check every 60 seconds
            tokenCheckIntervalRef.current = setInterval(checkTokenExpiration, 60000);
        }

        return () => {
            if (tokenCheckIntervalRef.current) {
                clearInterval(tokenCheckIntervalRef.current);
            }
        };
    }, [isSignedIn, accessToken, reauthRequired, dispatch, store]);

    const onSignOutClick = async () => {
        try {
            rejectPendingRequests(new Error('User signed out'));
            await amplifySignOut();
            dispatch(signOut());
        } catch (error) {
            console.log('Error signing out:', error);
        }
    };

    const [buildDate, setBuildDate] = useState(null);
    const [buildCommit, setBuildCommit] = useState(null);
    useEffect(() => {
        fetch('/version.json')
            .then(res => res.ok ? res.json() : null)
            .then(data => {
                if (data?.buildId) {
                    const date = new Date(Number(data.buildId));
                    const yyyy = date.getFullYear();
                    const mm = String(date.getMonth() + 1).padStart(2, '0');
                    const dd = String(date.getDate()).padStart(2, '0');
                    const hh = String(date.getHours()).padStart(2, '0');
                    const min = String(date.getMinutes()).padStart(2, '0');
                    setBuildDate(`${yyyy}-${mm}-${dd} ${hh}:${min}`);
                }
                // which commit the UI was built from (SCRUM-6878)
                if (data?.commit) {
                    setBuildCommit(data.commit);
                }
            })
            .catch(() => {});
    }, []);

    const dropdownRef = useRef(null);

    // Auto-scroll to dropdown when opened on mobile
    const handleDropdownToggle = useCallback((isOpen) => {
        if (isOpen && dropdownRef.current) {
            setTimeout(() => {
                dropdownRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }, 100);
        }
    }, []);

    // Only render user menu when signed in (users can't see this without auth anyway)
    if (!isSignedIn) {
        return null;
    }

    return (
        <div ref={dropdownRef}>
            <NavDropdown
                title={<FontAwesomeIcon icon={faUserCircle} />}
                align="end"
                id="login-nav-dropdown"
                onToggle={handleDropdownToggle}
            >
                <NavDropdown.Item
                    style={{
                        maxWidth: '200px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap'
                    }}
                    title={loggedInUser}
                >
                    {loggedInUser}
                </NavDropdown.Item>
                <NavDropdown.Item>
                    <Button as="input" type="button" variant="primary" value="Sign Out" size="sm" onClick={onSignOutClick} />
                </NavDropdown.Item>
                <NavDropdown.Divider />
                {cognitoGroups !== null && cognitoGroups.map((optionValue) => (
                    <NavDropdown.Item key={optionValue}>{optionValue}</NavDropdown.Item>
                ))}
                <NavDropdown.Divider />
                {buildDate && (<>
                    <NavDropdown.Item style={{ whiteSpace: 'nowrap' }}>
                        Build date: <span
                            style={{ color: 'blue', textDecoration: 'underline', cursor: 'pointer' }}
                            onClick={(e) => { e.stopPropagation(); navigator.clipboard.writeText(buildDate); }}
                        >copy date</span>
                    </NavDropdown.Item>
                    <NavDropdown.Item style={{ whiteSpace: 'nowrap' }}>
                        {buildDate}
                    </NavDropdown.Item>
                    {buildCommit && (
                        <NavDropdown.Item style={{ whiteSpace: 'nowrap' }}>
                            Commit: {buildCommit}
                        </NavDropdown.Item>
                    )}
                    <NavDropdown.Divider />
                </>)}
                <NavDropdown.Item
                    style={{ whiteSpace: 'normal', color: 'blue', textDecoration: 'underline' }}
                    onClick={() => { navigator.clipboard.writeText(accessToken); }}
                >
                    copy access token
                </NavDropdown.Item>
            </NavDropdown>
        </div>
    );
};

export default Login;
