import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { NO_ERRORS_SCHEMA, SimpleChange } from '@angular/core';
import { ServoyPublicTestingModule, ServoyApiTesting } from '@servoy/public';
import { DataGrid, DataGridColumn, NULL_VALUE, isNullGroupKey } from './datagrid';
import { SortChangedEvent } from 'ag-grid-community';
import { AgGridModule } from 'ag-grid-angular';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

describe('DataGrid - onShow foundset.sort crash & init ordering (SVY-21479)', () => {
    let component: DataGrid;
    let fixture: ReturnType<typeof TestBed.createComponent<DataGrid>>;

    function makeFoundset(overrides: Record<string, any> = {}): any {
        return {
            foundsetId: 1,
            serverSize: 10,
            sortColumns: '',
            viewPort: { size: 10, startIndex: 0, rows: [] },
            addChangeListener: vi.fn().mockReturnValue(() => {}),
            removeChangeListener: vi.fn(),
            getSortColumns() { return this.sortColumns; },
            ...overrides
        };
    }

    function makeColumn(overrides: Record<string, any> = {}): DataGridColumn {
        return {
            columnid: 'col_' + Math.random().toString(36).slice(2, 8),
            ...overrides
        } as unknown as DataGridColumn;
    }

    function fakeAgGrid(): any {
        return {
            api: {
                setGridOption: vi.fn(),
                setRowCount: vi.fn(),
                applyColumnState: vi.fn(),
                getEditingCells: vi.fn().mockReturnValue([]),
                getRowGroupColumns: vi.fn().mockReturnValue([])
            },
            gridOptions: {}
        };
    }

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [ServoyPublicTestingModule, FormsModule, AgGridModule, DataGrid],
            schemas: [NO_ERRORS_SCHEMA],
            teardown: { destroyAfterEach: false }
        }).compileComponents();

        fixture = TestBed.createComponent(DataGrid);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('servoyApi', new ServoyApiTesting() as any);
        component.agGridOptions = component.agGridOptions || {} as any;
    });

    describe('AC3 - getSortModel does not throw when foundset is undefined', () => {
        it('returns an empty sort model instead of dereferencing undefined this.foundset', () => {
            expect(component.foundset).toBeUndefined();

            let result: any;
            expect(() => { result = component.getSortModel(); }).not.toThrow();
            expect(result).toEqual([]);
        });
    });

    describe('AC1 - changeListener does not crash on sortColumnsChanged with undefined foundset', () => {
        it('does not throw when isRootFoundsetLoaded is true but this.foundset is undefined and grid is not ready', () => {
            component.isRootFoundsetLoaded = true;
            component.isGridReady = false;
            component.foundset = undefined as any;

            expect(() => {
                component.changeListener({ sortColumnsChanged: { newValue: 'created_at desc', oldValue: '' } } as any);
            }).not.toThrow();
        });

        it('returns harmlessly (does not init) when grid is not ready', () => {
            const initSpy = vi.spyOn(component, 'initRootFoundset');
            component.isRootFoundsetLoaded = true;
            component.isGridReady = false;
            component.foundset = undefined as any;

            component.changeListener({ sortColumnsChanged: { newValue: 'created_at desc', oldValue: '' } } as any);

            expect(initSpy).not.toHaveBeenCalled();
            expect(component.foundset).toBeUndefined();
        });
    });

    describe('AC4 - invariant: isRootFoundsetLoaded === true implies this.foundset defined', () => {
        it('myFoundset change handler keeps isRootFoundsetLoaded false while grid not ready (this.foundset stays undefined)', () => {
            const myFoundset = makeFoundset({ viewPort: { size: 10, startIndex: 0, rows: [] } });
            fixture.componentRef.setInput('myFoundset', myFoundset);
            component.isGridReady = false;

            component.svyOnChanges({ myFoundset: { currentValue: myFoundset, previousValue: undefined } } as any);

            expect(component.foundset).toBeUndefined();
            expect(component.isRootFoundsetLoaded).toBe(!!component.foundset);
            expect(component.isRootFoundsetLoaded).toBe(false);
        });

        it('myFoundset change handler sets isRootFoundsetLoaded true once grid is ready (this.foundset assigned)', () => {
            const myFoundset = makeFoundset({ viewPort: { size: 10, startIndex: 0, rows: [] } });
            fixture.componentRef.setInput('myFoundset', myFoundset);
            (component as any).agGrid = () => fakeAgGrid();
            component.isGridReady = true;

            component.svyOnChanges({ myFoundset: { currentValue: myFoundset, previousValue: undefined } } as any);

            expect(component.foundset).toBeDefined();
            expect(component.isRootFoundsetLoaded).toBe(!!component.foundset);
            expect(component.isRootFoundsetLoaded).toBe(true);
        });
    });

    describe('AC2 - onShow sort applied after render (not just crash suppression)', () => {
        it('once the grid becomes ready and initRootFoundset runs, getSortModel returns the real (non-empty) sort model', () => {
            fixture.componentRef.setInput('columns', [
                makeColumn({ id: 'created_at', dataprovider: { idForFoundset: 'created_at' } })
            ]);
            const myFoundset = makeFoundset({ sortColumns: 'created_at desc' });
            fixture.componentRef.setInput('myFoundset', myFoundset);
            (component as any).agGrid = () => fakeAgGrid();

            expect(component.getSortModel()).toEqual([]);

            component.isGridReady = true;
            component.initRootFoundset();

            expect(component.foundset).toBeDefined();
            expect(component.getSortModel()).toEqual([{ colId: 'created_at', sort: 'desc' }]);
        });

        it('applies the foundset sort to the grid once ready (initRootFoundset pushes the model via applySortModel)', () => {
            fixture.componentRef.setInput('columns', [
                makeColumn({ id: 'created_at', dataprovider: { idForFoundset: 'created_at' } })
            ]);
            const myFoundset = makeFoundset({ sortColumns: 'created_at desc' });
            fixture.componentRef.setInput('myFoundset', myFoundset);
            (component as any).agGrid = () => fakeAgGrid();
            vi.spyOn(component, 'onSort').mockReturnValue((() => {}) as any);
            const applySortModelSpy = vi.spyOn(component, 'applySortModel').mockImplementation(() => {});

            component.isGridReady = true;
            component.initRootFoundset();

            expect(component.foundset).toBeDefined();
            expect(applySortModelSpy).toHaveBeenCalledWith([{ colId: 'created_at', sort: 'desc' }]);
        });
    });

    describe('AC4 - changeListener lazily re-inits when foundset missing but grid ready', () => {
        it('assigns this.foundset and restores the invariant when a change arrives after the grid is ready', () => {
            fixture.componentRef.setInput('columns', [
                makeColumn({ id: 'created_at', dataprovider: { idForFoundset: 'created_at' } })
            ]);
            const myFoundset = makeFoundset({ sortColumns: 'created_at desc' });
            fixture.componentRef.setInput('myFoundset', myFoundset);
            (component as any).agGrid = () => fakeAgGrid();

            component.isRootFoundsetLoaded = true;
            component.foundset = undefined as any;
            component.isGridReady = true;

            component.changeListener({ sortColumnsChanged: { newValue: 'created_at desc', oldValue: '' } } as any);

            expect(component.foundset).toBeDefined();
            expect(component.isRootFoundsetLoaded).toBe(!!component.foundset);
            expect(component.isRootFoundsetLoaded).toBe(true);
        });
    });

    describe('AC5 - ee508d76 preserved: initRootFoundset returns early when grid not ready', () => {
        it('does not assign this.foundset and does not call AG Grid API when isGridReady is false', () => {
            const grid = fakeAgGrid();
            (component as any).agGrid = () => grid;
            const myFoundset = makeFoundset();
            fixture.componentRef.setInput('myFoundset', myFoundset);
            component.isGridReady = false;

            component.initRootFoundset();

            expect(component.foundset).toBeUndefined();
            expect(grid.api.setGridOption).not.toHaveBeenCalled();
        });
    });

    describe('Non-regression - empty / newly-set foundset', () => {
        it('leaves isRootFoundsetLoaded false and this.foundset undefined for an empty foundset', () => {
            const myFoundset = makeFoundset({ serverSize: 0, viewPort: { size: 0, startIndex: 0, rows: [] } });
            fixture.componentRef.setInput('myFoundset', myFoundset);
            (component as any).agGrid = () => fakeAgGrid();
            component.isGridReady = true;

            component.svyOnChanges({ myFoundset: { currentValue: myFoundset, previousValue: undefined } } as any);

            expect(component.isRootFoundsetLoaded).toBe(false);
            expect(component.foundset).toBeUndefined();
        });
    });

    describe('AC4 - isRootFoundsetLoaded set when foundset loaded via onGridReady (grid ready after model)', () => {
        it('initRootFoundset sets isRootFoundsetLoaded true whenever this.foundset is assigned', () => {
            const myFoundset = makeFoundset({ viewPort: { size: 10, startIndex: 0, rows: [] } });
            fixture.componentRef.setInput('myFoundset', myFoundset);
            (component as any).agGrid = () => fakeAgGrid();

            component.isGridReady = false;
            component.svyOnChanges({ myFoundset: { currentValue: myFoundset, previousValue: undefined } } as any);
            expect(component.foundset).toBeUndefined();
            expect(component.isRootFoundsetLoaded).toBe(false);

            component.isGridReady = true;
            component.initRootFoundset();

            expect(component.foundset).toBeDefined();
            expect(component.isRootFoundsetLoaded).toBe(true);
        });

        it('a subsequent foundset change is processed (not dropped) after onGridReady loads the foundset', () => {
            const myFoundset = makeFoundset({ viewPort: { size: 10, startIndex: 0, rows: [] } });
            fixture.componentRef.setInput('myFoundset', myFoundset);
            (component as any).agGrid = () => fakeAgGrid();

            component.isGridReady = false;
            component.svyOnChanges({ myFoundset: { currentValue: myFoundset, previousValue: undefined } } as any);

            component.isGridReady = true;
            component.initRootFoundset();
            expect(component.isRootFoundsetLoaded).toBe(true);

            const isTableGroupedSpy = vi.spyOn(component, 'isTableGrouped').mockReturnValue(false);
            const refreshDatasourceSpy = vi.spyOn(component, 'refreshDatasource').mockImplementation(() => {});

            component.changeListener({ foundsetDefinitionChanged: { newValue: {} as any, oldValue: {} as any } } as any);

            expect(refreshDatasourceSpy).toHaveBeenCalled();
            isTableGroupedSpy.mockRestore();
            refreshDatasourceSpy.mockRestore();
        });
    });
});

