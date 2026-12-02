import {
  Component,
  Prop,
  h,
  VNode,
  State,
  Listen,
  Event as StencilEvent,
  EventEmitter,
  Method,
  Watch,
  Host,
} from '@stencil/core';
import '../../utils/closestPolifill';
import { UUID } from '../../utils/consts';
import { getItemLabel, getItemValue } from '../../utils/item.helpers';
import {
  DropdownListFilter,
  filterDropdownItems,
} from '../list/revo-list.filter';
import { ArrowRenderer } from './arrow';

export type DropdownCreateElement = typeof h;
export type DropdownTemplate = (
  createElement: DropdownCreateElement,
  item: any,
) => ReturnType<DropdownCreateElement>;

@Component({
  tag: 'revo-dropdown',
  styleUrl: 'revo-dropdown.style.scss',
})
export class RevoDropdown {
  private element: Element;
  private dropdown: HTMLElement;
  private dropdownInner: HTMLElement;
  private dropdownInput: HTMLInputElement;
  private autocompleteInput: HTMLInputElement;
  private revoList: HTMLRevoListElement;
  private uuid: string = '';
  private currentSource?: any[];
  private isClosing = false;
  private isInternalFilterChange = false;

  @State() currentItem: any = null;
  @State() isVisible = false;

  // --------------------------------------------------------------------------
  //
  //  Props
  //
  // --------------------------------------------------------------------------
  /**
   * Define object mapping for labels
   */
  @Prop() dataLabel: string;
  /**
   * Selected value
   */
  @Prop({ mutable: true }) value: any;
  /**
   * Filter value
   */
  @Prop({ mutable: true }) currentFilter: any;

  /**
   * Define object mapping for id/value
   */
  @Prop() dataId: string;
  /**
   * Should dropdown autoclose on changeValue
   */
  @Prop() autoClose: boolean = true;

  /**
   * Define object mapping for id/value
   */
  @Prop() source: any[] = [];

  /**
   * Placeholder text
   */
  @Prop() placeholder: string = 'Select';
  /**
   * Where to append element
   */
  @Prop() appendTo: 'body' | 'current' | string = 'body';
  /**
   * Filter criteria
   */
  @Prop() filter: 'contains' | 'start';

  @Prop() maxHeight: number;

  @Prop() hasFilter: boolean = true;

  @Prop() autocomplete: boolean = false;
  /**
   * Animate dropdown open transition
   */
  @Prop() animation: boolean = true;
  @Prop() autoFocus: boolean = false;

  /**
   * Define your own vnode template
   * @example
   * <revo-dropdown template={(createElement, item) => createElement('span', null, item.label)} />
   */
  @Prop() template?: DropdownTemplate;
  /**
   * Define a vnode template for the selected value.
   * The option `template` remains list-only for backward compatibility.
   * @example
   * <revo-dropdown selectedTemplate={(createElement, item) => createElement('span', null, item.label)} />
   */
  @Prop() selectedTemplate?: DropdownTemplate;

  // --------------------------------------------------------------------------
  //
  //  Events
  //
  // --------------------------------------------------------------------------
  /**
   * When value changed
   */
  @StencilEvent({ eventName: 'changed' }) changeValue: EventEmitter<{
    val: any;
    originalEvent?: globalThis.Event;
  }>;
  /**
   * Before element close, can be prevented
   */
  @StencilEvent() close: EventEmitter;

  /**
   * Before element open, can be prevented
   */
  @StencilEvent() open: EventEmitter;

  // --------------------------------------------------------------------------
  //
  //  Methods
  //
  // --------------------------------------------------------------------------

  /**
   * Close dropdown
   */
  @Method() async doClose(isDisconnected = false): Promise<void> {
    if (!isDisconnected) {
      const event = this.close.emit();
      if (event.defaultPrevented) {
        return;
      }
    }
    this.isClosing = true;
    this.isVisible = false;
  }
  /**
   * Open dropdown
   */
  @Method() async doOpen(): Promise<void> {
    const event = this.open.emit();
    if (event.defaultPrevented) {
      return;
    }
    this.isClosing = false;
    this.currentSource = this.currentSource || this.source;
    this.isVisible = true;
  }

