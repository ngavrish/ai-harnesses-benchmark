import { AdminAddCreditsPage } from '../pages/AdminAddCreditsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { ADMIN_ADD_CREDITS as data } from './adminAddCredits.js';

/**
 * Фикстура кейса AA-901246-001: до теста (Preconditions) входит администратором, читает эталонное окно
 * "ADD TOKENS" техника TECH_A, открывает "Users Credit Balance", находит кастомера и запоминает
 * "Credits Left"; после теста (Cleanup) возвращает исходный баланс значением -10.
 */
export const test = defineTest.extend<{
  adminAddCreditsPage: AdminAddCreditsPage;
}>({
  /**
   * Готовит строку кастомера в "Users Credit Balance" и выполняет Cleanup после теста.
   * @param fixtures — Страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута.
   */
  adminAddCreditsPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const admin = new AdminAddCreditsPage(page, data.readEnv('TECH_A_EMAIL'));
    try {
      await admin.prepareCreditsCase();
      await use(admin);
    } finally {
      await admin.cleanCreditsCase();
    }
  },
});
