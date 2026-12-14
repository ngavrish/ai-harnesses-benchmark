import { FormEvent, useState } from 'react';
import { Api, normalizeBaseUrl } from '../api';
import { Session } from '../session';
import { KEYS, loadJson, saveJson } from '../store/storage';
import { FormError, useAction } from '../ui';

export function LoginScreen({ onLogin }: { onLogin: (s: Session) => void }) {
  const [url, setUrl] = useState(() => loadJson<string>(KEYS.serverUrl, 'http://127.0.0.1:8080'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { run, error } = useAction();

  const submit = (kind: 'login' | 'register') =>
    run(async () => {
      const serverUrl = normalizeBaseUrl(url);
      saveJson(KEYS.serverUrl, url);
      const api = new Api(serverUrl);
      const res = await api.post<{ user: { id: string; email: string }; token: string }>(`/api/auth/${kind}`, { email, password });
      onLogin({ token: res.token, user: res.user, serverUrl });
    });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit('login');
  };

  return (
    <div className="app">
      <h1>Family Budget</h1>
      <form onSubmit={onSubmit}>
        <label>
          Server <input data-testid="server-url" value={url} onChange={(e) => setUrl(e.target.value)} />
        </label>
        <label>
          Email <input data-testid="auth-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          Password <input data-testid="auth-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <button data-testid="auth-login" type="submit">
          Log in
        </button>
        <button data-testid="auth-register" type="button" onClick={() => void submit('register')}>
          Register
        </button>
      </form>
      <FormError error={error} />
    </div>
  );
}
