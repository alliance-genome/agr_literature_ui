import React from 'react';
import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { PrivateRoute } from '../AppWithRouterAccess';

// The route guard after the move to react-router 7 (SCRUM-7063): what react-router 5's
// <Redirect> did must still happen with <Navigate>.

const Page = () => <div>the page</div>;
const Where = () => {
  const location = useLocation();
  return <div data-testid="where">{location.pathname}|{location.state?.from?.pathname ?? ''}{location.state?.from?.search ?? ''}</div>;
};

const renderAt = (url, isLogged) => {
  const store = createStore(() => ({ isLogged }));
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path='/login' element={<Where />} />
          <Route path='/search' element={<Where />} />
          <Route path='/biblio/*' element={<PrivateRoute component={Page} />} />
          <Route path='/sort/*' element={<PrivateRoute observerBlocked component={Page} />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );
};

test('a signed-out visitor goes to the login page, which keeps where they were going', () => {
  renderAt('/biblio/?action=display&referenceCurie=AGRKB:1', { isSignedIn: false, cognitoObserver: false });
  expect(screen.getByTestId('where')).toHaveTextContent('/login|/biblio/?action=display&referenceCurie=AGRKB:1');
});

test('a signed-in curator sees the page, matched case-insensitively and as a prefix like before', () => {
  renderAt('/Biblio/?action=editor&referenceCurie=AGRKB:1', { isSignedIn: true, cognitoObserver: false });
  expect(screen.getByText('the page')).toBeInTheDocument();
});

test('an observer is sent from a curation page to search', () => {
  renderAt('/sort', { isSignedIn: true, cognitoObserver: true });
  expect(screen.getByTestId('where')).toHaveTextContent('/search|');
});

test('an observer still sees the pages open to observers', () => {
  renderAt('/biblio', { isSignedIn: true, cognitoObserver: true });
  expect(screen.getByText('the page')).toBeInTheDocument();
});
