import { fetchAuthSession } from 'aws-amplify/auth';
import jwt_decode from 'jwt-decode';
import { signIn } from '../actions/loginActions';

export const TOKEN_SYNC_KEY = 'auth_token_updated';

let inflightRefreshPromise = null;

/**
 * Returns true if the given JWT is missing, unreadable, expired, or expires within windowMs.
 */
export function isTokenExpiringWithin(token, windowMs) {
    if (!token) {
        return true;
    }
    try {
        const decoded = jwt_decode(token);
        if (typeof decoded?.exp !== 'number') {
            return true;
        }
        return Date.now() >= decoded.exp * 1000 - windowMs;
    } catch {
        return true;
    }
}

export function isSilentRefreshInFlight() {
    return inflightRefreshPromise !== null;
}

/**
 * Attempt a deduplicated silent Cognito token refresh via Amplify v6's 30-day refresh token.
 * Preserves the existing ID-token bearer contract (stored in Redux state.isLogged.accessToken).
 *
 * Requires the live Redux session to remain signed in and the live Redux UID, originating
 * expectedUid (when supplied), and refreshed token subject to all match before dispatching SIGN_IN.
 *
 * Returns the fresh ID token string on success, or null if refresh failed / session mismatch.
 */
export async function trySilentRefresh(
    dispatch,
    { getState = null, expectedUid = null, onTokenInstalled = null } = {}
) {
    if (!inflightRefreshPromise) {
        inflightRefreshPromise = (async () => {
            try {
                const session = await fetchAuthSession({ forceRefresh: true });
                const idToken = session?.tokens?.idToken;
                if (!idToken) {
                    return null;
                }
                const idTokenStr = idToken.toString();
                const email = idToken?.payload?.email || null;
                const uid = idToken?.payload?.sub || idToken?.payload?.uid || null;
                const userId = email || uid || 'unknown';
                return { idTokenStr, email, uid, userId };
            } catch (error) {
                console.log('Silent token refresh failed:', error);
                return null;
            } finally {
                inflightRefreshPromise = null;
            }
        })();
    }

    const result = await inflightRefreshPromise;
    if (!result || !result.uid) {
        return null;
    }

    const currentState = getState ? getState().isLogged : null;
    if (currentState) {
        if (!currentState.isSignedIn) {
            return null;
        }
        if (expectedUid && currentState.uid && expectedUid !== currentState.uid) {
            return null;
        }
        if (currentState.uid && result.uid !== currentState.uid) {
            return null;
        }
    }
    if (expectedUid && result.uid !== expectedUid) {
        return null;
    }

    if (dispatch && (!currentState || currentState.accessToken !== result.idTokenStr)) {
        dispatch(signIn(result.userId, result.idTokenStr, result.email));
        if (onTokenInstalled) {
            onTokenInstalled();
        }
        try {
            localStorage.setItem(
                TOKEN_SYNC_KEY,
                JSON.stringify({ timestamp: Date.now() })
            );
        } catch (storageErr) {
            console.warn('Unable to broadcast token refresh to sibling tabs:', storageErr);
        }
    } else if (onTokenInstalled) {
        onTokenInstalled();
    }

    return result.idTokenStr;
}
