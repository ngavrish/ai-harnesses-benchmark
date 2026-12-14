import type { APIRequestContext, APIResponse } from '@playwright/test';

/**
 * Извлекает CSRF-токен из скрытого поля HTML-страницы.
 * @param html - HTML страницы с полем __RequestVerificationToken.
 * @returns Непустое значение токена; при отсутствии поля выбрасывает ошибку.
 */
export function extractVerificationToken(html: string): string {
  const input = html.match(
    /<input\b(?=[^>]*\bname=["']__RequestVerificationToken["'])[^>]*>/i,
  )?.[0];
  const token = input?.match(/\bvalue=(["'])(.*?)\1/i)?.[2];
  if (!token) throw new Error('Login page did not contain a request verification token');
  return token;
}

/** Получает CSRF-токен и отправляет POST в одном контексте cookies, скрывая данные в ошибках. */
export class AntiforgeryApiClient {
  /**
   * Создаёт клиент для запросов с CSRF-защитой.
   * @param request - Общий HTTP-контекст Playwright.
   * @param origin - Базовый адрес приложения.
   */
  constructor(
    private readonly request: APIRequestContext,
    private readonly origin: string,
  ) {}

  /**
   * Загружает страницу с CSRF-токеном и отправляет защищённый POST.
   * @param path - Путь целевого API.
   * @param data - Тело POST-запроса.
   * @param bootstrapPath - Путь страницы, выдающей токен и cookies.
   * @param failureMessage - Безопасное сообщение об ошибке без токенов и учётных данных.
   * @returns HTTP-ответ POST-запроса.
   */
  async post(
    path: string,
    data: unknown,
    bootstrapPath: string,
    failureMessage: string,
  ): Promise<APIResponse> {
    try {
      const referer = new URL(bootstrapPath, this.origin).href;
      const bootstrap = await this.request.get(referer);
      if (!bootstrap.ok()) throw new Error('Bootstrap failed');
      const token = extractVerificationToken(await bootstrap.text());
      return await this.request.post(new URL(path, this.origin).href, {
        headers: { 'x-xsrf-token': token, referer },
        data,
      });
    } catch {
      throw new Error(failureMessage);
    }
  }
}
