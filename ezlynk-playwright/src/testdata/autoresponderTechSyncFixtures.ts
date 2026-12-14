import { AutoresponderTechSyncPage } from '../pages/AutoresponderTechSyncPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { AUTORESPONDER_TECH_SYNC as data } from './autoresponderTechSync.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900984-001: техник A и его эмплои в отдельных браузерах с открытой панелью "CHATS"
 * и сброшенным автоответчиком; Cleanup автоответчика в сессии техника после теста.
 */
export const test = defineTest.extend<{ autoresponderPage: AutoresponderTechSyncPage }>({
  /**
   * Готовит две сессии и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница техника и браузер теста.
   * @param use — Выполняет тест с подготовленными сессиями.
   * @param info — Настройки текущего теста.
   */
  autoresponderPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const autoresponderPage = new AutoresponderTechSyncPage(page, browser);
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
