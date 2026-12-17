import { TestBed, ComponentFixture } from '@angular/core/testing';
import { ServoyPublicTestingModule } from '@servoy/public';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { RadioFilter } from './radiofilter';

function floatingParams(): any {
    return {
        filterParams: {
            context: { componentParent: {
                agGridOptions: { localeText: {} },
                getValuelistForFilter: (): any => null,
                getColumnFormat: (): any => null,
                setTimeout: (fn: () => void) => fn()
            } },
            column: { getColId: () => 'flag_active' },
            colDef: { field: 'flag_active', context: {} },
            buttons: []
        },
        column: { getColId: () => 'flag_active' },
        parentFilterInstance: vi.fn()
    };
}

describe('RadioFilter checkbox floating filter (GLR-7897)', () => {
    let fixture: ComponentFixture<RadioFilter>;
    let checkbox: HTMLInputElement;

    beforeEach(() => {
        TestBed.configureTestingModule({ imports: [ServoyPublicTestingModule] });
        fixture = TestBed.createComponent(RadioFilter);
        fixture.componentInstance.agInit(floatingParams());
        fixture.detectChanges();
        vi.spyOn(fixture.componentInstance, 'valueChanged').mockImplementation(() => {});
        checkbox = fixture.nativeElement.querySelector('input[type=checkbox]');
    });

    it('starts without a filter', () => {
        expect(fixture.componentInstance.getFilterUIValue()).toBe('');
        expect(checkbox.indeterminate).toBe(true);
    });

    it('filters on Yes at the first click, on No at the second and clears at the third', () => {
        // what the user sees: indeterminate, or else checked / unchecked
        const states: [unknown, string][] = [];
        for (let i = 0; i < 3; i++) {
            checkbox.click();
            states.push([fixture.componentInstance.getFilterUIValue(), checkbox.indeterminate ? 'indeterminate' : checkbox.checked ? 'checked' : 'unchecked']);
        }

        expect(states).toEqual([['Yes', 'checked'], ['No', 'unchecked'], ['', 'indeterminate']]);
        expect(fixture.componentInstance.valueChanged).toHaveBeenCalledTimes(3);
    });
});