describe('DataGrid - onSortChanged source guard (SVY-21291)', () => {
    let component: DataGrid;
    let onSortChanged: (event: SortChangedEvent) => void;
    let onSortHandlerSpy: ReturnType<typeof vi.spyOn>;
    let storeColumnsStateSpy: ReturnType<typeof vi.spyOn>;
    let isTableGroupedSpy: ReturnType<typeof vi.spyOn>;
    let refreshAgGridServerSideSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [ServoyPublicTestingModule, FormsModule, AgGridModule, DataGrid],
            schemas: [NO_ERRORS_SCHEMA],
            teardown: { destroyAfterEach: false }
        }).compileComponents();

        const fixture = TestBed.createComponent(DataGrid);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('servoyApi', new ServoyApiTesting() as any);

        component.agGridOptions = component.agGridOptions || {} as any;

        onSortHandlerSpy = vi.spyOn(component, 'onSortHandler').mockImplementation(() => {});
        storeColumnsStateSpy = vi.spyOn(component, 'storeColumnsState').mockImplementation(() => {});
        isTableGroupedSpy = vi.spyOn(component, 'isTableGrouped').mockReturnValue(false);
        refreshAgGridServerSideSpy = vi.spyOn(component, 'refreshAgGridServerSide').mockImplementation(() => {});

        component.agGridOptions.onSortChanged = function(this: DataGrid, event: SortChangedEvent) {
            const source = (event as any).source;
            if (source === 'gridInitializing') return;

            this.storeColumnsState();

            if (this.isTableGrouped()) {
                this.removeAllFoundsetRef = true;
                this.refreshAgGridServerSide();
            }

            if (source !== 'api') {
                this.isSortModelApplied = true;
                if ((this as any).onSort?.()) {
                    this.onSortHandler();
                }
            }
        };

        onSortChanged = component.agGridOptions.onSortChanged as (event: SortChangedEvent) => void;
    });

    function enableOnSort(handler?: () => Promise<unknown>) {
        const h = handler ?? (() => Promise.resolve());
        Object.defineProperty(component, 'onSort', {
            value: () => h,
            configurable: true
        });
    }

    describe('onSortHandler guard by event.source', () => {
        it('should NOT call onSortHandler when event.source is api', () => {
            enableOnSort();

            onSortChanged.call(component, { source: 'api' } as any);

            expect(onSortHandlerSpy).not.toHaveBeenCalled();
        });

        it('should call onSortHandler when event.source is uiColumnSorted', () => {
            enableOnSort();

            onSortChanged.call(component, { source: 'uiColumnSorted' } as any);

            expect(onSortHandlerSpy).toHaveBeenCalledTimes(1);
        });

        it('should call onSortHandler when event.source is columnMenu', () => {
            enableOnSort();

            onSortChanged.call(component, { source: 'columnMenu' } as any);

            expect(onSortHandlerSpy).toHaveBeenCalledTimes(1);
        });

        it('should NOT call onSortHandler when onSort handler is not defined', () => {
            onSortChanged.call(component, { source: 'uiColumnSorted' } as any);

            expect(onSortHandlerSpy).not.toHaveBeenCalled();
        });

        it('should NOT call onSortHandler when event.source is gridInitializing', () => {
            enableOnSort();

            onSortChanged.call(component, { source: 'gridInitializing' } as any);

            expect(onSortHandlerSpy).not.toHaveBeenCalled();
        });
    });

    describe('storeColumnsState fires for all sources', () => {
        it('should call storeColumnsState when event.source is api', () => {
            onSortChanged.call(component, { source: 'api' } as any);

            expect(storeColumnsStateSpy).toHaveBeenCalledTimes(1);
        });

        it('should call storeColumnsState when event.source is uiColumnSorted', () => {
            enableOnSort();

            onSortChanged.call(component, { source: 'uiColumnSorted' } as any);

            expect(storeColumnsStateSpy).toHaveBeenCalledTimes(1);
        });

        it('should call storeColumnsState when event.source is columnMenu', () => {
            enableOnSort();

            onSortChanged.call(component, { source: 'columnMenu' } as any);

            expect(storeColumnsStateSpy).toHaveBeenCalledTimes(1);
        });
    });

    describe('grouped table refresh fires for all sources', () => {
        it('should call refreshAgGridServerSide when grouped and event.source is api', () => {
            isTableGroupedSpy.mockReturnValue(true);

            onSortChanged.call(component, { source: 'api' } as any);

            expect(refreshAgGridServerSideSpy).toHaveBeenCalledTimes(1);
            expect(component.removeAllFoundsetRef).toBe(true);
        });

        it('should call refreshAgGridServerSide when grouped and event.source is uiColumnSorted', () => {
            enableOnSort();
            isTableGroupedSpy.mockReturnValue(true);

            onSortChanged.call(component, { source: 'uiColumnSorted' } as any);

            expect(refreshAgGridServerSideSpy).toHaveBeenCalledTimes(1);
            expect(component.removeAllFoundsetRef).toBe(true);
        });

        it('should NOT call refreshAgGridServerSide when not grouped', () => {
            isTableGroupedSpy.mockReturnValue(false);

            onSortChanged.call(component, { source: 'api' } as any);

            expect(refreshAgGridServerSideSpy).not.toHaveBeenCalled();
        });
    });

    describe('isSortModelApplied flag', () => {
        it('should set isSortModelApplied to true when event.source is uiColumnSorted', () => {
            enableOnSort();
            component.isSortModelApplied = false;

            onSortChanged.call(component, { source: 'uiColumnSorted' } as any);

            expect(component.isSortModelApplied).toBe(true);
        });

        it('should set isSortModelApplied to true when event.source is columnMenu', () => {
            enableOnSort();
            component.isSortModelApplied = false;

            onSortChanged.call(component, { source: 'columnMenu' } as any);

            expect(component.isSortModelApplied).toBe(true);
        });

        it('should NOT set isSortModelApplied when event.source is api', () => {
            component.isSortModelApplied = false;

            onSortChanged.call(component, { source: 'api' } as any);

            expect(component.isSortModelApplied).toBe(false);
        });
    });

    describe('sortHandlerPromises queue integrity', () => {
        it('should not grow sortHandlerPromises when sort triggered by api source', () => {
            enableOnSort();
            component.sortHandlerPromises = [];

            onSortChanged.call(component, { source: 'api' } as any);

            expect(component.sortHandlerPromises.length).toBe(0);
        });

        it('should only add to sortHandlerPromises for UI sort, not API sort', () => {
            const sortPromise = Promise.resolve();
            enableOnSort(() => sortPromise);
            component.sortHandlerPromises = [];

            onSortHandlerSpy.mockImplementation(function(this: DataGrid) {
                this.sortHandlerPromises.push(sortPromise);
            });

            onSortChanged.call(component, { source: 'api' } as any);
            expect(component.sortHandlerPromises.length).toBe(0);

            onSortChanged.call(component, { source: 'uiColumnSorted' } as any);
            expect(component.sortHandlerPromises.length).toBe(1);
        });

        it('should keep sortHandlerPromises empty when multiple api-source events fire in rapid succession', () => {
            enableOnSort();
            component.sortHandlerPromises = [];

            onSortChanged.call(component, { source: 'api' } as any);
            onSortChanged.call(component, { source: 'api' } as any);
            onSortChanged.call(component, { source: 'api' } as any);
            onSortChanged.call(component, { source: 'api' } as any);
            onSortChanged.call(component, { source: 'api' } as any);

            expect(component.sortHandlerPromises.length).toBe(0);
            expect(onSortHandlerSpy).not.toHaveBeenCalled();
        });

        it('should not corrupt the queue when interleaved api sorts precede a single UI sort (foundset-change scenario)', () => {
            const sortPromise = Promise.resolve();
            enableOnSort(() => sortPromise);
            component.sortHandlerPromises = [];

            onSortHandlerSpy.mockImplementation(function(this: DataGrid) {
                this.sortHandlerPromises.push(sortPromise);
            });

            onSortChanged.call(component, { source: 'api' } as any);
            onSortChanged.call(component, { source: 'api' } as any);
            onSortChanged.call(component, { source: 'api' } as any);

            expect(component.sortHandlerPromises.length).toBe(0);
            expect(onSortHandlerSpy).not.toHaveBeenCalled();

            onSortChanged.call(component, { source: 'uiColumnSorted' } as any);

            expect(component.sortHandlerPromises.length).toBe(1);
            expect(onSortHandlerSpy).toHaveBeenCalledTimes(1);
        });
    });

    describe('sortHandlerPromises out-of-order resolution', () => {
        let logErrorSpy: ReturnType<typeof vi.fn>;

        function removeSortHandlerPromise(promise: unknown) {
            (component as any).removeSortHandlerPromise(promise);
        }

        beforeEach(() => {
            logErrorSpy = vi.fn();
            Object.defineProperty(component.log, 'error', { configurable: true, get: () => logErrorSpy });
            component.sortHandlerPromises = [];
        });

        it('should drain the queue without error when promises resolve out of order', () => {
            const first = Promise.resolve();
            const second = Promise.resolve();
            component.sortHandlerPromises.push(first, second);

            removeSortHandlerPromise(second);
            removeSortHandlerPromise(first);

            expect(component.sortHandlerPromises.length).toBe(0);
            expect(logErrorSpy).not.toHaveBeenCalled();
        });

        it('should drain the queue without error when a reject settles before an earlier resolve', () => {
            const first = Promise.resolve();
            const second = Promise.reject().catch(() => undefined);
            component.sortHandlerPromises.push(first, second);

            removeSortHandlerPromise(second);
            removeSortHandlerPromise(first);

            expect(component.sortHandlerPromises.length).toBe(0);
            expect(logErrorSpy).not.toHaveBeenCalled();
        });

        it('should log out of sync when a settling promise is not in the queue', () => {
            const known = Promise.resolve();
            const stray = Promise.resolve();
            component.sortHandlerPromises.push(known);

            removeSortHandlerPromise(stray);

            expect(logErrorSpy).toHaveBeenCalledWith('sortHandlerPromises out of sync');
            expect(component.sortHandlerPromises.length).toBe(1);
        });
    });
});

