import { Injectable, signal } from '@angular/core';

/** A root service, to check dependency injection works in every entrypoint. */
@Injectable({ providedIn: 'root' })
export class Greeting {
  readonly message = signal('Angular works');
}
