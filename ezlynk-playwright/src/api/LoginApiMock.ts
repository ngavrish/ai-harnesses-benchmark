import type { Page, Request } from '@playwright/test';

/**
 * Перехватывает запросы входа и возвращает заданный HTTP-ответ.
 * @param page - Страница Playwright, на которой устанавливается перехват.
 * @param status - HTTP-статус подставляемого ответа.
 * @param body - Значение, сериализуемое в JSON-тело ответа.
 * @param serverVersion - Значение заголовка x-server-version.
 * @param onRequest - Необязательный обработчик каждого перехваченного запроса.
 * @returns Функцию чтения количества перехваченных запросов.
 */
export async function interceptLogin(
  page: Page,
  status: number,
  body: unknown,
  serverVersion: string,
  onRequest?: (request: Request) => void,
): Promise<() => number> {
  let calls = 0;
  await page.route('**/api/account/login', async (route) => {
    calls += 1;
    onRequest?.(route.request());
    await route.fulfill({
      status,
      contentType: 'application/json',
      headers: { 'x-server-version': serverVersion },
      body: JSON.stringify(body),
    });
  });
  return () => calls;
}
