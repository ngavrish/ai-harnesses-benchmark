import type { APIRequestContext, APIResponse } from '@playwright/test';
import { z } from 'zod';
import { AntiforgeryApiClient } from './AntiforgeryApiClient.js';

/** Отправляет запросы учётной записи по маршрутам и контрактам клиента QA. */
export class AccountApiClient {
  /**
   * Создаёт клиент учётных записей с общим HTTP-контекстом.
   * @param request - Контекст Playwright, сохраняющий cookies между запросами.
   * @param origin - Базовый адрес проверяемого приложения.
   */
  constructor(
    private readonly request: APIRequestContext,
    readonly origin: string,
  ) {}

  /**
   * Отправляет POST с CSRF-токеном страницы регистрации.
   * @param path - Путь API относительно адреса приложения.
   * @param data - Тело запроса.
   * @returns HTTP-ответ сервера без преобразования тела.
   */
  private async post(path: string, data: unknown): Promise<APIResponse> {
    return new AntiforgeryApiClient(this.request, this.origin).post(
      path,
      data,
      '/account/signUp',
      'Account API request failed',
    );
  }

  /**
   * Проверяет адрес и получателя ссылки, затем подтверждает email через API.
   * @param url - Ссылка подтверждения из письма тестовой учётной записи.
   * @param expectedEmail - Ожидаемый адрес получателя.
   * @returns HTTP-ответ на подтверждение учётной записи.
   */
  async confirmEmail(url: string, expectedEmail: string): Promise<APIResponse> {
    const target = new URL(url, this.origin);
    if (
      target.origin !== new URL(this.origin).origin ||
      target.pathname.toLowerCase() !== '/account/confirmemail'
    ) {
      throw new Error('Confirmation link does not target the configured QA origin');
    }
    const token = target.searchParams.get('token');
    if (!token || target.searchParams.has('inviteIniciatorEntityId'))
      throw new Error('Expected an ordinary case-owned confirmation link');
    try {
      const info = await this.request.get(new URL('/api/account/confirm', this.origin).href, {
        params: { token },
        maxRedirects: 0,
      });
      if (!info.ok()) throw new Error('Confirmation lookup failed');
      const data = z
        .object({
          token: z.string(),
          email: z.string(),
          role: z.object({ alias: z.unknown() }).passthrough(),
          isUserConfirmed: z.boolean(),
        })
        .parse(await info.json());
      if (data.email.toLowerCase() !== expectedEmail.toLowerCase())
        throw new Error('Confirmation recipient mismatch');
      return await this.post('/api/account/confirm', {
        accountInfo: null,
        email: data.email,
        role: data.role,
        token: data.token,
        password: null,
        confirmPassword: null,
        isUserConfirmed: data.isUserConfirmed,
      });
    } catch {
      throw new Error('Account confirmation request failed');
    }
  }

  /**
   * Отправляет данные для регистрации учётной записи.
   * @param email - Регистрируемый адрес электронной почты.
   * @param password - Пароль новой учётной записи.
   * @param confirmPassword - Подтверждение пароля; по умолчанию совпадает с password.
   * @returns HTTP-ответ API регистрации.
   */
  register(email: string, password: string, confirmPassword = password) {
    return this.post('/api/account/signUp', { email, password, confirmPassword });
  }

  /**
   * Запрашивает повторную отправку письма подтверждения.
   * @param email - Адрес получателя письма.
   * @returns HTTP-ответ API повторной отправки.
   */
  resend(email: string) {
    return this.post('/api/account/signUp/resendLink', { value: email });
  }

  /**
   * Проверяет пароль перед защищённой операцией с учётной записью.
   * @param password - Пароль текущей учётной записи.
   * @returns HTTP-ответ API проверки пароля.
   */
  verifyPassword(password: string) {
    return this.post('/api/web-application/operation/verify-password', { value: password });
  }

  /**
   * Запрашивает удаление текущей авторизованной учётной записи.
   * @returns HTTP-ответ API удаления.
   */
  deleteUser() {
    return this.post('/api/web-application/operation/delete-user', null);
  }
}
