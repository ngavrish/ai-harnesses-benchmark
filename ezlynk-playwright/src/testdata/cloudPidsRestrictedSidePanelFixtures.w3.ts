import { CloudPidsRestrictedSidePanelPage } from '../pages/CloudPidsRestrictedSidePanelPage.w3.js';
import { test as defineTest } from '../uiFixtures.w3.js';
import { cleanUpAll } from './cleanup.js';
import { CLOUD_PIDS_RESTRICTED_SIDE_PANEL as data } from './cloudPidsRestrictedSidePanel.w3.js';

/**
 * Фикстуры кейса AA-901305-001.
 * Preconditions: вход администратором, тестовая Restricted-конфигурация варианта с зафиксированными
 * исходными значениями "Available to" и "Private comments", вкладка "RESTRICTED".
 * Cleanup: ввести исходные значения на боковой панели (только через UI).
 */
export const test = defineTest.extend<{
  cloudPidsRestrictedSidePanelPage: CloudPidsRestrictedSidePanelPage;
}>({
  /**
   * Готовит тестовую конфигурацию, выполняет Cleanup и пробрасывает ошибку подготовки или теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для таймаута.
   */
  cloudPidsRestrictedSidePanelPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const sidePanelPage = new CloudPidsRestrictedSidePanelPage(page, data.baseUrl);
    let failure: unknown;
    try {
      await sidePanelPage.prepareCase();
      await use(sidePanelPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        () => sidePanelPage.cleanCase(),
        async () => {
          if (failure) throw failure;
        },
      ]);
    }
  },
});