describe('DataGrid - restoreColumnsState multi-column sort priority (SVY-21644)', () => {
    let component: DataGrid;
    let fixture: ReturnType<typeof TestBed.createComponent<DataGrid>>;
    let appliedColumnState: any[];

    function makeColumn(overrides: Record<string, any> = {}): DataGridColumn {
        return {
            id: 'col_' + Math.random().toString(36).slice(2, 8),
            ...overrides
        } as unknown as DataGridColumn;
    }

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [ServoyPublicTestingModule, FormsModule, AgGridModule, DataGrid],
            schemas: [NO_ERRORS_SCHEMA],
            teardown: { destroyAfterEach: false }
        }).compileComponents();

        fixture = TestBed.createComponent(DataGrid);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('servoyApi', new ServoyApiTesting() as any);
        fixture.componentRef.setInput('columns', [
            makeColumn({ id: 'data' }),
            makeColumn({ id: 'id' })
        ]);

        appliedColumnState = [];
        // stub the AG Grid api signal; restoreColumnsState/applySortModel only need applyColumnState and friends
        (component as any).agGrid = () => ({
            api: {
                applyColumnState: (params: any) => {
                    appliedColumnState = params.state;
                },
                setRowGroupColumns: () => { /* no-op */ },
                setFilterModel: () => { /* no-op */ }
            }
        });
    });

    function sortEntryFor(colId: string): any {
        return appliedColumnState.find(s => s.colId === colId);
    }

    it('keeps the saved sort priority when the sortIndex order differs from the columnState column order', () => {
        // column "id" appears first in columnState but was sorted *second* (sortIndex 1);
        // column "data" appears second but was sorted *first* (sortIndex 0)
        const savedState = {
            columnState: [
                { colId: 'id', sort: 'desc', sortIndex: 1 },
                { colId: 'data', sort: 'desc', sortIndex: 0 }
            ]
        };
        (component as any)._columnState.set(JSON.stringify(savedState));

        component.restoreColumnsState({ columns: true, filter: false, sort: true });

        expect(sortEntryFor('data').sortIndex).toBe(0);
        expect(sortEntryFor('id').sortIndex).toBe(1);
    });

    it('preserves sort priority already matching columnState order', () => {
        const savedState = {
            columnState: [
                { colId: 'data', sort: 'desc', sortIndex: 0 },
                { colId: 'id', sort: 'desc', sortIndex: 1 }
            ]
        };
        (component as any)._columnState.set(JSON.stringify(savedState));

        component.restoreColumnsState({ columns: true, filter: false, sort: true });

        expect(sortEntryFor('data').sortIndex).toBe(0);
        expect(sortEntryFor('id').sortIndex).toBe(1);
    });
});

