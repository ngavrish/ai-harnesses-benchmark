import { useState, type FormEvent, type ReactNode } from 'react';
import { normalizeBase, request } from '../core/api';
import { storage } from '../core/storage';
import type { Session } from '../core/types';
import { FormError, useRunner } from '../ui';

interface AuthResponse {
  user: { id: string; email: string };
  token: string;
}

export function Login({ onLogin }: { onLogin: (s: Session) => void }): ReactNode {
  const [serverUrl, setServerUrl] = useState(() => storage.getServerUrl() ?? '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { error, setError, run } = useRunner();

  const submit = (kind: 'login' | 'register') => {
    const base = normalizeBase(serverUrl);
    if (!/^https?:\/\/.+/i.test(base)) {
      setError('VALIDATION: server URL must start with http:// or https://');
      return;
    }
    storage.setServerUrl(base);
    void run(async () => {
      const res = await request<AuthResponse>({ base, token: null }, 'POST', `/api/auth/${kind}`, {
        email: email.trim(),
        password,
      });
      onLogin({ serverUrl: base, token: res.token, email: res.user.email, userId: res.user.id });
    });
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit('login');
  };

  return (
    <section>
      <h1>Family Budget</h1>
      <form className="form" onSubmit={onSubmit}>
        <input
          data-testid="server-url"
          placeholder="http://127.0.0.1:8080"
          value={serverUrl}
          onChange={(e) => setServerUrl(e.target.value)}
        />
        <input data-testid="auth-email" placeholder="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input
          data-testid="auth-password"
          type="password"
          placeholder="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <button data-testid="auth-login" type="submit">
          Log in
        </button>
        <button data-testid="auth-register" type="button" onClick={() => submit('register')}>
          Register
        </button>
      </form>
      <FormError error={error} />
    </section>
  );
}
