import { EcuProfileSelectModalPage } from '../pages/EcuProfileSelectModalPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_SELECT_MODAL } from './ecuProfileSelectModal.js';

/**
 * Фикстура кейса AA-900266-001: вход техником A, пустой ECU Editor с открытым дропдауном
 * "Open ECU Profile"; после теста закрывает окно выбора профиля крестиком без открытия профиля.
 */
export const test = defineTest.extend<{ selectModalPage: EcuProfileSelectModalPage }>({
  /**
   * Готовит открытый дропдаун, после теста закрывает окно или дропдаун и передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход и загрузка редактора ждут до 300 с.
   */
  selectModalPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_SELECT_MODAL.testTimeoutMs);
    const selectModalPage = new EcuProfileSelectModalPage(page);
    let prepareError: unknown;
    try {
      await selectModalPage.prepareCase();
      await use(selectModalPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => selectModalPage.closeSelectModal(),
      ]);
    }
  },
});
