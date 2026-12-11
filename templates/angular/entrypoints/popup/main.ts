import { provideBrowserGlobalErrorListeners } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';

import './style.css';
import { App } from './app';

bootstrapApplication(App, {
  providers: [provideBrowserGlobalErrorListeners()],
}).catch((err) => console.error(err));
