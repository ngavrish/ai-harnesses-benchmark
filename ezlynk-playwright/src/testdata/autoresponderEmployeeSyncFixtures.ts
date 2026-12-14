import { AutoresponderEmployeeSyncPage } from '../pages/AutoresponderEmployeeSyncPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { AUTORESPONDER_EMPLOYEE_SYNC as data } from './autoresponderEmployeeSync.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900985-001: техник A и два его эмплои в отдельных браузерах с открытой панелью "CHATS"
 * и сброшенным автоответчиком; Cleanup автоответчика в сессии техника после теста.
 */
export const test = defineTest.extend<{ autoresponderPage: AutoresponderEmployeeSyncPage }>({
  /**
   * Готовит три сессии и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница техника и браузер теста.
   * @param use — Выполняет тест с подготовленными сессиями.
   * @param info — Настройки текущего теста.
   */
  autoresponderPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const autoresponderPage = new AutoresponderEmployeeSyncPage(page, browser);
    let prepareError: unknown;
    try {
      await autoresponderPage.prepareCase();
      await use(autoresponderPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => autoresponderPage.cleanUpAutoresponder(),
        () => autoresponderPage.closeSession(),
      ]);
    }
  },
});