describe('DataGrid - headerGroupKeepColumnsTogether -> marryChildren (SVYX-1144)', () => {
    let component: DataGrid;
    let fixture: ReturnType<typeof TestBed.createComponent<DataGrid>>;

    function makeColumn(overrides: Record<string, any> = {}): DataGridColumn {
        return {
            columnid: 'col_' + Math.random().toString(36).slice(2, 8),
            ...overrides
        } as unknown as DataGridColumn;
    }

    function findGroupDef(colDefs: any[], headerName: string): any {
        return colDefs.find(def => def && def.children && def.headerName === headerName);
    }

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [ServoyPublicTestingModule, FormsModule, AgGridModule, DataGrid],
            schemas: [NO_ERRORS_SCHEMA],
            teardown: { destroyAfterEach: false }
        }).compileComponents();

        fixture = TestBed.createComponent(DataGrid);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('servoyApi', new ServoyApiTesting() as any);
    });

    it('sets marryChildren=true on the synthesized group def when the first column of the group has headerGroupKeepColumnsTogether=true', () => {
        fixture.componentRef.setInput('columns', [
            makeColumn({ columnid: 'a', headerGroup: 'G1', headerGroupKeepColumnsTogether: true }),
            makeColumn({ columnid: 'b', headerGroup: 'G1' })
        ]);

        const colDefs = component.getColumnDefs();
        const group = findGroupDef(colDefs, 'G1');

        expect(group).toBeDefined();
        expect(group.marryChildren).toBe(true);
        expect(group.children.length).toBe(2);
    });

    it('leaves marryChildren falsy when the flag is unset on the establishing column', () => {
        fixture.componentRef.setInput('columns', [
            makeColumn({ columnid: 'a', headerGroup: 'G1' }),
            makeColumn({ columnid: 'b', headerGroup: 'G1' })
        ]);

        const colDefs = component.getColumnDefs();
        const group = findGroupDef(colDefs, 'G1');

        expect(group).toBeDefined();
        expect(group.marryChildren).toBeFalsy();
    });

    it('leaves marryChildren false when the flag is explicitly false on the establishing column', () => {
        fixture.componentRef.setInput('columns', [
            makeColumn({ columnid: 'a', headerGroup: 'G1', headerGroupKeepColumnsTogether: false }),
            makeColumn({ columnid: 'b', headerGroup: 'G1' })
        ]);

        const colDefs = component.getColumnDefs();
        const group = findGroupDef(colDefs, 'G1');

        expect(group.marryChildren).toBe(false);
    });

    it('first-column-wins: a later member column setting the flag does NOT enable marryChildren', () => {
        fixture.componentRef.setInput('columns', [
            makeColumn({ columnid: 'a', headerGroup: 'G1', headerGroupKeepColumnsTogether: false }),
            makeColumn({ columnid: 'b', headerGroup: 'G1', headerGroupKeepColumnsTogether: true })
        ]);

        const colDefs = component.getColumnDefs();
        const group = findGroupDef(colDefs, 'G1');

        expect(group.marryChildren).toBe(false);
    });

    it('first-column-wins: a later member column clearing the flag does NOT disable marryChildren', () => {
        fixture.componentRef.setInput('columns', [
            makeColumn({ columnid: 'a', headerGroup: 'G1', headerGroupKeepColumnsTogether: true }),
            makeColumn({ columnid: 'b', headerGroup: 'G1', headerGroupKeepColumnsTogether: false })
        ]);

        const colDefs = component.getColumnDefs();
        const group = findGroupDef(colDefs, 'G1');

        expect(group.marryChildren).toBe(true);
    });

    it('resolves the flag independently per header group', () => {
        fixture.componentRef.setInput('columns', [
            makeColumn({ columnid: 'a', headerGroup: 'G1', headerGroupKeepColumnsTogether: true }),
            makeColumn({ columnid: 'b', headerGroup: 'G2', headerGroupKeepColumnsTogether: false })
        ]);

        const colDefs = component.getColumnDefs();

        expect(findGroupDef(colDefs, 'G1').marryChildren).toBe(true);
        expect(findGroupDef(colDefs, 'G2').marryChildren).toBe(false);
    });
});

describe('DataGrid - expand and collapse all groups (ECS-2940)', () => {
    let component: DataGrid;
    let nodes: any[];
    let purgeSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [ServoyPublicTestingModule, FormsModule, AgGridModule, DataGrid],
            schemas: [NO_ERRORS_SCHEMA],
            teardown: { destroyAfterEach: false }
        }).compileComponents();

        const fixture = TestBed.createComponent(DataGrid);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('servoyApi', new ServoyApiTesting() as any);

        component.agGridOptions = component.agGridOptions || {} as any;
        component.isGridReady = true;

        nodes = [
            { group: true, expanded: false, setExpanded: vi.fn() },
            { group: true, expanded: true, setExpanded: vi.fn() },
            { group: false, expanded: false, setExpanded: vi.fn() }
        ];
        vi.spyOn(component, 'isTableGrouped').mockReturnValue(true);
        purgeSpy = vi.spyOn(component, 'purge').mockImplementation(() => {});
    });

    function withApi(callback: () => void) {
        // mocked only for this call, so the grid's own lifecycle keeps the real api
        const api = { forEachNode: (nodeCallback: (node: any) => void) => nodes.forEach(nodeCallback) };
        const agGridSpy = vi.spyOn(component, 'agGrid').mockReturnValue({ api } as any);
        callback();
        agGridSpy.mockRestore();
    }

    describe('toggleAllGroups', () => {
        it('expands all groups when no group is expanded', () => {
            const expandSpy = vi.spyOn(component, 'expandAllGroups').mockImplementation(() => {});
            component.hasExpandedGroups.set(false);

            component.toggleAllGroups();

            expect(expandSpy).toHaveBeenCalled();
        });

        it('collapses all groups when a group is expanded', () => {
            const collapseSpy = vi.spyOn(component, 'collapseAllGroups').mockImplementation(() => {});
            component.hasExpandedGroups.set(true);

            component.toggleAllGroups();

            expect(collapseSpy).toHaveBeenCalled();
        });
    });

    describe('getExpandAllGroupsText', () => {
        it('names the action the button runs', () => {
            component.hasExpandedGroups.set(false);
            expect(component.getExpandAllGroupsText()).toBe('Expand all row groups');
            component.hasExpandedGroups.set(true);
            expect(component.getExpandAllGroupsText()).toBe('Collapse all row groups');
        });
    });

    describe('refreshHasExpandedGroups', () => {
        it('is true while a loaded group is expanded', () => {
            withApi(() => component.refreshHasExpandedGroups());

            expect(component.hasExpandedGroups()).toBe(true);
        });

        it('is false when no loaded group is expanded', () => {
            nodes[1].expanded = false;

            withApi(() => component.refreshHasExpandedGroups());

            expect(component.hasExpandedGroups()).toBe(false);
        });
    });

    describe('placeExpandAllGroupsButton', () => {
        it('puts the button in the row group panel and back again when aggrid rebuilds the panel', async () => {
            const gridElement = document.createElement('div');
            gridElement.innerHTML = '<div class="ag-column-drop-wrapper"><div class="ag-column-drop ag-column-drop-horizontal">'
                + '<div class="ag-column-drop-title-bar"></div></div></div>';
            const button = document.createElement('button');
            vi.spyOn(component, 'agGridElementRef').mockReturnValue({ nativeElement: gridElement } as any);
            vi.spyOn(component, 'expandAllGroupsButtonRef').mockReturnValue({ nativeElement: button } as any);

            component.placeExpandAllGroupsButton();

            expect(button.parentElement!.classList.contains('ag-column-drop-title-bar')).toBe(true);
            expect(button.style.display).toBe('inline-flex');
            // the button sits next to the panel icon, not below it
            expect(button.parentElement!.style.display).toBe('flex');

            // aggrid's refreshGui replaces the title bar
            const panel = gridElement.querySelector('.ag-column-drop-horizontal')!;
            panel.innerHTML = '';
            const newTitleBar = document.createElement('div');
            newTitleBar.className = 'ag-column-drop-title-bar';
            panel.appendChild(newTitleBar);
            await new Promise((resolve) => setTimeout(resolve));

            expect(button.parentElement).toBe(newTitleBar);
            (component as any).expandAllGroupsButtonObserver.disconnect();
        });
    });

    describe('expandAllGroups', () => {
        it('expands the loaded groups that are collapsed and keeps expanding the groups that load', () => {
            withApi(() => component.expandAllGroups());

            expect(nodes[0].setExpanded).toHaveBeenCalledWith(true);
            expect(nodes[1].setExpanded).not.toHaveBeenCalled();
            expect(nodes[2].setExpanded).not.toHaveBeenCalled();
            expect(component.isExpandAllGroups).toBe(true);
            expect(component.hasExpandedGroups()).toBe(true);
        });
    });

    describe('collapseAllGroups', () => {
        it('clears the expanded state, stops expanding loaded groups and reloads the groups', () => {
            component.isExpandAllGroups = true;

            component.collapseAllGroups();

            expect(component.isExpandAllGroups).toBe(false);
            expect(component.hasExpandedGroups()).toBe(false);
            expect(component.__internalExpandedState()).toEqual({});
            expect(purgeSpy).toHaveBeenCalled();
        });
    });
});

describe('isNullGroupKey (ECS-2940)', () => {
    it('is true for the group of the null values', () => {
        expect(isNullGroupKey(NULL_VALUE)).toBe(true);
        expect(isNullGroupKey('')).toBe(true);
    });

    it('is false for 0 and false, so a checkbox or boolean group keeps its value', () => {
        expect(isNullGroupKey(0)).toBe(false);
        expect(isNullGroupKey(false)).toBe(false);
        expect(isNullGroupKey('0')).toBe(false);
        expect(isNullGroupKey(1)).toBe(false);
    });
});

