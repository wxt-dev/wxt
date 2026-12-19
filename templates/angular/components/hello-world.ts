import { Component, input, signal } from '@angular/core';

@Component({
  selector: 'app-hello-world',
  template: `
    <h1>{{ msg() }}</h1>

    <div class="card">
      <button type="button" (click)="increment()">
        count is {{ count() }}
      </button>
      <p>
        Edit
        <code>components/hello-world.ts</code> to test HMR
      </p>
    </div>

    <p class="read-the-docs">
      Click on the WXT and Angular logos to learn more
    </p>
  `,
  styles: `
    .read-the-docs {
      color: #888;
    }
  `,
})
export class HelloWorld {
  readonly msg = input.required<string>();

  protected readonly count = signal(0);

  protected increment(): void {
    this.count.update((count) => count + 1);
  }
}
