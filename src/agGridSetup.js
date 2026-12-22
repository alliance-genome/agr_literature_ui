// AG Grid 33+ only renders the features whose modules are registered (SCRUM-7063).
// Registered once for the whole app, and for the tests via setupTests.js.
import { AllCommunityModule, ModuleRegistry, provideGlobalGridOptions } from 'ag-grid-community';

ModuleRegistry.registerModules([AllCommunityModule]);

// Filter handlers (SCRUM-7180): our custom filters (MultiFilter and its wrappers,
// IdPrefixFilter, InnerValueFilter) are `{ component, doesFilterPass }` objects. AG Grid 37
// still defaults to the legacy filter mode, which they no longer support, so turn it on.
provideGlobalGridOptions({ enableFilterHandlers: true });
