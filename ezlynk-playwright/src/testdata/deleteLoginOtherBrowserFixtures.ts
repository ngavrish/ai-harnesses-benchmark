import type { BrowserContext } from '@playwright/test';
import { DeleteLoginOtherBrowserPage } from '../pages/DeleteLoginOtherBrowserPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { DELETE_LOGIN_OTHER_BROWSER as data } from './deleteLoginOtherBrowser.js';

/**
 * Фикстуры кейса AA-900045-001. Preconditions: логин кейса с аккаунтом техника; первый браузер на
 * "Customers", второй браузер (отдельный контекст) на "Login Information"; третий контекст — для проверки
 * входа удалённым логином (5.1) без вмешательства в оба браузера кейса.
 * Cleanup: удаление писем подтверждения и закрытие дополнительных контекстов; логин удаляет сам сценарий.
 */
export const test = defineTest.extend<{
  firstBrowser: DeleteLoginOtherBrowserPage;
  secondBrowser: DeleteLoginOtherBrowserPage;
  loginProbe: DeleteLoginOtherBrowserPage;
}>({
  /**
   * Готовит первый браузер с порталом техника кейса и выполняет Cleanup писем после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  firstBrowser: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const first = new DeleteLoginOtherBrowserPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await first.prepareFirstBrowser();
      await use(first);
    } finally {
      await first.cleanCase();
    }
  },

  /**
   * Открывает второй браузер тем же логином на странице "Login Information" и закрывает его после теста.
   * @param fixtures — Браузер Playwright и подготовленный первый браузер.
   * @param use — Выполняет тест со страницей второго браузера.
   */
  secondBrowser: async ({ browser, firstBrowser }, use) => {
    const context: BrowserContext = await browser.newContext();
    try {
      const second = new DeleteLoginOtherBrowserPage(
        await context.newPage(),
        data.readEnv('WEB_BASE_URL'),
      );
      await second.prepareSecondBrowser(firstBrowser.email);
      await use(second);
    } finally {
      await context.close();
    }
  },

  /**
   * Создаёт отдельный браузер без сессии для проверки входа логином кейса.
   * @param fixtures — Браузер Playwright.
   * @param use — Выполняет тест со страницей проверки входа.
   */
  loginProbe: async ({ browser }, use) => {
    const context: BrowserContext = await browser.newContext();
    try {
      await use(
        new DeleteLoginOtherBrowserPage(await context.newPage(), data.readEnv('WEB_BASE_URL')),
      );
    } finally {
      await context.close();
    }
  },
});
