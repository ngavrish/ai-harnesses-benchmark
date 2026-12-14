import { CloudPidsRestrictedCreateBusyPage } from '../pages/CloudPidsRestrictedCreateBusyPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { CLOUD_PIDS_RESTRICTED_CREATE_BUSY as data } from './cloudPidsRestrictedCreateBusy.js';

/**
 * Фикстуры кейса AA-901287-001.
 * Preconditions: вход администратором, ни одна конфигурация не в обработке, вкладка "RESTRICTED".
 * Cleanup: ожидание окончания применения, удаление конфигураций кейса.
 */
export const test = defineTest.extend<{
  cloudPidsRestrictedCreateBusyPage: CloudPidsRestrictedCreateBusyPage;
}>({
  /**
   * Готовит вкладку RESTRICTED, выполняет Cleanup и пробрасывает ошибку подготовки или теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для таймаута.
   */
  cloudPidsRestrictedCreateBusyPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const casePage = new CloudPidsRestrictedCreateBusyPage(page);
    let failure: unknown;
    try {
      await casePage.prepareCreateBusyCase();
      await use(casePage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        () => casePage.cleanCreateBusyCase(),
        async () => {
          if (failure) throw failure;
        },
      ]);
    }
  },
});
