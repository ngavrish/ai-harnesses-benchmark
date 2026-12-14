import type { BrowserContext } from '@playwright/test';
import { DeleteLoginJobPage } from '../pages/DeleteLoginJobPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { DELETE_LOGIN_JOB as data } from './deleteLoginJob.js';

/**
 * Фикстуры кейса AA-900040-001. Preconditions: подтверждённый логин кейса с единственным аккаунтом
 * техника на странице "Customers"; отдельный контекст — для проверки входа удалённым логином (6.1).
 * Cleanup: удаление писем подтверждения; логин удаляет сам сценарий.
 */
export const test = defineTest.extend<{
  deleteLoginJobPage: DeleteLoginJobPage;
  loginProbe: DeleteLoginJobPage;
}>({
  /**
   * Готовит портал техника кейса и выполняет Cleanup писем после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  deleteLoginJobPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const tech = new DeleteLoginJobPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await tech.prepareDeleteCase();
      await use(tech);
    } finally {
      await tech.cleanCase();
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
      await use(new DeleteLoginJobPage(await context.newPage(), data.readEnv('WEB_BASE_URL')));
    } finally {
      await context.close();
    }
  },
});
