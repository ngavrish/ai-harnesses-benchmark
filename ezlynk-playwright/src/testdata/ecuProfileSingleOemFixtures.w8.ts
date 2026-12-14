import { EcuProfileSingleOemPage } from '../pages/EcuProfileSingleOemPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_SINGLE_OEM } from './ecuProfileSingleOem.w8.js';

/**
 * Фикстура кейса AA-900433-001: вход техником A, скачанный ECM-файл и визард на шаге "3. Upload binary files"
 * до теста; закрытие меню 3dot, удаление созданного профиля и скачанного файла после теста.
 */
export const test = defineTest.extend<{ singleOemPage: EcuProfileSingleOemPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов и удаление бывают дольше минуты.
   */
  singleOemPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_SINGLE_OEM.testTimeoutMs);
    const singleOemPage = new EcuProfileSingleOemPage(page);
    let prepareError: unknown;
    try {
      await singleOemPage.prepareSingleOemCase();
      await use(singleOemPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => singleOemPage.cleanUpSingleOemCase(),
      ]);
    }
  },
});