  /**
   * Change value
   */
  @Method() async doChange(
    val: any,
    originalEvent?: globalThis.Event,
  ): Promise<void> {
    this.value = getItemValue(val, this.dataId);
    this.changeValue.emit({ val: this.value, originalEvent });
    if (this.autocompleteInput) {
      this.autocompleteInput.value = String(getItemLabel(val, this.dataLabel));
    }
    if (this.autoClose && this.isVisible) {
      this.doClose();
    }
  }

  // --------------------------------------------------------------------------
  //
  //  Internal
  //
  // --------------------------------------------------------------------------

  /** Action finished */
  @Listen('mousedown', { target: 'document' })
  onMouseUp(e: MouseEvent): void {
    if (this.isVisible && !e.defaultPrevented) {
      const isOutside = !(e.target as HTMLElement | null)?.closest(
        `[${UUID}="${this.uuid}"]`,
      );
      if (isOutside) {
        this.doClose();
      }
    }
  }

  @Listen('keydown', { target: 'document' }) onKey(e: KeyboardEvent) {
    if (!this.isVisible) {
      return;
    }
    switch (e.code) {
      case 'Escape':
        e.preventDefault();
        this.doClose();
        break;
    }
  }

  @Watch('value') onValueChanged(newVal: any) {
    this.setCurrentItem(newVal);
  }

  @Watch('source') onSourceChanged() {
    this.setCurrentItem(this.value);
    this.refreshFilteredSource(this.currentFilter);
  }

  @Watch('currentFilter') onCurrentFilterChanged(newValue: any) {
    if (!this.isInternalFilterChange) {
      this.refreshFilteredSource(newValue);
    }
  }

  componentWillLoad() {
    this.setCurrentItem(this.value);
    this.refreshFilteredSource(this.currentFilter);
  }

  componentShouldUpdate(_newValue: any, _oldValue: any, propName: string) {
    return !(propName === 'currentFilter' && this.isInternalFilterChange);
  }

  connectedCallback() {
    this.uuid = `${this.uuidv4(new Date().getTime())}-rvdropdown`;
    if (typeof this.value !== 'undefined') {
      this.setCurrentItem(this.value);
    }
  }

  disconnectedCallback() {
    this.doClose(true);
  }

  componentDidRender() {
    if (this.dropdown) {
      if (this.appendTo === 'body') {
        document.body.appendChild(this.dropdown);
      } else if (
        this.appendTo !== 'current' &&
        typeof this.appendTo === 'string'
      ) {
        const el: HTMLElement = document.querySelector(this.appendTo);
        if (el instanceof HTMLElement) {
          el.appendChild(this.dropdown);
        }
      }
    }
    if (this.isVisible) {
      this.updateStyles();
    }
    if (this.dropdownInput) {
      this.dropdownInput.focus();
    }
    if (this.autoFocus) {
      if (this.autocomplete) {
        setTimeout(() => this.autocompleteInput?.focus(), 0);
      }
    }
  }

  private onInputKeyDown(e: KeyboardEvent) {
    // Keep printable input in the filter/autocomplete control. In particular,
    // Space must not reach document-level keyboard handlers such as RevoGrid's
    // pending edit input buffer. Do not prevent the browser's text insertion.
    if (e.key.length === 1) {
      e.stopPropagation();
    }

    if (!this.isVisible) {
      switch (e.code) {
        case 'ArrowUp':
        case 'ArrowDown':
          e.preventDefault();
          this.showAutoComplete();
          break;
      }
      return;
    }

    switch (e.code) {
      case 'ArrowUp':
        e.preventDefault();
        e.stopPropagation();
        this.revoList?.moveSelection(-1);
        break;
      case 'ArrowDown':
        e.preventDefault();
        e.stopPropagation();
        this.revoList?.moveSelection(1);
        break;
      case 'Tab':
      case 'Enter':
        e.preventDefault();
        e.stopPropagation();
        this.revoList?.selectCurrent(e);
        break;
    }
  }

