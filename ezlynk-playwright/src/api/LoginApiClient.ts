import type { APIRequestContext, APIResponse } from '@playwright/test';
import { z } from 'zod';

export const LoginApiError = z.object({
  message: z.string(),
  error: z.string(),
  fieldRef: z.string(),
  localizedDescription: z.string().nullable(),
});

export type LoginCredentials = {
  email: string;
  password: string;
};

export { extractVerificationToken } from './AntiforgeryApiClient.js';
import { AntiforgeryApiClient } from './AntiforgeryApiClient.js';

/** Использует единый контекст Playwright для передачи cookies страницы входа в POST-запрос. */
export class LoginApiClient {
  readonly loginPageUrl: string;
  readonly endpointUrl: string;

  /**
   * Создаёт клиент входа и вычисляет адреса страницы и API.
   * @param request - HTTP-контекст Playwright с общими cookies.
   * @param webBaseUrl - Базовый адрес веб-приложения.
   */
  constructor(
    private readonly request: APIRequestContext,
    webBaseUrl: string,
  ) {
    this.loginPageUrl = new URL('/account/login', webBaseUrl).toString();
    this.endpointUrl = new URL('/api/account/login', webBaseUrl).toString();
  }

  /**
   * Отправляет email и пароль через API входа с CSRF-защитой.
   * @param credentials - Учётные данные для входа.
   * @param credentials.email - Адрес электронной почты.
   * @param credentials.password - Пароль учётной записи.
   * @returns HTTP-ответ API входа.
   */
  async submit({ email, password }: LoginCredentials): Promise<APIResponse> {
    return new AntiforgeryApiClient(this.request, this.loginPageUrl).post(
      '/api/account/login',
      { email, password, applicationMode: null },
      '/account/login',
      'Login API request failed',
    );
  }
}
