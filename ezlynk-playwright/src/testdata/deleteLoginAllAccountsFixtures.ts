import type { BrowserContext } from '@playwright/test';
import { DeleteLoginAllAccountsPage } from '../pages/DeleteLoginAllAccountsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { DELETE_LOGIN_ALL_ACCOUNTS as data } from './deleteLoginAllAccounts.js';

/**
 * Фикстуры кейса AA-900042-001. Preconditions: подтверждённый логин кейса с аккаунтами техника и гостевого
 * флит-менеджера на странице "Customers"; второй профиль браузера с тем же логином в портале флит-менеджера;
 * отдельный контекст без сессии — для проверки входа удалённым логином (6.1).
 * Cleanup: закрытие второго профиля браузера и удаление писем подтверждения; логин удаляет сам сценарий.
 */
export const test = defineTest.extend<{
  deleteLoginAllAccountsPage: DeleteLoginAllAccountsPage;
  fleetBrowser: DeleteLoginAllAccountsPage;
  loginProbe: DeleteLoginAllAccountsPage;
}>({
  /**
   * Готовит портал техника кейса и выполняет Cleanup писем после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  deleteLoginAllAccountsPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const tech = new DeleteLoginAllAccountsPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await tech.prepareFirstBrowser();
      await use(tech);
    } finally {
      await tech.cleanCase();
    }
  },

  /**
   * Открывает второй профиль браузера с логином кейса в портале флит-менеджера и закрывает его в Cleanup.
   * @param fixtures — Браузер Playwright и подготовленная страница кейса.
   * @param use — Выполняет тест со вторым браузером.
   */
  fleetBrowser: async ({ browser, deleteLoginAllAccountsPage }, use) => {
    const context: BrowserContext = await browser.newContext();
    try {
      const fleet = new DeleteLoginAllAccountsPage(
        await context.newPage(),
        data.readEnv('WEB_BASE_URL'),
      );
      await fleet.prepareFleetBrowser(deleteLoginAllAccountsPage.email);
      await use(fleet);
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
        new DeleteLoginAllAccountsPage(await context.newPage(), data.readEnv('WEB_BASE_URL')),
      );
    } finally {
      await context.close();
    }
  },
});