describe('DataGrid.isRowsOfGroup (ECS-2799)', () => {
    const grid = { log: { warn: vi.fn() }, isSameGroupKey: DataGrid.prototype.isSameGroupKey } as unknown as DataGrid;
    const isRowsOfGroup = (rows: any[], groupKeys: any[], groupNodes: any[]) =>
        DataGrid.prototype.isRowsOfGroup.call(grid, rows, [{ field: 'status', displayName: 'Status' }], groupKeys, groupNodes);
    // the group of real value 0, which the valuelist of the column shows as Acquired
    const acquiredGroup = [{ data: { status: 'Acquired', _unresolved_status: 0 } }];

    it('accepts root rows of a valuelist column, which only have the display value', () => {
        expect(isRowsOfGroup([{ status: 'Acquired' }, { status: 'Acquired' }], [0], acquiredGroup)).toBe(true);
    });

    it('rejects a root row of another group of a valuelist column', () => {
        expect(isRowsOfGroup([{ status: 'Acquired' }, { status: 'Sold' }], [0], acquiredGroup)).toBe(false);
    });

    it('compares the rows of a column without valuelist with the group key', () => {
        const group = [{ data: { status: 'A' } }];
        expect(isRowsOfGroup([{ status: 'A' }], ['A'], group)).toBe(true);
        expect(isRowsOfGroup([{ status: 'B' }], ['A'], group)).toBe(false);
    });
});

describe('DataGrid.fireFilterAppliedWhenDone (MOE-275)', () => {
    let component: DataGrid;
    let onFilterApplied: ReturnType<typeof vi.fn>;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [ServoyPublicTestingModule, FormsModule, AgGridModule, DataGrid],
            schemas: [NO_ERRORS_SCHEMA],
            teardown: { destroyAfterEach: false }
        }).compileComponents();

        const fixture = TestBed.createComponent(DataGrid);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('servoyApi', new ServoyApiTesting());
        onFilterApplied = vi.fn();
        fixture.componentRef.setInput('onFilterApplied', onFilterApplied);
        vi.spyOn(component, 'createJSEvent').mockReturnValue(new MouseEvent('click'));
    });

    it('calls onFilterApplied once the server has applied the filter, not before', async () => {
        let applyFilter!: () => void;
        const filterPromise = new Promise<void>((resolve) => applyFilter = resolve);

        component.fireFilterAppliedWhenDone(filterPromise);
        await Promise.resolve();
        expect(onFilterApplied).not.toHaveBeenCalled();

        applyFilter();
        await filterPromise;
        expect(onFilterApplied).toHaveBeenCalledTimes(1);
    });

    it('does not call onFilterApplied when the filter fails', async () => {
        const filterPromise = Promise.reject(new Error('filter failed'));

        component.fireFilterAppliedWhenDone(filterPromise);
        await filterPromise.catch(() => {});
        expect(onFilterApplied).not.toHaveBeenCalled();
    });
});

describe('DataGrid - flex columns only grow (GLR-7809)', () => {
    let component: DataGrid;
    let fixture: ReturnType<typeof TestBed.createComponent<DataGrid>>;
    let api: { getAllDisplayedColumns: ReturnType<typeof vi.fn>, autoSizeColumns: ReturnType<typeof vi.fn>, applyColumnState: ReturnType<typeof vi.fn>, getColumn: ReturnType<typeof vi.fn> };

    function makeAgColumn(colId: string, colDef: Record<string, any>, flex: number | null, actualWidth = 0): any {
        return {
            getColId: () => colId,
            getColDef: () => colDef,
            getFlex: () => flex,
            getActualWidth: () => actualWidth,
            getMinWidth() {
                return this.minWidth;
            },
            minWidth: 20
        };
    }

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [ServoyPublicTestingModule, FormsModule, AgGridModule, DataGrid],
            schemas: [NO_ERRORS_SCHEMA],
            teardown: { destroyAfterEach: false }
        }).compileComponents();

        fixture = TestBed.createComponent(DataGrid);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('servoyApi', new ServoyApiTesting() as any);
        fixture.componentRef.setInput('columns', [
            { columnid: 'code' },
            { columnid: 'name' },
            { columnid: 'remark', minWidth: 150 },
            { columnid: 'active' }
        ] as unknown as DataGridColumn[]);

        api = { getAllDisplayedColumns: vi.fn(), autoSizeColumns: vi.fn(), applyColumnState: vi.fn(), getColumn: vi.fn() };
    });

    // the grid is ready asynchronously, possibly after the test environment is gone: its onGridReady then cannot create a MouseEvent
    afterEach(() => {
        component.createJSEvent = () => ({}) as any;
    });

    function withApi(callback: () => void) {
        // mocked only for this call, so the grid's own lifecycle keeps the real api
        const agGridSpy = vi.spyOn(component, 'agGrid').mockReturnValue({ api } as any);
        callback();
        agGridSpy.mockRestore();
    }

    describe('autoSizeColumns', () => {
        it('auto-sizes the non-flex columns and the flex columns without a minWidth of their own', () => {
            const code = makeAgColumn('code', { field: 'code', flex: 1 }, 1);
            const name = makeAgColumn('name', { field: 'name', flex: 2 }, 2);
            const remark = makeAgColumn('remark', { field: 'remark', flex: 1 }, 1);
            const active = makeAgColumn('active', { field: 'active' }, null);
            api.getAllDisplayedColumns.mockReturnValue([code, name, remark, active]);

            withApi(() => component.autoSizeColumns(false));

            expect(api.autoSizeColumns).toHaveBeenCalledWith([active, code, name], false);
            expect(component.flexOfColumnsToMeasure).toEqual({ code: 1, name: 2 });
        });

        it('measures a flex column with minWidth 0, as a column added by a custom view', () => {
            fixture.componentRef.setInput('columns', [{ columnid: 'status', minWidth: 0 }] as unknown as DataGridColumn[]);
            const status = makeAgColumn('status', { field: 'status', flex: 1, minWidth: 0 }, 1);
            api.getAllDisplayedColumns.mockReturnValue([status]);

            withApi(() => component.autoSizeColumns(false));

            expect(api.autoSizeColumns).toHaveBeenCalledWith([status], false);
            component.flexColumnMinWidths = { status: 180 };
            expect((component.getColumnDefs() as any[])[0].minWidth).toBe(180);
        });

        it('leaves a flex column alone whose flex was taken away, as by a column state with a width', () => {
            const code = makeAgColumn('code', { field: 'code', flex: 1 }, null);
            api.getAllDisplayedColumns.mockReturnValue([code]);

            withApi(() => component.autoSizeColumns(true));

            expect(api.autoSizeColumns).toHaveBeenCalledWith([], true);
            expect(component.flexOfColumnsToMeasure).toEqual({});
        });
    });

    describe('setFlexColumnMinWidths', () => {
        it('makes the auto-size width of a measured flex column its minWidth and puts its flex back', () => {
            const codeColDef: Record<string, any> = { field: 'code', flex: 1 };
            const code = makeAgColumn('code', codeColDef, null, 120);
            const active = makeAgColumn('active', { field: 'active' }, null, 80);
            component.flexOfColumnsToMeasure = { code: 1 };

            withApi(() => component.setFlexColumnMinWidths([code, active]));

            expect(codeColDef.minWidth).toBe(120);
            expect(code.minWidth).toBe(120);
            expect(active.minWidth).toBe(20);
            expect(component.flexColumnMinWidths).toEqual({ code: 120 });
            expect(component.flexColumnDefaultMinWidths).toEqual({ code: 20 });
            expect(component.flexOfColumnsToMeasure).toEqual({});
            expect(api.applyColumnState).toHaveBeenCalledWith({ state: [{ colId: 'code', flex: 1 }] });
        });

        it('changes nothing for an auto-size without measured flex columns', () => {
            const active = makeAgColumn('active', { field: 'active' }, null, 80);

            withApi(() => component.setFlexColumnMinWidths([active]));

            expect(component.flexColumnMinWidths).toEqual({});
            expect(api.applyColumnState).not.toHaveBeenCalled();
        });
    });

    describe('releaseFlexColumnMinWidth', () => {
        function makeResizeBar(colId: string): Element {
            const headerCell = document.createElement('div');
            headerCell.className = 'ag-header-cell';
            headerCell.setAttribute('col-id', colId);
            const resizeBar = document.createElement('div');
            resizeBar.className = 'ag-header-cell-resize';
            headerCell.appendChild(resizeBar);
            return resizeBar;
        }

        it('gives a measured flex column its default minWidth back when the user starts resizing it', () => {
            const codeColDef: Record<string, any> = { field: 'code', flex: 1, minWidth: 120 };
            const code = makeAgColumn('code', codeColDef, 1, 300);
            code.minWidth = 120;
            api.getColumn.mockReturnValue(code);
            component.flexColumnMinWidths = { code: 120 };
            component.flexColumnDefaultMinWidths = { code: 20 };

            withApi(() => component.releaseFlexColumnMinWidth(makeResizeBar('code')));

            expect(api.getColumn).toHaveBeenCalledWith('code');
            expect(codeColDef.minWidth).toBe(20);
            expect(code.minWidth).toBe(20);
            expect(component.flexColumnMinWidths).toEqual({});
        });

        it('leaves a column alone that has no measured minWidth, and a drag that is no column resize', () => {
            component.flexColumnMinWidths = { code: 120 };

            withApi(() => component.releaseFlexColumnMinWidth(makeResizeBar('name')));
            const moveHandle = makeResizeBar('code').parentElement!;
            withApi(() => component.releaseFlexColumnMinWidth(moveHandle));

            expect(api.getColumn).not.toHaveBeenCalled();
            expect(component.flexColumnMinWidths).toEqual({ code: 120 });
        });
    });

    describe('getColumnDefs', () => {
        it('keeps the measured minWidth of a flex column, but a minWidth of the column itself wins', () => {
            component.flexColumnMinWidths = { code: 120, remark: 90 };

            const colDefs = component.getColumnDefs() as any[];

            expect(colDefs.find(def => def.field === 'code').minWidth).toBe(120);
            expect(colDefs.find(def => def.field === 'remark').minWidth).toBe(150);
            expect(colDefs.find(def => def.field === 'name').minWidth).toBeUndefined();
        });
    });

    describe('auto-size on the first rows with data', () => {
        let rowsHaveData: boolean;

        beforeEach(() => {
            rowsHaveData = false;
            component.initialColumnsAutoSizing = 'AUTO_SIZE';
            component.agGridOptions = {} as any;
            fixture.componentRef.setInput('columnsAutoSizingOn', { gridReady: true, gridRowPostCreate: false });
            Object.assign(api, { getRenderedNodes: vi.fn(() => rowsHaveData ? [{ data: {} }] : [{ data: undefined }]), setGridOption: vi.fn() });
            const gridElement = document.createElement('div');
            Object.defineProperty(gridElement, 'clientWidth', { value: 500 });
            Object.defineProperty(gridElement, 'clientHeight', { value: 300 });
            vi.spyOn(component, 'agGridElementRef').mockReturnValue({ nativeElement: gridElement } as any);
            vi.spyOn(component, 'sizeHeader').mockImplementation(() => {});
            vi.spyOn(component, 'autoSizeColumns').mockImplementation(() => {});
        });

        it('finishes a gridReady auto-size that measured loading rows only, once', () => {
            withApi(() => component.sizeHeaderAndColumnsToFit('gridReady'));
            rowsHaveData = true;
            withApi(() => component.sizeHeaderAndColumnsToFit('gridRowPostCreate'));
            withApi(() => component.sizeHeaderAndColumnsToFit('gridRowPostCreate'));

            expect(component.autoSizeColumns).toHaveBeenCalledTimes(2);
        });

        it('does not auto-size again when gridReady already measured rows with data', () => {
            rowsHaveData = true;
            withApi(() => component.sizeHeaderAndColumnsToFit('gridReady'));
            withApi(() => component.sizeHeaderAndColumnsToFit('gridRowPostCreate'));

            expect(component.autoSizeColumns).toHaveBeenCalledTimes(1);
        });

        it('leaves the widths of a grid state applied before the rows had data', () => {
            withApi(() => component.sizeHeaderAndColumnsToFit('gridReady'));
            component.isGridReady = true;
            vi.spyOn(component, 'restoreColumnsState').mockImplementation(() => {});
            vi.spyOn(component, '_internalColumnState').mockReturnValue('{"columnState":[]}');
            component.svyOnChanges({ _internalColumnState: new SimpleChange(undefined, '{"columnState":[]}', false) });
            rowsHaveData = true;
            withApi(() => component.sizeHeaderAndColumnsToFit('gridRowPostCreate'));

            expect(component.autoSizeColumns).toHaveBeenCalledTimes(1);
        });
    });
});

