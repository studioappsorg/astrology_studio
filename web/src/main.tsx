/**
 * AstrologyStudio ·
 * web/src/main.tsx
 *
 * The web app's entry point:
 *
 * applies the saved theme, sets up the installed app (service worker), then starts the app.
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

import { render } from 'preact';
import { App } from './app';
import { startTheme } from './theme';
import { startPwa } from './pwa';

startTheme();
startPwa();
render(<App />, document.getElementById('app')!);
