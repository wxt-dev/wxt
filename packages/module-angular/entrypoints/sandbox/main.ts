// Sandbox pages have a `null` origin, and WXT's dev server doesn't send CORS
// headers, so in dev mode the page can't load its scripts from the dev server.
// Test this entrypoint with `wxt build`.
import { bootstrapApplication } from '@angular/platform-browser';

import { App } from '@/components/app';

bootstrapApplication(App).catch((err) => console.error(err));
