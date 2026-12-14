import { EcuProfileAddDetailsPage } from '../pages/EcuProfileAddDetailsPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_ADD_DETAILS } from './ecuProfileAddDetails.w8.js';

/**
 * Фикстура кейса AA-900415-001: вход техником A и визард "Add ECU Profile" на шаге "5. Add details"
 * до теста; закрытие визарда без создания профиля и удаление скачанного файла после теста.
 */
export const test = defineTest.extend<{ addDetailsPage: EcuProfileAddDetailsPage }>({
  /**
   * Готовит шаг "5. Add details" и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов на стенде бывает дольше минуты.
   */
  addDetailsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_ADD_DETAILS.testTimeoutMs);
    const addDetailsPage = new EcuProfileAddDetailsPage(page);
    let prepareError: unknown;
    try {
      await addDetailsPage.prepareAddDetailsCase();
      await use(addDetailsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => addDetailsPage.cleanUpAddDetailsCase(),
      ]);
    }
  },
});
