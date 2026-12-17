import { ChangeDetectionStrategy, Component } from '@angular/core';
import { FilterDirective } from './filter';

@Component({
    selector: 'aggrid-datagrid-radiofilter',
    template: `
      <div class="{{ !isFloating ? 'ag-filter-body-wrapper ag-simple-filter-body-wrapper' : '' }}">
        @if (!useCheckboxForFloatingFilter()) {
          <div class="ag-filter-body" #element>
            @for (item of valuelistValues; track item) {
              <label class="ag-radio-filter" id="filterRadio">
                <input type="radio" name="{{ getName() }}" [value]="getFormatedDisplayValue(item.displayValue)" (click)="onRadioClick($event, '')"/>
                <span>{{ getFormatedDisplayValue(item.displayValue) }}</span>
              </label>
            }
          </div>
        }
        @if (useCheckboxForFloatingFilter()) {
          <div class="ag-filter-body">
            <input type="checkbox" style="width: 100%; height: 100%;" (click)="onCheckboxClick()" #element/>
          </div>
        }
        @if (!suppressAndOrCondition()) {
          <div class="ag-filter-condition"><label>OR</label></div>
        }
        @if (!suppressAndOrCondition()) {
          <div class="ag-filter-body" #element1>
            @for (item of valuelistValues; track item) {
              <label class="ag-radio-filter" id="filterRadio1">
                <input type="radio" name="{{ getName('1') }}" [value]="getFormatedDisplayValue(item.displayValue)" (click)="onRadioClick($event, '1')"/>
                <span>{{ getFormatedDisplayValue(item.displayValue) }}</span>
              </label>
            }
          </div>
        }
      </div>
      @if (hasApplyButton()) {
        <div class="ag-filter-apply-panel">
          <button type="button" id="btnApplyFilter" class="ag-button ag-standard-button ag-filter-apply-panel-button" (click)="onApplyFilter()">{{ txtApplyFilter }}</button>
          <button type="button" id="btnClearFilter" class="ag-button ag-standard-button ag-filter-apply-panel-button" (click)="onClearFilter()">{{ txtClearFilter }}</button>
        </div>
      }
      `,
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class RadioFilter extends FilterDirective {

    // [GLR-7897] click order from no filter: 'Yes' (checked) first, then 'No' (unchecked)
    checkboxStateValues: string[] = ['Yes', 'No', ''];
    checkboxState: string = '';  // Toggle between 'Yes' - checked, 'No' - unchecked, and '' - indeterminate
    private _lastFilterValue: string | null = null;
    private _lastSecondFilterValue: string | null = null;

    constructor() {
      super();
      this.valuelistValues = [{displayValue: 'Yes', realValue: 1}, {displayValue: 'No', realValue: 0}];
    }

    ngAfterViewInit() {
      if(this.useCheckboxForFloatingFilter()) {
        this.updateCheckboxUI(); 
      }
    }

    onClearFilter() {
      if(this.useCheckboxForFloatingFilter()) {
        this.checkboxState = '';
        this.updateCheckboxUI();
      } else {
        for(const nativeRadio of this.elementRef()!.nativeElement.children) {
          nativeRadio.children[0].checked = false;
        }
        if(!this.suppressAndOrCondition()) {
          for(const nativeRadio of this.element1Ref()!.nativeElement.children) {
            nativeRadio.children[0].checked = false;
          }
        }
      }
      this._lastFilterValue = null;
      this._lastSecondFilterValue = null;
      this.model = '';
    }

    getFilterUIValue(): any {
      let filterUIValue = null;
      if(this.useCheckboxForFloatingFilter()) {
        filterUIValue = this.checkboxState;
      } else {
        for(const nativeRadio of this.elementRef()!.nativeElement.children) {
          if(nativeRadio.children[0].checked) {
            filterUIValue = nativeRadio.children[0].value;
            break;
          }
        }
      }

      return filterUIValue;
    }

    setFilterUIValue(value: any) {
      if(this.useCheckboxForFloatingFilter()) {
        this.checkboxState = value;
        this.updateCheckboxUI();
      } else {
        for(const nativeRadio of this.elementRef()!.nativeElement.children) {
          nativeRadio.children[0].checked = nativeRadio.children[0].value === value;
        }
      }
      this._lastFilterValue = value || null;
    }

    getSecondFilterUIValue(): any {
      let filterUIValue = null;
      for(const nativeRadio of this.element1Ref()!.nativeElement.children) {
        if(nativeRadio.children[0].checked) {
          filterUIValue = nativeRadio.children[0].value;
          break;
        }
      }
      return filterUIValue;
    }

    getName(suffix?: string): string {
      return 'radioFilterInput_' + this.params.column.getColId() + (suffix ? suffix : '');
    }

    useCheckboxForFloatingFilter(): boolean {
      // a checkbox by default, as in Servoy (SVY-20897); context.floatingFilterRadioAsCheckbox: false keeps the radio buttons
      return this.isFloating && this.params.colDef.context?.['floatingFilterRadioAsCheckbox'] !== false;
    }

    suppressAndOrCondition(): boolean {
      // the checkbox floating filter has no second condition: only its own value goes to the column filter
      return this.useCheckboxForFloatingFilter() || super.suppressAndOrCondition();
    }

    onCheckboxClick() {
      this.checkboxStateValues.indexOf(this.checkboxState);
      this.checkboxState = this.checkboxStateValues[(this.checkboxStateValues.indexOf(this.checkboxState) + 1) % this.checkboxStateValues.length];
      this.updateCheckboxUI();
      this.valueChanged();
    }

    onRadioClick(event: any, suffix: string) {
      const clickedValue = event.target.value;
      const previousValue = suffix ? this._lastSecondFilterValue : this._lastFilterValue;
      if (clickedValue === previousValue) {
        event.target.checked = false;
        if (suffix) {
          for (const nativeRadio of this.element1Ref()!.nativeElement.children) {
            nativeRadio.children[0].checked = false;
          }
          this._lastSecondFilterValue = null;
        } else {
          for (const nativeRadio of this.elementRef()!.nativeElement.children) {
            nativeRadio.children[0].checked = false;
          }
          this._lastFilterValue = null;
        }
      } else {
        if (suffix) {
          this._lastSecondFilterValue = clickedValue;
        } else {
          this._lastFilterValue = clickedValue;
        }
      }

      this.valueChanged();
    }

    updateCheckboxUI() {
        const elementRef = this.elementRef()!;
      if (this.checkboxState === 'No') {
        elementRef.nativeElement.indeterminate = false;
        elementRef.nativeElement.checked = false;
      } else if (this.checkboxState === 'Yes') {
        elementRef.nativeElement.indeterminate = false;
        elementRef.nativeElement.checked = true;
      } else {
        elementRef.nativeElement.indeterminate = true;
      }
    }
}
