// AG Grid 33+ only renders the features whose modules are registered (SCRUM-7063).
// Registered once for the whole app, and for the tests via setupTests.js.
import { AllCommunityModule, ModuleRegistry } from 'ag-grid-community';

ModuleRegistry.registerModules([AllCommunityModule]);