  private renderDropdown() {
    return (
      <div
        class={{
          'revo-dropdown-list': true,
          animated: this.animation,
          'no-animation': !this.animation,
        }}
        ref={(e) => (this.dropdown = e)}
      >
        <div
          {...{ [UUID]: this.uuid }}
          class="dropdown-inner"
          ref={(e) => (this.dropdownInner = e)}
        >
          {this.hasFilter && !this.autocomplete ? (
            <DropdownListFilter
              ref={(e) => (this.dropdownInput = e)}
              source={this.source}
              filter={this.filter}
              dataLabel={this.dataLabel}
              value={this.currentFilter || ''}
              filterValue={this.currentFilter || ''}
              onKeyDown={(e) => this.onInputKeyDown(e)}
              onFilterChange={(e) => this.onFilterChange(e)}
            />
          ) : undefined}
          <revo-list
            ref={(e) => (this.revoList = e)}
            isFocused={true}
            selectedIndex={this.getValueIndex(this.value)}
            sourceItems={this.currentSource || this.source}
            onChanged={(e) => this.doChange(e.detail.item, e.detail.e)}
            template={(item) =>
              this.template
                ? this.template(h, item)
                : getItemLabel(item, this.dataLabel)
            }
          />
        </div>
      </div>
    );
  }

  renderSelect() {
    if (this.currentItem && this.selectedTemplate) {
      return (
        <div class="selected-value">
          {this.selectedTemplate(h, this.currentItem)}
        </div>
      );
    }
    const val =
      (this.currentItem && getItemLabel(this.currentItem, this.dataLabel)) ||
      '';
    return <input type="text" disabled class="filter-box" value={val} />;
  }

  renderAutocomplete() {
    const val = this.currentItem
      ? getItemLabel(this.currentItem, this.dataLabel)
      : '';
    return (
      <DropdownListFilter
        ref={(e) => (this.autocompleteInput = e)}
        autocomplete="true"
        source={this.source}
        filter={this.filter}
        dataLabel={this.dataLabel}
        value={val}
        filterValue={this.currentFilter}
        onKeyDown={(e) => this.onInputKeyDown(e)}
        onInput={() => this.showAutoComplete()}
        onFocus={() => this.showAutoComplete()}
        onClick={() => this.showAutoComplete()}
        onFilterChange={(e) => this.onFilterChange(e)}
      />
    );
  }

  render() {
    let list: VNode;
    if (this.isVisible) {
      list = this.renderDropdown();
    }
    const props = {
      [UUID]: this.uuid,
      class: {
        active: this.isVisible,
        shrink:
          this.isVisible ||
          !!this.currentItem ||
          !!this.autocompleteInput?.value,
      },
      ref: (e) => (this.element = e),
      onClick: (e) => this.selectClick(e),
    };
    if (this.autocomplete) {
      props['autocomplete'] = true;
    }
    return (
      <Host {...props}>
        <label>{this.placeholder}</label>
        <div class="rv-dr-root">
          {this.autocomplete ? this.renderAutocomplete() : this.renderSelect()}
          <span class="actions">
            <ArrowRenderer />
          </span>
          <fieldset>
            <legend>
              <span>{this.placeholder}</span>
            </legend>
          </fieldset>
        </div>
        {list}
      </Host>
    );
  }

  private showAutoComplete() {
    this.currentSource = this.currentSource || this.source;
    if (!this.isVisible && !this.isClosing) {
      this.isVisible = true;
    }
    this.isClosing = false;
  }

  private onFilterChange(e: { value?: string; items: any[] }) {
    this.currentSource = e.items;
    this.revoList?.refresh(this.currentSource);

    this.isInternalFilterChange = true;
    try {
      this.currentFilter = e.value;
    } finally {
      this.isInternalFilterChange = false;
    }
  }

  private refreshFilteredSource(value?: string) {
    this.currentSource = filterDropdownItems(
      this.source,
      value,
      this.dataLabel,
      this.filter,
    );
    this.revoList?.refresh(this.currentSource);
  }