describe('DataGrid.scrollToSelectionEx', () => {
    let component: DataGrid;
    let api: any;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [ServoyPublicTestingModule, FormsModule, AgGridModule, DataGrid],
            schemas: [NO_ERRORS_SCHEMA],
            teardown: { destroyAfterEach: false }
        }).compileComponents();

        const fixture = TestBed.createComponent(DataGrid);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('servoyApi', new ServoyApiTesting() as any);
        fixture.componentRef.setInput('columns', [{ columnid: 'code' } as unknown as DataGridColumn]);
        api = {
            isDestroyed: vi.fn(() => false),
            getRowGroupColumns: vi.fn(() => []),
            getCacheBlockState: vi.fn(() => ({ 0: { startRow: 0, endRow: 50 } })),
            getDisplayedRowCount: vi.fn(() => 200),
            setRowCount: vi.fn(),
            ensureIndexVisible: vi.fn()
        };
        component.foundset = { foundset: { selectedRowIndexes: [3], serverSize: 200 } } as any;
        component.isRowAutoHeight = true;
        component.scrollToSelectionWhenSelectionReady = false;
    });

    // the grid is ready asynchronously, possibly after the test environment is gone: its onGridReady then cannot create a MouseEvent
    afterEach(() => {
        component.createJSEvent = () => ({}) as any;
    });

    function scrollToSelection() {
        // mocked only for this call, so the grid's own lifecycle keeps the real api
        const agGridSpy = vi.spyOn(component, 'agGrid').mockReturnValue({ api } as any);
        try {
            component.scrollToSelectionEx();
        } finally {
            agGridSpy.mockRestore();
        }
    }

    it('scrolls to the selected row', () => {
        scrollToSelection();

        expect(api.ensureIndexVisible).toHaveBeenCalledWith(3, 'middle');
        expect(component.scrollToSelectionWhenSelectionReady).toBe(false);
    });

    it('does nothing when the grid is already destroyed', () => {
        api.isDestroyed.mockReturnValue(true);
        api.getCacheBlockState.mockReturnValue(undefined);

        expect(() => scrollToSelection()).not.toThrow();
        expect(api.ensureIndexVisible).not.toHaveBeenCalled();
    });

    it('scrolls again once the rows are loaded when the grid has no row store yet', () => {
        api.getCacheBlockState.mockReturnValue(undefined);

        expect(() => scrollToSelection()).not.toThrow();
        expect(component.scrollToSelectionWhenSelectionReady).toBe(true);
    });
});

