import { Component, ElementRef, inject } from '@angular/core';

import { Counter } from './counter';

/**
 * Root component every entrypoint bootstraps. The host element's `where`
 * attribute names the entrypoint, like `<app-root where="popup">`.
 */
@Component({
  selector: 'app-root',
  imports: [Counter],
  template: `<app-counter [where]="where" />`,
})
export class App {
  // Read from the element, because `HostAttributeToken` only sees attributes
  // set in an Angular template, and a root component's host isn't in one.
  protected readonly where =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.getAttribute(
      'where',
    ) ?? 'unknown entrypoint';
}
