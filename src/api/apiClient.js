import axios from 'axios';
import { signOut as amplifySignOut } from 'aws-amplify/auth';
import {
    showReauthModal,
    addPendingRequest,
    clearPendingRequests,
} from '../actions/authActions';
import { trySilentRefresh } from '../utils/silentTokenRefresh';

// Store reference - will be set after store is created to avoid circular dependency
let store = null;
let clearingSessionForReauth = false;

export const setStore = (storeInstance) => {
    store = storeInstance;
};

export const isClearingSessionForReauth = () => clearingSessionForReauth;

const apiClient = axios.create({
    baseURL: import.meta.env.REACT_APP_RESTAPI,
    headers: {
        'Content-Type': 'application/json',
    },
});

// Request interceptor - adds auth token and enforces originating session ownership on retries
apiClient.interceptors.request.use(
    (config) => {
        if (store) {
            const state = store.getState().isLogged;
            if (config._authUid !== undefined) {
                // Already tagged (retry path): refuse to send under a different account or after sign-out
                if (!state.isSignedIn || !state.accessToken || (config._authUid && state.uid && state.uid !== config._authUid)) {
                    return Promise.reject(new Error('Session changed or signed out before request retry'));
                }
            } else {
                config._authUid = state.uid || null;
                config._wasSignedIn = Boolean(state.isSignedIn);
            }
            const token = state.accessToken;
            if (token) {
                config.headers = config.headers || {};
                config.headers.Authorization = `Bearer ${token}`;
            }
        }
        return config;
    },
    (error) => Promise.reject(error)
);

function isSameActiveSession(state, originalRequest) {
    if (!state?.isSignedIn) {
        return false;
    }
    if (originalRequest?._authUid && state.uid && state.uid !== originalRequest._authUid) {
        return false;
    }
    return true;
}

// Response interceptor - handles 401 errors with silent refresh first, then ReAuthModal fallback
apiClient.interceptors.response.use(
    (response) => response,
    async (error) => {
        const originalRequest = error.config;

        if (error.response?.status === 401 && originalRequest && store) {
            const initialState = store.getState().isLogged;
            // Never refresh or prompt re-auth for stale requests after sign-out or account switch
            if (!originalRequest._wasSignedIn || !isSameActiveSession(initialState, originalRequest)) {
                return Promise.reject(error);
            }

            // Phase 1: Attempt one silent refresh via Amplify's 30-day refresh token
            if (!originalRequest._silentRefreshAttempted && !originalRequest._reauthRetried) {
                originalRequest._silentRefreshAttempted = true;
                const freshToken = await trySilentRefresh(store.dispatch, {
                    getState: store.getState,
                    expectedUid: originalRequest._authUid,
                    onTokenInstalled: retryPendingRequests,
                });

                const postRefreshState = store.getState().isLogged;
                if (!isSameActiveSession(postRefreshState, originalRequest)) {
                    return Promise.reject(error);
                }

                if (freshToken) {
                    originalRequest._silentRefreshSucceeded = true;
                    originalRequest.headers = originalRequest.headers || {};
                    originalRequest.headers.Authorization = `Bearer ${freshToken}`;
                    return apiClient.request(originalRequest);
                }
            }

            // Phase 2: Fall back to interactive ReAuthModal once (also handles 401 after silent replay)
            if (!originalRequest._reauthRetried) {
                // If Amplify still holds a cached session whose refreshed token the API rejected,
                // clear Amplify's cached session so CognitoSignInWidget prompts for fresh credentials.
                if (originalRequest._silentRefreshSucceeded) {
                    clearingSessionForReauth = true;
                    try {
                        await amplifySignOut();
                    } catch (signOutErr) {
                        console.log('Unable to clear rejected Amplify session before re-auth prompt:', signOutErr);
                    } finally {
                        clearingSessionForReauth = false;
                    }
                }

                const preModalState = store.getState().isLogged;
                if (!isSameActiveSession(preModalState, originalRequest)) {
                    return Promise.reject(error);
                }

                originalRequest._reauthRetried = true;
                store.dispatch(showReauthModal());

                return new Promise((resolve, reject) => {
                    store.dispatch(addPendingRequest({
                        resolve,
                        reject,
                        config: originalRequest,
                    }));
                });
            }
        }

        return Promise.reject(error);
    }
);

// Function to drain and retry pending requests after successful re-auth or token update
export const retryPendingRequests = () => {
    if (!store) return;

    const state = store.getState().isLogged;
    const pendingRequests = state.pendingRequests || [];
    const newToken = state.accessToken;
    const currentUid = state.uid;
    const isSignedIn = Boolean(state.isSignedIn);

    if (pendingRequests.length === 0) {
        return;
    }

    // Drain the queue atomically before replaying so concurrent callers never double-replay
    store.dispatch(clearPendingRequests());

    pendingRequests.forEach(({ resolve, reject, config }) => {
        if (!isSignedIn || !newToken || (config._authUid && currentUid && config._authUid !== currentUid)) {
            reject(new Error('Session changed or signed out before queued request could be retried'));
            return;
        }

        config.headers = config.headers || {};
        config.headers.Authorization = `Bearer ${newToken}`;
        config._reauthRetried = true;

        apiClient.request(config)
            .then(resolve)
            .catch(reject);
    });
};

// Function to reject and clear any queued requests on sign-out or abandonment
export const rejectPendingRequests = (reason = new Error('User signed out')) => {
    if (!store) return;

    const pendingRequests = store.getState().isLogged.pendingRequests || [];
    if (pendingRequests.length === 0) {
        return;
    }

    store.dispatch(clearPendingRequests());
    pendingRequests.forEach(({ reject }) => {
        reject(reason);
    });
};

export default apiClient;