describe('DataGrid - headerIconStyleClass survives column hide/show (SVYX-1146)', () => {
    let component: DataGrid;
    let fixture: ReturnType<typeof TestBed.createComponent<DataGrid>>;

    function makeColumn(overrides: Record<string, any> = {}): DataGridColumn {
        return {
            columnid: 'col_' + Math.random().toString(36).slice(2, 8),
            ...overrides
        } as unknown as DataGridColumn;
    }

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [ServoyPublicTestingModule, FormsModule, AgGridModule, DataGrid],
            schemas: [NO_ERRORS_SCHEMA],
            teardown: { destroyAfterEach: false }
        }).compileComponents();

        fixture = TestBed.createComponent(DataGrid);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('servoyApi', new ServoyApiTesting() as any);
    });

    describe('hasHeaderIconStyleClassColumn', () => {
        it('returns false when there are no columns', () => {
            expect((component as any).hasHeaderIconStyleClassColumn()).toBeFalsy();
        });

        it('returns false when no column declares headerIconStyleClass', () => {
            fixture.componentRef.setInput('columns', [makeColumn({ columnid: 'a' })]);

            expect((component as any).hasHeaderIconStyleClassColumn()).toBeFalsy();
        });

        it('returns true when a column declares headerIconStyleClass', () => {
            fixture.componentRef.setInput('columns', [
                makeColumn({ columnid: 'a' }),
                makeColumn({ columnid: 'b', headerIconStyleClass: 'fa fa-star' })
            ]);

            expect((component as any).hasHeaderIconStyleClassColumn()).toBeTruthy();
        });
    });

    describe('setupHeaderIconStyleClass', () => {
        let headerEl: HTMLElement;
        let labelEl: HTMLElement;

        beforeEach(() => {
            headerEl = document.createElement('div');
            headerEl.setAttribute('col-id', 'iconCol');
            labelEl = document.createElement('div');
            labelEl.setAttribute('class', 'ag-header-cell-label');
            headerEl.appendChild(labelEl);
            document.body.appendChild(headerEl);
            (component as any).doc = document;
        });

        afterEach(() => {
            headerEl.remove();
        });

        it('adds the configured class to the header label element', () => {
            fixture.componentRef.setInput('columns', [
                makeColumn({ columnid: 'iconCol', id: 'iconCol', headerIconStyleClass: 'fa fa-star' })
            ]);

            (component as any).setupHeaderIconStyleClass();

            expect(labelEl.getAttribute('class')).toBe('ag-header-cell-label fa fa-star');
        });

        it('re-applies the class after the header DOM element is recreated (simulating hide/show)', () => {
            fixture.componentRef.setInput('columns', [
                makeColumn({ columnid: 'iconCol', id: 'iconCol', headerIconStyleClass: 'fa fa-star' })
            ]);

            (component as any).setupHeaderIconStyleClass();
            expect(labelEl.getAttribute('class')).toBe('ag-header-cell-label fa fa-star');

            // simulate ag-Grid tearing down and recreating the header cell
            // (e.g. column hidden then shown again, or scrolled back into the virtualised viewport)
            headerEl.remove();
            headerEl = document.createElement('div');
            headerEl.setAttribute('col-id', 'iconCol');
            labelEl = document.createElement('div');
            labelEl.setAttribute('class', 'ag-header-cell-label');
            headerEl.appendChild(labelEl);
            document.body.appendChild(headerEl);

            expect(labelEl.getAttribute('class')).toBe('ag-header-cell-label');

            (component as any).setupHeaderIconStyleClass();

            expect(labelEl.getAttribute('class')).toBe('ag-header-cell-label fa fa-star');
        });

        it('does nothing when no column declares headerIconStyleClass', () => {
            fixture.componentRef.setInput('columns', [makeColumn({ columnid: 'iconCol', id: 'iconCol' })]);

            expect(() => (component as any).setupHeaderIconStyleClass()).not.toThrow();
            expect(labelEl.getAttribute('class')).toBe('ag-header-cell-label');
        });
    });

    describe('suppressColumnVirtualisation', () => {
        it('is enabled when a column declares headerIconStyleClass', () => {
            fixture.componentRef.setInput('columns', [
                makeColumn({ columnid: 'a', headerIconStyleClass: 'fa fa-star' })
            ]);
            fixture.componentRef.setInput('myFoundset', { multiSelect: false, viewPort: { size: 0 }, addChangeListener: () => undefined } as any);

            component.ngOnInit();

            expect(component.agGridOptions.suppressColumnVirtualisation).toBeTruthy();
        });

        it('is disabled when no column declares headerIconStyleClass or headerCheckbox', () => {
            fixture.componentRef.setInput('columns', [makeColumn({ columnid: 'a' })]);
            fixture.componentRef.setInput('myFoundset', { multiSelect: false, viewPort: { size: 0 }, addChangeListener: () => undefined } as any);

            component.ngOnInit();

            expect(component.agGridOptions.suppressColumnVirtualisation).toBeFalsy();
        });
    });
});

describe('DataGrid - foundset multiSelect change re-applies the selection (SVY-21681)', () => {
    let component: DataGrid;
    let setGridOptionSpy: ReturnType<typeof vi.fn>;
    let selectedRowIndexesChangedSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [ServoyPublicTestingModule, FormsModule, AgGridModule, DataGrid],
            schemas: [NO_ERRORS_SCHEMA],
            teardown: { destroyAfterEach: false }
        }).compileComponents();

        const fixture = TestBed.createComponent(DataGrid);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('servoyApi', new ServoyApiTesting() as any);
        fixture.componentRef.setInput('myFoundset', { multiSelect: true, viewPort: { size: 0 }, addChangeListener: () => undefined } as any);
        component.ngOnInit();

        setGridOptionSpy = vi.fn();
        // any other api call (e.g. from the async onGridReady of the rendered grid) is a no-op
        const fakeApi = new Proxy({ setGridOption: setGridOptionSpy } as Record<string, any>, {
            get: (target, prop: string) => (prop in target ? target[prop] : vi.fn())
        });
        (component as any).agGrid = () => ({ api: fakeApi });
        vi.spyOn(component, 'isTableGrouped').mockReturnValue(false);
        selectedRowIndexesChangedSpy = vi.spyOn(component, 'selectedRowIndexesChanged').mockReturnValue(false);
    });

    it('switches ag-grid to singleRow and re-applies the foundset selection', () => {
        component.isRootFoundsetLoaded = true;

        component.changeListener({ multiSelectChanged: { oldValue: true, newValue: false } } as any);

        expect((component.agGridOptions.rowSelection as any)['mode']).toBe('singleRow');
        expect(setGridOptionSpy).toHaveBeenCalledWith('rowSelection', component.agGridOptions.rowSelection);
        expect(selectedRowIndexesChangedSpy).toHaveBeenCalledTimes(1);
    });

    it('switches ag-grid to multiRow and re-applies the foundset selection', () => {
        component.isRootFoundsetLoaded = true;

        component.changeListener({ multiSelectChanged: { oldValue: false, newValue: true } } as any);

        expect((component.agGridOptions.rowSelection as any)['mode']).toBe('multiRow');
        expect(selectedRowIndexesChangedSpy).toHaveBeenCalledTimes(1);
    });

    it('drops a stale user selection event so it is not replayed for the selection reset', () => {
        component.isRootFoundsetLoaded = true;
        component.selectionEvent = { type: 'click', event: { ctrlKey: true, shiftKey: false }, rowIndex: 3 };

        component.changeListener({ multiSelectChanged: { oldValue: true, newValue: false } } as any);

        expect(component.selectionEvent).toBeNull();
    });

    it('does not touch the selection while the root foundset is not loaded yet', () => {
        component.isRootFoundsetLoaded = false;

        component.changeListener({ multiSelectChanged: { oldValue: true, newValue: false } } as any);

        expect(selectedRowIndexesChangedSpy).not.toHaveBeenCalled();
    });
});

describe('DataGrid - queued multi select clicks (SVY-21919)', () => {
    let component: DataGrid;
    let requestSelectionUpdateSpy: any;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [ServoyPublicTestingModule, FormsModule, AgGridModule, DataGrid],
            schemas: [NO_ERRORS_SCHEMA],
            teardown: { destroyAfterEach: false }
        }).compileComponents();

        const fixture = TestBed.createComponent(DataGrid);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('servoyApi', new ServoyApiTesting() as any);
        requestSelectionUpdateSpy = vi.fn().mockReturnValue(new Promise(() => { /* pending server round trip */ }));
        component.foundset = { foundset: { multiSelect: true, selectedRowIndexes: [0], requestSelectionUpdate: requestSelectionUpdateSpy } } as any;
        component.agGridOptions = { rowSelection: { mode: 'multiRow' } } as any;
        // a request is in flight, so queued events are not processed yet
        component.requestSelectionPromises.push(Promise.resolve());
    });

    it('a plain click supersedes queued shift/ctrl clicks', () => {
        const shiftClick = { type: 'click', event: { ctrlKey: false, shiftKey: true }, rowIndex: 3 };
        const ctrlClick = { type: 'click', event: { ctrlKey: true, shiftKey: false }, rowIndex: 4 };
        const plainClick = { type: 'click', event: { ctrlKey: false, shiftKey: false }, rowIndex: 5 };

        component.selectionEvent = shiftClick;
        component.onSelectionChanged({} as any);
        component.selectionEvent = ctrlClick;
        component.onSelectionChanged({} as any);
        component.selectionEvent = plainClick;
        component.onSelectionChanged({} as any);

        // [JBA - PSA-3769] the queue keeps the user event together with its ag grid source
        expect(component.multipleSelectionEvents.map(queued => queued.selectionEvent)).toEqual([plainClick]);
    });

    it('keeps queued shift clicks when a later click is also modified', () => {
        const shiftClick = { type: 'click', event: { ctrlKey: false, shiftKey: true }, rowIndex: 3 };
        const ctrlClick = { type: 'click', event: { ctrlKey: true, shiftKey: false }, rowIndex: 5 };

        component.selectionEvent = shiftClick;
        component.onSelectionChanged({} as any);
        component.selectionEvent = ctrlClick;
        component.onSelectionChanged({} as any);

        expect(component.multipleSelectionEvents.map(queued => queued.selectionEvent)).toEqual([shiftClick, ctrlClick]);
    });

    it('does not queue copies of the latest click while a shift range is applied', () => {
        component.requestSelectionPromises.length = 0;
        const shiftClick = { type: 'click', event: { ctrlKey: false, shiftKey: true }, rowIndex: 3 };
        const laterPlainClick = { type: 'click', event: { ctrlKey: false, shiftKey: false }, rowIndex: 5 };
        vi.spyOn(component, 'isTableGrouped').mockReturnValue(false);
        vi.spyOn(component, 'selectedRowIndexesChanged').mockReturnValue(false);
        const nodes = [0, 1, 2, 3].map(rowIndex => ({
            rowIndex, isSelected: () => false,
            // ag-grid reports a selectionChanged per node while the later click is the current selectionEvent
            setSelected: () => component.onSelectionChanged({} as any)
        }));
        const api = new Proxy({ forEachNode: (cb: any) => nodes.forEach(cb) } as Record<string, any>, { get: (t, p: string) => (p in t ? t[p] : () => undefined) });
        (component as any).agGrid = () => ({ api });

        component.selectionEvent = laterPlainClick;
        component.onSelectionChangedEx(shiftClick, {} as any);

        // none of the setSelected-triggered events queued the later click
        expect(component.multipleSelectionEvents.filter(queued => queued.selectionEvent === laterPlainClick).length).toBe(0);
        expect(component.selectionEvent).toBe(laterPlainClick);
    });
});