  private getValueIndex(newVal: any) {
    let i = 0;
    for (let index in this.source) {
      const item = this.source[index];
      if (newVal == getItemValue(item, this.dataId)) {
        return i;
      }
      i++;
    }
    return -1;
  }

  private getValue(newVal: any) {
    for (let index in this.source) {
      const item = this.source[index];
      if (newVal == getItemValue(item, this.dataId)) {
        return item;
      }
    }
    return null;
  }

  private setCurrentItem(value: any) {
    this.currentItem = this.getValue(value);
  }

  private selectClick(e: globalThis.Event) {
    if (e.defaultPrevented) {
      return;
    }
    if (this.isVisible) {
      this.doClose();
    } else {
      this.doOpen();
    }
  }

  private updateStyles() {
    if (!this.dropdown) {
      return;
    }
    this.syncThemeVariables();
    const { top, left, height } = this.element.getBoundingClientRect();
    const visibleRect = this.clientRectangle();
    let currentTop = top + height + visibleRect.top;

    const style: {
      top?: string;
      maxHeight?: number;
      maxWidth?: string;
      left?: string;
      opacity?: number;
      display: string;
    } = {
      opacity: 1,
      display: 'block',
    };

    // top
    if (currentTop > visibleRect.centerY) {
      style.top = `${currentTop - height}px`;
      style.maxHeight = currentTop - height - visibleRect.top - 50;
      this.dropdown.classList.add('top');

      // bottom
    } else {
      style.top = `${currentTop}px`;
      style.maxHeight = visibleRect.bottom - currentTop - 50;
      this.dropdown.classList.remove('top');
    }

    // left
    let currentLeft = left + visibleRect.left;
    const rightSpace =
      visibleRect.right - (currentLeft + this.dropdown.clientWidth);
    if (rightSpace < 0) {
      currentLeft += rightSpace;
    }
    style.left = `${currentLeft}px`;
    this.dropdownInner.style.maxHeight = `${Math.min(style.maxHeight, this.maxHeight || style.maxHeight)}px`;
    this.dropdownInner.style.maxWidth = style.maxWidth;

    for (let s in style) {
      this.dropdown.style[s] = style[s];
    }
  }

  private syncThemeVariables() {
    if (!this.element || !this.dropdown) {
      return;
    }

    const style = getComputedStyle(this.element);
    const cssVar = (name: string) => style.getPropertyValue(name).trim();
    const setDropdownVar = (name: string, ...fallbacks: string[]) => {
      const value = cssVar(name) || fallbacks.map(cssVar).find(Boolean);
      if (value) {
        this.dropdown.style.setProperty(name, value);
      }
    };

    setDropdownVar('--rv-dropdown-bg', '--revo-grid-background');
    setDropdownVar('--rv-dropdown-color', '--revo-grid-text');
    setDropdownVar(
      '--rv-dropdown-border',
      '--revo-grid-cell-border',
      '--revo-grid-border',
    );
    setDropdownVar(
      '--rv-dropdown-input-bg',
      '--revo-grid-filter-panel-input-bg',
      '--revo-grid-background',
    );
    setDropdownVar(
      '--rv-dropdown-hover',
      '--revo-grid-row-hover',
      '--revo-grid-focused-bg',
    );
  }

  private clientRectangle() {
    const rect = {
      top:
        window.pageYOffset ||
        document.documentElement.scrollTop ||
        document.body.scrollTop,
      bottom: 0,
      centerY: 0,
      height: document.body.clientHeight,
      left:
        window.pageXOffset ||
        document.documentElement.scrollLeft ||
        document.body.scrollLeft,
      right: 0,
      width: document.body.clientWidth,
      centerX: 0,
    };
    rect.bottom = rect.top + rect.height;
    rect.right = rect.left + rect.width;
    rect.centerY = rect.top + rect.height / 2;
    rect.centerX = rect.left + rect.width / 2;
    return rect;
  }

  private uuidv4(stamp: number) {
    return `${stamp}-xx-y`.replace(/[xy]/g, (c) => {
      var r = (Math.random() * 16) | 0,
        v = c == 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }
}
