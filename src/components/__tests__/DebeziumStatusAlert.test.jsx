import React from 'react';
import { render } from '@testing-library/react';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { api } from '../../api';
import { DebeziumStatusAlert } from '../DebeziumStatusAlert';

vi.mock('../../api', () => ({ api: { get: vi.fn() } }));

// The status endpoint needs a token: no request until the login is restored (SCRUM-7063).
const renderSignedIn = (isSignedIn) => render(
  <Provider store={createStore(() => ({ isLogged: { isSignedIn } }))}>
    <DebeziumStatusAlert />
  </Provider>
);

test('does not ask for the Debezium status before sign-in', () => {
  renderSignedIn(false);
  expect(api.get).not.toHaveBeenCalled();
});

test('asks for the Debezium status once signed in', () => {
  api.get.mockResolvedValue({ data: { is_reindexing: false } });
  renderSignedIn(true);
  expect(api.get).toHaveBeenCalledWith('/check/debezium_status');
});