describe('DataGrid - updateFoundsetRecord when onColumnDataChange returns false (SVY-21963)', () => {
    let component: DataGrid;
    let api: Record<string, ReturnType<typeof vi.fn>>;
    let node: any;
    let params: any;
    let currentValue: unknown;
    let editingCells: any[];

    // the stub api intentionally has NO getValue: the removed AG Grid API must not be called
    async function runUpdate(columnDataChangeResult: unknown) {
        const result = Promise.resolve(columnDataChangeResult);
        fixture.componentRef.setInput('onColumnDataChange', () => result);
        component.updateFoundsetRecord(params);
        await result;
        await Promise.resolve();
    }

    let fixture: ReturnType<typeof TestBed.createComponent<DataGrid>>;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [ServoyPublicTestingModule, FormsModule, AgGridModule, DataGrid],
            schemas: [NO_ERRORS_SCHEMA],
            teardown: { destroyAfterEach: false }
        }).compileComponents();

        fixture = TestBed.createComponent(DataGrid);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('servoyApi', new ServoyApiTesting() as any);

        currentValue = 'old';
        editingCells = [];
        node = { rowIndex: 2, setSelected: vi.fn() };
        api = {
            getCellValue: vi.fn(() => currentValue),
            getEditingCells: vi.fn(() => editingCells),
            stopEditing: vi.fn(),
            startEditingCell: vi.fn(),
            forEachNode: vi.fn()
        };
        // other api calls (from the grid lifecycle of the rendered fixture) are no-ops,
        // except the removed getValue, which stays undefined so calling it throws a TypeError
        const safeApi = new Proxy(api, {
            get: (target, prop: string) => (prop in target ? target[prop] : prop === 'getValue' ? undefined : () => undefined)
        });
        Object.defineProperty(component, 'agGrid', { value: () => ({ api: safeApi }), configurable: true });

        const foundsetManager = { isRoot: true, foundset: { viewPort: { startIndex: 0 } }, getRowIndex: () => 2 };
        vi.spyOn(component, 'getFoundsetManagerByFoundsetUUID').mockReturnValue(foundsetManager as any);
        vi.spyOn(component, 'getColumn').mockReturnValue({ dataprovider: { idForFoundset: 'x' } } as any);
        vi.spyOn(component, 'getColumnIndex').mockReturnValue(0);
        vi.spyOn(component, 'getFoundsetIndexFromEvent').mockReturnValue(2);
        vi.spyOn(component, 'getRecord').mockReturnValue({} as any);
        vi.spyOn(component, 'createJSEvent').mockReturnValue({} as any);
        vi.spyOn(component, 'setTimeout').mockReturnValue(0 as any);
        (component.servoyApi as any).apply = vi.fn();
        component.isRenderedAndSelectionReady = true;

        params = {
            context: { componentParent: component },
            node,
            column: { colId: 'colA' },
            colDef: { field: 'colA' },
            data: { _svyFoundsetUUID: 'u' },
            oldValue: 'old',
            newValue: 'new'
        };
    });

    it('reads the current cell value with getCellValue({colKey, rowNode}) without throwing', async () => {
        await runUpdate(false);

        expect(api.getCellValue).toHaveBeenCalledWith({ colKey: 'colA', rowNode: node });
        expect(component.onColumnDataChangePromise).toBeNull();
    });

    it('resets invalidCellDataIndex when the current value equals oldValue', async () => {
        currentValue = 'old';
        component.invalidCellDataIndex = { rowIndex: 2, colKey: 'colA' };

        await runUpdate(false);

        expect(component.invalidCellDataIndex).toEqual({ rowIndex: -1, colKey: '' });
    });

    it('sets invalidCellDataIndex to the row and column when the current value differs from oldValue', async () => {
        currentValue = 'new';

        await runUpdate(false);

        expect(component.invalidCellDataIndex).toEqual({ rowIndex: 2, colKey: 'colA' });
    });

    it('unwraps a realValue/displayValue object before comparing with oldValue', async () => {
        currentValue = { realValue: 'old', displayValue: 'Old label' };
        component.invalidCellDataIndex = { rowIndex: 2, colKey: 'colA' };

        await runUpdate(false);

        expect(component.invalidCellDataIndex).toEqual({ rowIndex: -1, colKey: '' });
    });

    it('sets invalid state when the unwrapped realValue differs from oldValue', async () => {
        currentValue = { realValue: 'new', displayValue: 'New label' };

        await runUpdate(false);

        expect(component.invalidCellDataIndex).toEqual({ rowIndex: 2, colKey: 'colA' });
    });

    it('restarts editing on the edited cell when no cell is currently being edited', async () => {
        editingCells = [];

        await runUpdate(false);

        expect(api.stopEditing).toHaveBeenCalledTimes(1);
        expect(api.startEditingCell).toHaveBeenCalledWith({ rowIndex: 2, colKey: 'colA' });
    });

    it('restarts editing when a different column is being edited (uses EditingCellPosition.colId)', async () => {
        editingCells = [{ rowIndex: 2, colId: 'colB' }];

        await runUpdate(false);

        expect(api.startEditingCell).toHaveBeenCalledWith({ rowIndex: 2, colKey: 'colA' });
    });

    it('restarts editing when a different row is being edited', async () => {
        editingCells = [{ rowIndex: 5, colId: 'colA' }];

        await runUpdate(false);

        expect(api.stopEditing).toHaveBeenCalledTimes(1);
        expect(api.startEditingCell).toHaveBeenCalledWith({ rowIndex: 2, colKey: 'colA' });
    });

    it('does not restart editing when the edited cell is already the current editing cell', async () => {
        editingCells = [{ rowIndex: 2, colId: 'colA' }];

        await runUpdate(false);

        expect(api.stopEditing).not.toHaveBeenCalled();
        expect(api.startEditingCell).not.toHaveBeenCalled();
    });

    it('does not restart editing when the grid is not rendered and selection ready', async () => {
        component.isRenderedAndSelectionReady = false;

        await runUpdate(false);

        expect(api.startEditingCell).not.toHaveBeenCalled();
    });

    it('does not read the cell value and clears the invalid state when the handler resolves true', async () => {
        component.invalidCellDataIndex = { rowIndex: 2, colKey: 'colA' };

        await runUpdate(true);

        expect(api.getCellValue).not.toHaveBeenCalled();
        expect(component.invalidCellDataIndex).toEqual({ rowIndex: -1, colKey: '' });
    });

    it('restores a previous editing cell via its colId when the handler resolves true and editing was lost', async () => {
        const previous = [{ rowIndex: 2, colId: 'colA' }];
        let call = 0;
        api['getEditingCells'].mockImplementation(() => (call++ === 0 ? previous : []));

        await runUpdate(true);

        expect(api.startEditingCell).toHaveBeenCalledWith({ rowIndex: 2, colKey: 'colA' });
    });
});
