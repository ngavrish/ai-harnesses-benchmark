import { render } from '@testing-library/react';
import { Api } from '../api';
import { App } from '../App';
import { saveHouseholds, saveNav, saveSession } from '../session';
import { KEYS, saveJson } from '../store/storage';
import { FakeServer } from './fakeServer';

export function loggedIn(opts: { role?: string; screen?: string; baseCurrency?: string } = {}) {
  const server = new FakeServer().install();
  const hh = { id: 'h1', name: 'Home', baseCurrency: opts.baseCurrency ?? 'USD', role: opts.role ?? 'owner', timezone: 'UTC' };
  server.households.push(hh);
  server.role = hh.role;
  saveJson(KEYS.serverUrl, 'http://srv');
  saveSession({ token: 'tok', user: { id: 'u1', email: 'a@b.c' }, serverUrl: 'http://srv' });
  saveHouseholds('u1', [hh]);
  saveNav({ hid: 'h1', screen: opts.screen ?? 'accounts' });
  return { server, api: new Api('http://srv', 'tok') };
}

export function renderApp() {
  return render(<App />);
}
