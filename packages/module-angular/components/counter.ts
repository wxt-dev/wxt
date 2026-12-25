import { Component, computed, inject, input, signal } from '@angular/core';

import { Greeting } from './greeting';

/**
 * Uses an external template and stylesheet, an input, signals and a service, so
 * each entrypoint checks the parts of Angular the compiler has to handle.
 */
@Component({
  selector: 'app-counter',
  templateUrl: './counter.html',
  styleUrl: './counter.css',
})
export class Counter {
  readonly where = input.required<string>();

  protected readonly greeting = inject(Greeting);
  protected readonly count = signal(0);
  protected readonly doubled = computed(() => this.count() * 2);

  protected increment(): void {
    this.count.update((count) => count + 1);
  }
}
