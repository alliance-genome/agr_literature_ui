import React from 'react';
import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import App from './App';
import { store } from './store';
import { setStore } from './api';

// Smoke test for the whole app (SCRUM-7063): it renders with its real store and router, and a
// visitor who is not signed in is sent to the login page. Replaces the Create React App
// boilerplate, which looked for a "learn react" link that never existed.

beforeEach(() => {
  // No network in tests: the version check and the system banner just find nothing.
  vi.spyOn(global, 'fetch').mockResolvedValue({ ok: false, status: 404, json: async () => ({}), text: async () => '' });
  window.history.pushState({}, '', '/search');
});

afterEach(() => {
  vi.restoreAllMocks();
});

test('a visitor who is not signed in is sent to the login page', async () => {
  setStore(store);
  render(
    <Provider store={store}>
      <App />
    </Provider>
  );
  expect(await screen.findByRole('heading', { name: 'Sign In' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/login');
});
