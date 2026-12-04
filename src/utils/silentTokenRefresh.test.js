import { createStore, combineReducers } from 'redux';

const mockFetchAuthSession = jest.fn();
const mockAmplifySignOut = jest.fn();

jest.mock('aws-amplify/auth', () => ({
    fetchAuthSession: (...args) => mockFetchAuthSession(...args),
    signOut: (...args) => mockAmplifySignOut(...args),
}));

import loggedReducer from '../reducers/isLoggedReducer';
import { signIn, signOut, setTesterMod } from '../actions/loginActions';
import { trySilentRefresh } from './silentTokenRefresh';
import apiClient, {
    setStore,
    retryPendingRequests,
    rejectPendingRequests,
    isClearingSessionForReauth,
} from '../api/apiClient';

function makeJwt({ sub, groups = ['FBDeveloper'], expOffsetSeconds = 3600, tag = '1' }) {
    const encode = (obj) =>
        Buffer.from(JSON.stringify(obj))
            .toString('base64')
            .replace(/=/g, '')
            .replace(/\+/g, '-')
            .replace(/\//g, '_');
    return `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({
        sub,
        'cognito:groups': groups,
        exp: Math.floor(Date.now() / 1000) + expOffsetSeconds,
        tag,
    })}.sig`;
}

function makeTestStore() {
    const store = createStore(combineReducers({ isLogged: loggedReducer }));
    setStore(store);
    return store;
}

describe('agr_literature_ui silent token refresh and 401 recovery', () => {
    beforeEach(() => {
        localStorage.clear();
        mockFetchAuthSession.mockReset();
        mockAmplifySignOut.mockReset().mockResolvedValue(undefined);
        delete apiClient.defaults.adapter;
    });

    it('preserves pendingRequests and testerMod across same-subject SIGN_IN, and resets testerMod on user switch or role loss', () => {
        const store = makeTestStore();
        const tokA1 = makeJwt({ sub: 'sub-a', groups: ['Tester', 'POTester', 'FlyBaseCurator'], tag: 'a1' });
        const tokA2 = makeJwt({ sub: 'sub-a', groups: ['Tester', 'POTester', 'FlyBaseCurator'], tag: 'a2' });
        const tokANoTester = makeJwt({ sub: 'sub-a', groups: ['FlyBaseCurator'], tag: 'a3' });
        const tokB = makeJwt({ sub: 'sub-b', groups: ['Tester', 'POTester', 'FlyBaseCurator'], tag: 'b1' });

        store.dispatch(signIn('a@example.org', tokA1, 'a@example.org'));
        store.dispatch(setTesterMod('WB'));
        expect(store.getState().isLogged.testerMod).toBe('WB');

        store.dispatch({
            type: 'ADD_PENDING_REQUEST',
            payload: { resolve: jest.fn(), reject: jest.fn(), config: { url: '/save', _authUid: 'sub-a' } },
        });

        // Same-subject refresh with Tester role preserves testerMod and pendingRequests
        store.dispatch(signIn('a@example.org', tokA2, 'a@example.org'));
        expect(store.getState().isLogged.testerMod).toBe('WB');
        expect(store.getState().isLogged.pendingRequests).toHaveLength(1);

        // Losing Tester role on same-subject refresh resets testerMod
        store.dispatch(signIn('a@example.org', tokANoTester, 'a@example.org'));
        expect(store.getState().isLogged.testerMod).toBe('No');

        // Switching to a different subject resets testerMod
        store.dispatch(signIn('a@example.org', tokA2, 'a@example.org'));
        store.dispatch(setTesterMod('WB'));
        store.dispatch(signIn('b@example.org', tokB, 'b@example.org'));
        expect(store.getState().isLogged.testerMod).toBe('No');
    });

    it('silently refreshes a 401 once and falls back to ReAuthModal + queued retry on a second 401', async () => {
        const store = makeTestStore();
        const oldTok = makeJwt({ sub: 'sub-a', tag: 'old' });
        const refreshedTok = makeJwt({ sub: 'sub-a', tag: 'refreshed' });
        const modalTok = makeJwt({ sub: 'sub-a', tag: 'modal' });

        store.dispatch(signIn('a@example.org', oldTok, 'a@example.org'));

        mockFetchAuthSession.mockResolvedValueOnce({
            tokens: {
                idToken: {
                    toString: () => refreshedTok,
                    payload: { sub: 'sub-a', email: 'a@example.org' },
                },
            },
        });

        let attempt = 0;
        apiClient.defaults.adapter = async (config) => {
            attempt += 1;
            if (attempt <= 2) {
                const err = new Error('Request failed with status code 401');
                err.config = config;
                err.response = { status: 401, data: { detail: 'unauthorized' }, headers: {}, config };
                throw err;
            }
            return { status: 200, statusText: 'OK', headers: {}, config, data: { ok: true, auth: config.headers.Authorization } };
        };

        // Simulate Amplify v6 emitting a synchronous Hub `signedOut` event during signOut(),
        // verifying Login.js skips clearing Redux while clearing for ReAuthModal fallback.
        mockAmplifySignOut.mockImplementationOnce(async () => {
            expect(isClearingSessionForReauth()).toBe(true);
            if (!isClearingSessionForReauth()) {
                rejectPendingRequests(new Error('User signed out'));
                store.dispatch(signOut());
            }
        });

        const pendingPromise = apiClient.post('/curate', { id: 42 });

        // Wait for silent refresh + second 401 -> amplifySignOut + ReAuthModal + pending queue
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(attempt).toBe(2);
        expect(mockAmplifySignOut).toHaveBeenCalledTimes(1);
        expect(isClearingSessionForReauth()).toBe(false);
        expect(store.getState().isLogged.isSignedIn).toBe(true);
        expect(store.getState().isLogged.reauthRequired).toBe(true);
        expect(store.getState().isLogged.pendingRequests).toHaveLength(1);

        // User completes ReAuthModal -> SIGN_IN + retryPendingRequests resolves original promise
        store.dispatch(signIn('a@example.org', modalTok, 'a@example.org'));
        retryPendingRequests();

        const response = await pendingPromise;
        expect(response.data).toEqual({ ok: true, auth: `Bearer ${modalTok}` });
        expect(store.getState().isLogged.pendingRequests).toHaveLength(0);
    });

    it('rejects a delayed 401 after sign-out or account switch without replaying or opening ReAuthModal', async () => {
        const store = makeTestStore();
        const tokA = makeJwt({ sub: 'sub-a', tag: 'a' });
        const tokB = makeJwt({ sub: 'sub-b', tag: 'b' });

        store.dispatch(signIn('a@example.org', tokA, 'a@example.org'));

        apiClient.defaults.adapter = async (config) => {
            // Simulate user B signing in before user A's 401 arrives
            store.dispatch(signIn('b@example.org', tokB, 'b@example.org'));
            const err = new Error('401');
            err.config = config;
            err.response = { status: 401, data: {}, headers: {}, config };
            throw err;
        };

        await expect(apiClient.post('/curate', { id: 99 })).rejects.toThrow('401');
        expect(mockFetchAuthSession).not.toHaveBeenCalled();
        expect(store.getState().isLogged.reauthRequired).toBe(false);
        expect(store.getState().isLogged.pendingRequests).toHaveLength(0);

        // Also verify trySilentRefresh refuses mismatched subject
        mockFetchAuthSession.mockResolvedValueOnce({
            tokens: {
                idToken: {
                    toString: () => tokA,
                    payload: { sub: 'sub-a', email: 'a@example.org' },
                },
            },
        });
        const res = await trySilentRefresh(store.dispatch, { getState: store.getState, expectedUid: 'sub-b' });
        expect(res).toBeNull();

        // Also verify rejectPendingRequests settles queued promises on signOut
        const queuedReject = jest.fn();
        store.dispatch({
            type: 'ADD_PENDING_REQUEST',
            payload: { resolve: jest.fn(), reject: queuedReject, config: { url: '/x', _authUid: 'sub-b' } },
        });
        rejectPendingRequests(new Error('User signed out'));
        store.dispatch(signOut());
        expect(queuedReject).toHaveBeenCalledTimes(1);
    });
});
