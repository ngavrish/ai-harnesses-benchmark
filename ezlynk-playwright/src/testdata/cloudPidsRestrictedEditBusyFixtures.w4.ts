import { CloudPidsRestrictedEditBusyPage } from '../pages/CloudPidsRestrictedEditBusyPage.w4.js';
import { test as defineTest } from '../uiFixtures.w4.js';
import { cleanUpAll } from './cleanup.js';
import { CLOUD_PIDS_RESTRICTED_EDIT_BUSY as data } from './cloudPidsRestrictedEditBusy.w4.js';

/**
 * Фикстуры кейса AA-901298-001.
 * Preconditions: вход администратором, тестовая конфигурация, ничего не в обработке, вкладка
 * "RESTRICTED". Cleanup: ожидание окончания применения, удаление конфигурации шага 1,
 * восстановление полей тестовой конфигурации.
 */
export const test = defineTest.extend<{
  cloudPidsRestrictedEditBusyPage: CloudPidsRestrictedEditBusyPage;
}>({
  /**
   * Готовит вкладку RESTRICTED, выполняет Cleanup и пробрасывает ошибку подготовки или теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для таймаута.
   */
  cloudPidsRestrictedEditBusyPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const casePage = new CloudPidsRestrictedEditBusyPage(page);
    let failure: unknown;
    try {
      await casePage.prepareEditBusyCase();
      await use(casePage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        () => casePage.cleanEditBusyCase(),
        async () => {
          if (failure) throw failure;
        },
      ]);
    }
  },
});
