import { enableProdMode } from '@angular/core';
import { platformBrowser } from '@angular/platform-browser';
import { initOpenTelemetry } from '@fxn/common';
import { AG_GRID_MODULES } from '@fxn/grid';
import { ModuleRegistry, provideGlobalGridOptions } from 'ag-grid-community';
import { AppModule } from './app/app.module';
import { environment } from './environments/environment';

if (environment.production) {
  enableProdMode();
}

// Register needed community features for AG Grid
ModuleRegistry.registerModules(AG_GRID_MODULES);
provideGlobalGridOptions({ theme: 'legacy' });

if (window?.fluxnovaConfig?.otel?.enabled) initOpenTelemetry(window?.fluxnovaConfig?.otel);

// xslt-polyfill compiles its Wasm engine asynchronously, but its XSLTProcessor API is synchronous.
// xsltPolyfillReady only exists when the polyfill replaced the native XSLTProcessor.
const xsltReady: Promise<unknown> = (window as any).xsltPolyfillReady?.() ?? Promise.resolve();

xsltReady
  .catch((err) => console.error('XSLT polyfill failed to load', err))
  .then(() => platformBrowser().bootstrapModule(AppModule))
  .catch((err) => console.error('Error bootstrapping the AppModule', err));
