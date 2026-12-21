// AG Grid 33+ only renders the features whose modules are registered (SCRUM-7063).
// Registered once for the whole app, and for the tests via setupTests.js.
import { AllCommunityModule, ModuleRegistry, provideGlobalGridOptions } from 'ag-grid-community';

ModuleRegistry.registerModules([AllCommunityModule]);

// Our custom filters (MultiFilter, IdPrefixFilter, InnerValueFilter) are written for the
// filter API AG Grid now calls legacy; say so explicitly until they move to filter
// handlers, rather than have a future default change them (AG Grid warning #343).
provideGlobalGridOptions({ enableFilterHandlers: false });
