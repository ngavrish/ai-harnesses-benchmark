import { CloudPidsRestrictedCreateValidPage } from '../pages/CloudPidsRestrictedCreateValidPage.w2.js';
import { test as defineTest } from '../uiFixtures.w2.js';
import { cleanUpAll } from './cleanup.js';
import { CLOUD_PIDS_RESTRICTED_CREATE_VALID as data } from './cloudPidsRestrictedCreateValid.w2.js';
import { CLOUD_PIDS_RESTRICTED_EDIT_VALID as common } from './cloudPidsRestrictedEditValid.w2.js';

/**
 * Фикстуры кейса AA-901278-001.
 * Preconditions: вход администратором, вкладка "RESTRICTED", логин "Available to" принят стендом.
 * Cleanup: удалить созданную тестовую Restricted-конфигурацию и загруженный архив.
 */
export const test = defineTest.extend<{
  cloudPidsRestrictedCreateValidPage: CloudPidsRestrictedCreateValidPage;
}>({
  /**
   * Выполняет Preconditions, затем Cleanup и пробрасывает ошибку подготовки или теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для таймаута.
   */
  cloudPidsRestrictedCreateValidPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const restrictedPage = new CloudPidsRestrictedCreateValidPage(page, common.baseUrl);
    let failure: unknown;
    try {
      await restrictedPage.prepareCase();
      await use(restrictedPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        () => restrictedPage.cleanCase(),
        async () => {
          if (failure) throw failure;
        },
      ]);
    }
  },
});
