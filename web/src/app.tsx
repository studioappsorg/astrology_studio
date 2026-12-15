/**
 * AstrologyStudio ·
 * web/src/app.tsx
 *
 * Top level:
 *
 * asks the server whether this install needs setting up and who is logged in, then shows the setup
 * screen, the login screen, or the app.
 *
 * Copyright (c) 2026 Gavin Melhuish
 * MIT License; see LICENSE in the project root.
 * SPDX-License-Identifier: MIT
 */

import { useCallback, useEffect, useState } from 'preact/hooks';
import { api, onSessionEnded, setCsrfToken, type AuthStatus, type Session } from './api';
import { Login } from './pages/Login';
import { forgetRemembered, loadRemembered } from './prefs';
import { applyLook, currentLook } from './look';
import { Setup } from './pages/Setup';
import { Shell } from './pages/Shell';
import { navigate } from './router';
import { SessionContext } from './session';
import { describe, Notice } from './ui';
import { AppearanceProvider } from './appearance';
import { ViewProvider } from './view';
import { setHosted, setOwner, setSignupHere } from './hosted';
import { resetCharts } from './frame/store';
import { resetViews } from './views';
import { resetDefaults } from './defaults';
import { resetBranding } from './branding';

type State =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'setup' }
  | { kind: 'login'; registrationOpen: boolean; passwordReset: boolean }
  | { kind: 'app'; session: Session };

export function App() {
  const [state, setState] = useState<State>({ kind: 'loading' });

  /** The account's details changed (name, key...); same person, same choices. */
  const updated = useCallback((session: Session) => {
    setCsrfToken(session.csrf_token);
    setOwner(session.user.is_owner);
    setState({ kind: 'app', session });
  }, []);

  /** Someone has just logged in: bring their remembered choices before showing the app. */
  const signedIn = useCallback((session: Session) => {
    setCsrfToken(session.csrf_token);
    setOwner(session.user.is_owner);
    void loadRemembered().then(() => { applyLook(currentLook()); setState({ kind: 'app', session }); });
  }, []);

  const signedOut = useCallback(() => {
    void forgetRemembered();
    applyLook(null);
    resetCharts();
    resetViews();
    resetDefaults();
    resetBranding();
    setCsrfToken(null);
    // Ask again whether new accounts are allowed; the owner may have changed it.
    api<AuthStatus>('/auth/status')
      .then((status) => { setHosted(status.hosted ?? false); setSignupHere(status.signup_flow === 'here'); setState({ kind: 'login', registrationOpen: status.signup_available ?? status.registration_open, passwordReset: !!status.password_reset }); })
      .catch(() => setState({ kind: 'login', registrationOpen: false, passwordReset: false }));
  }, []);

  useEffect(() => {
    onSessionEnded(signedOut);
    api<AuthStatus>('/auth/status')
      .then((status) => {
        setHosted(status.hosted ?? false); setSignupHere(status.signup_flow === 'here');
        if (status.setup_required) setState({ kind: 'setup' });
        // An emailed link opens its page even in a browser that's logged in (an owner finishing
        // "I don't have a key", say).
        else if (['/auth/verify', '/auth/set-password'].includes(location.pathname) && location.search) {
          setState({ kind: 'login', registrationOpen: status.signup_available ?? status.registration_open, passwordReset: !!status.password_reset });
        } else if (status.user) signedIn(status.user);
        else setState({ kind: 'login', registrationOpen: status.signup_available ?? status.registration_open, passwordReset: !!status.password_reset });
      })
      .catch((error: unknown) => setState({ kind: 'error', message: describe(error) }));
  }, [signedIn, signedOut]);

  switch (state.kind) {
    case 'loading':
      return null;
    case 'error':
      return (
        <main class="auth">
          <Notice tone="error">{state.message}</Notice>
        </main>
      );
    case 'setup':
      // Straight into getting started: connect ephemeralREST and add a key.
      return <Setup onDone={(session) => { navigate('/start', { replace: true }); signedIn(session); }} />;
    case 'login':
      return <Login onDone={signedIn} registrationOpen={state.registrationOpen} passwordReset={state.passwordReset} />;
    case 'app': {
      const signOut = async () => {
        await forgetRemembered();
        await api('/auth/logout', 'POST').catch(() => undefined);
        signedOut();
      };
      return (
        <SessionContext.Provider value={{ session: state.session, signOut, updateUser: updated }}>
          <ViewProvider>
            <AppearanceProvider>
              <Shell />
            </AppearanceProvider>
          </ViewProvider>
        </SessionContext.Provider>
      );
    }
  }
}
