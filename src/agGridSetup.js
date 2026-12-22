// AG Grid 33+ only renders the features whose modules are registered (SCRUM-7063).
// Registered once for the whole app, and for the tests via setupTests.js.
//
// Only the modules our grids use (SCRUM-7181): AllCommunityModule pulled every community
// feature into the bundle. When a grid starts using a new feature, add its module here;
// in development and tests ValidationModule names any module that is missing.
import {
    CellStyleModule,
    ClientSideRowModelApiModule,
    ClientSideRowModelModule,
    ColumnApiModule,
    ColumnAutoSizeModule,
    CustomFilterModule,
    DateFilterModule,
    EventApiModule,
    ExternalFilterModule,
    InfiniteRowModelModule,
    LargeTextEditorModule,
    ModuleRegistry,
    NumberFilterModule,
    PaginationModule,
    RenderApiModule,
    RowApiModule,
    RowAutoHeightModule,
    RowDragModule,
    RowSelectionModule,
    RowStyleModule,
    ScrollApiModule,
    TextEditorModule,
    TextFilterModule,
    TooltipModule,
    ValidationModule,
    provideGlobalGridOptions,
} from 'ag-grid-community';

ModuleRegistry.registerModules([
    // Row models: client-side everywhere; infinite for the topic entity tag table.
    ClientSideRowModelModule,
    ClientSideRowModelApiModule,
    InfiniteRowModelModule,
    // Filters: built-in text/number/date (filter: true picks by data type), our custom
    // filters, and Quick Topic's external filter.
    TextFilterModule,
    NumberFilterModule,
    DateFilterModule,
    CustomFilterModule,
    ExternalFilterModule,
    // Features used in column definitions and grid options.
    PaginationModule,
    RowSelectionModule,
    RowDragModule,
    RowAutoHeightModule,
    ColumnAutoSizeModule,
    CellStyleModule,
    RowStyleModule,
    TooltipModule,
    // Workflow table editing: the default text editor and agLargeTextCellEditor.
    TextEditorModule,
    LargeTextEditorModule,
    // Grid API calls: column state, rows, refresh/redraw, scrolling, event listeners.
    ColumnApiModule,
    RowApiModule,
    RenderApiModule,
    ScrollApiModule,
    EventApiModule,
    // Development only: reports a missing module or a misused option in the console.
    ...(import.meta.env.DEV ? [ValidationModule] : []),
]);

// Filter handlers (SCRUM-7180): our custom filters (MultiFilter and its wrappers,
// IdPrefixFilter, InnerValueFilter) are `{ component, doesFilterPass }` objects. AG Grid 37
// still defaults to the legacy filter mode, which they no longer support, so turn it on.
provideGlobalGridOptions({ enableFilterHandlers: true });
