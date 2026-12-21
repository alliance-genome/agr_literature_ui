import { useEffect } from 'react';

import { BrowserRouter as Router, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import NavigationBar from './NavigationBar';
import Search from './Search';
import Biblio from './Biblio';
import Sort from './Sort';
import Flags from './Flags';
import Files from './Files';
import Mining from './Mining';
import Ontomate from './Ontomate';
import Textpresso from './Textpresso';
import Create from './Create';
import Merge from './Merge';
import Reports from './Reports';
import Download from './Download';
import BulkSubmission from './BulkSubmission';
import About from './About';
import Tracker from './Tracker';
import Resources from './Resources';
import Laboratory from './Laboratory';
import Person from './Person';
import LoginPage from './LoginPage';
import ReAuthModal from './ReAuthModal';
import React from 'react';
import { useSelector, useDispatch } from 'react-redux';

import { setMods } from '../actions/appActions';
import { DebeziumStatusAlert } from './DebeziumStatusAlert';
import { useTokenSync } from '../hooks/useTokenSync';
import { useVersionCheck } from '../hooks/useVersionCheck';
import VersionUpdateBanner from './VersionUpdateBanner';
import { useSystemBanner } from '../hooks/useSystemBanner';
import SystemBanner from './SystemBanner';

import { api } from '../api';

// AWS Amplify imports
import { Amplify } from 'aws-amplify';
import { cognitoConfig } from '../config';

// Configure Amplify
Amplify.configure(cognitoConfig);

// No secrets here so print out for sanity checking.
console.log("UI_URL -> " + import.meta.env.REACT_APP_UI_URL);
console.log("UI_RESTAPI-> " + import.meta.env.REACT_APP_RESTAPI);
console.log("UI_SW -> " + import.meta.env.REACT_APP_SWAGGERUI);
console.log("UI_DSP -> " + import.meta.env.REACT_APP_DEV_OR_STAGE_OR_PROD);
console.log(Router);

// PrivateRoute guards a protected page - redirects to login if not authenticated.
// observerBlocked: curation pages an observer must not reach even via a
// hand-typed URL or stale bookmark — matches the links hidden from the navbar;
// the API rejects observer mutations independently (SCRUM-6431).
export const PrivateRoute = ({ component: Component, observerBlocked = false }) => {
    const isSignedIn = useSelector(state => state.isLogged.isSignedIn);
    const cognitoObserver = useSelector(state => state.isLogged.cognitoObserver);
    const location = useLocation();
    if (!isSignedIn) {
        return <Navigate to='/login' replace state={{ from: location }} />;
    }
    if (observerBlocked && cognitoObserver) {
        return <Navigate to='/search' replace />;
    }
    return <Component />;
};

// Every page but the login page: the navigation bar above the page itself. An unknown
// path still gets the navigation bar with an empty page, as it did before.
const MainLayout = () => (
    <>
        <NavigationBar />
        <DebeziumStatusAlert />
        <br />
        <Outlet />
    </>
);

const AppWithRouterAccess = () => {
    const dispatch = useDispatch();

    // Initialize cross-tab token synchronization
    useTokenSync();

    // Check for new application versions on tab visibility change
    const { updateAvailable } = useVersionCheck();

    // Externally-controlled system-status banner (maintenance / slowness, etc.)
    const systemBanner = useSystemBanner();

    const devOrStageOrProd = import.meta.env.REACT_APP_DEV_OR_STAGE_OR_PROD;
    const isSignedIn = useSelector(state => state.isLogged.isSignedIn);

    let documentTitle = 'Literature AGRKB';
    if (devOrStageOrProd === 'prod') { }
      else if (devOrStageOrProd === 'stage') { documentTitle = 'Stage-' + documentTitle; }
      else { documentTitle = devOrStageOrProd + '-' + documentTitle; }

    useEffect(() => {
        document.title = documentTitle;
    }, [documentTitle]);

    // Fetch MOD taxons only when signed in (API requires auth)
    useEffect(() => {
      if (!isSignedIn) return;

      const fetchTaxons = async () => {
        try {
          const taxons = await api.get("/mod/taxons/default");
          const sortedMods = taxons.data.map(taxon => taxon.mod_abbreviation).sort();
          dispatch(setMods(sortedMods));
        } catch (error) {
          console.error('Error fetching taxons:', error);
        }
      }
      fetchTaxons();
    }, [dispatch, isSignedIn]);

    const cognitoMod = useSelector(state => state.isLogged.cognitoMod);
    const cognitoTester = useSelector(state => state.isLogged.cognitoTester);
    const testerMod = useSelector(state => state.isLogged.testerMod);
    const classTesterString = (devOrStageOrProd === 'prod') ? 'App App-testing-prod' : 'App App-testing-dev';
    const className = (cognitoMod !== testerMod && testerMod !== 'No' && cognitoTester) ? classTesterString : 'App';

    return (
        <div className={className}>
            {systemBanner && <SystemBanner message={systemBanner.message} severity={systemBanner.severity} />}
            {updateAvailable && <VersionUpdateBanner />}
            <ReAuthModal />
            <Routes>
                {/* react-router 5 matched each path as a prefix; /* keeps that (SCRUM-7063). */}
                <Route path='/login/*' element={<LoginPage />} />
                <Route element={<MainLayout />}>
                    <Route index element={<PrivateRoute component={Search} />} />
                    <Route path='/search/*' element={<PrivateRoute component={Search} />} />
                    <Route path='/biblio/*' element={<PrivateRoute component={Biblio} />} />
                    <Route path='/sort/*' element={<PrivateRoute observerBlocked component={Sort} />} />
                    <Route path='/flags/*' element={<PrivateRoute component={Flags} />} />
                    <Route path='/files/*' element={<PrivateRoute component={Files} />} />
                    <Route path='/mining/*' element={<PrivateRoute component={Mining} />} />
                    <Route path='/ontomate/*' element={<PrivateRoute component={Ontomate} />} />
                    <Route path='/textpresso/*' element={<PrivateRoute component={Textpresso} />} />
                    <Route path='/create/*' element={<PrivateRoute observerBlocked component={Create} />} />
                    <Route path='/merge/*' element={<PrivateRoute observerBlocked component={Merge} />} />
                    <Route path='/reports/*' element={<PrivateRoute component={Reports} />} />
                    <Route path='/download/*' element={<PrivateRoute component={Download} />} />
                    <Route path='/bulkSubmission/*' element={<PrivateRoute observerBlocked component={BulkSubmission} />} />
                    <Route path='/about/*' element={<PrivateRoute component={About} />} />
                    <Route path='/tracker/*' element={<PrivateRoute observerBlocked component={Tracker} />} />
                    <Route path='/resources/*' element={<PrivateRoute component={Resources} />} />
                    <Route path='/lab/*' element={<PrivateRoute observerBlocked component={Laboratory} />} />
                    <Route path='/person/*' element={<PrivateRoute observerBlocked component={Person} />} />
                    <Route path='*' element={null} />
                </Route>
            </Routes>
        </div>
    );
};

export default AppWithRouterAccess;
