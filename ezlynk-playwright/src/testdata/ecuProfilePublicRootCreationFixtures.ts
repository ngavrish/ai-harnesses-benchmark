import { EcuProfilePublicRootCreationPage } from '../pages/EcuProfilePublicRootCreationPage.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CREATION } from './ecuProfileCreation.w8.js';

/**
 * Фикстура кейса AA-900434-001: вход техником A, скачивание ECM-файла и таблица PUBLIC Cal ID
 * до теста; удаление профиля, созданного этим прогоном, и скачанного файла после теста.
 */
export const test = defineTest.extend<{ creationPage: EcuProfilePublicRootCreationPage }>({
  /**
   * Готовит таблицу всех PUBLIC Cal ID и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов на стенде бывает дольше минуты.
   */
  creationPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CREATION.testTimeoutMs);
    const creationPage = new EcuProfilePublicRootCreationPage(page);
    let prepareError: unknown;
    try {
      await creationPage.prepareCreationCase();
      await use(creationPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => creationPage.cleanUpCase(),
      ]);
    }
  },
});
