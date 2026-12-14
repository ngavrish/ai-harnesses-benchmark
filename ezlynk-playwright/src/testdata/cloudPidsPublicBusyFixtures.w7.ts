import { CloudPidsPublicBusyPage } from '../pages/CloudPidsPublicBusyPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { cleanUpAll } from './cleanup.js';
import { CLOUD_PIDS_PUBLIC_BUSY as data } from './cloudPidsPublicBusy.w7.js';

/**
 * Фикстуры кейса AA-901276-001.
 * Preconditions: вход администратором, ничего не в обработке, исходная публичная конфигурация
 * зафиксирована и скачана, вкладка "PUBLIC". Cleanup: окончание обработки первой конфигурации,
 * возврат исходной публичной конфигурации, удаление скачанного архива.
 */
export const test = defineTest.extend<{
  cloudPidsPublicBusyPage: CloudPidsPublicBusyPage;
}>({
  /**
   * Готовит вкладку PUBLIC, выполняет Cleanup и пробрасывает ошибку подготовки или теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для таймаута.
   */
  cloudPidsPublicBusyPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const casePage = new CloudPidsPublicBusyPage(page);
    let failure: unknown;
    try {
      await casePage.preparePublicBusyCase();
      await use(casePage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        () => casePage.closeSecondTab(),
        () => casePage.restoreOriginalConfiguration(),
        () => casePage.deleteOriginalArchive(),
        async () => {
          if (failure) throw failure;
        },
      ]);
    }
  },
});
