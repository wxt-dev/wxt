import { Component } from '@angular/core';

import angularLogo from '@/assets/angular.svg';
import { HelloWorld } from '@/components/hello-world';

@Component({
  selector: 'app-root',
  imports: [HelloWorld],
  template: `
    <div>
      <a href="https://wxt.dev" target="_blank">
        <img src="/wxt.svg" class="logo" alt="WXT logo" />
      </a>
      <a href="https://angular.dev" target="_blank">
        <img [src]="angularLogo" class="logo angular" alt="Angular logo" />
      </a>
    </div>
    <app-hello-world msg="WXT + Angular" />
  `,
  styles: `
    .logo {
      height: 6em;
      padding: 1.5em;
      will-change: filter;
      transition: filter 300ms;
    }
    .logo:hover {
      filter: drop-shadow(0 0 2em #54bc4ae0);
    }
    .logo.angular:hover {
      filter: drop-shadow(0 0 2em #e40035aa);
    }
  `,
})
export class App {
  protected readonly angularLogo = angularLogo;
}
