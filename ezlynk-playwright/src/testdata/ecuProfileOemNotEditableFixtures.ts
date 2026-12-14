import { EcuProfileOemNotEditablePage } from '../pages/EcuProfileOemNotEditablePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_OEM_NOT_EDITABLE } from './ecuProfileOemNotEditable.js';

/**
 * Фикстура кейса AA-900277-001: вход техником A, скачанные ECM/TCM-файлы и созданный OEM-профиль
 * до теста; удаление профиля и скачанных файлов после теста.
 */
export const test = defineTest.extend<{ oemNotEditablePage: EcuProfileOemNotEditablePage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов и создание профиля бывают дольше минуты.
   */
  oemNotEditablePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_OEM_NOT_EDITABLE.testTimeoutMs);
    const oemNotEditablePage = new EcuProfileOemNotEditablePage(page);
    let prepareError: unknown;
    try {
      await oemNotEditablePage.prepareOemNotEditableCase();
      await use(oemNotEditablePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => oemNotEditablePage.cleanUpOemNotEditableCase(),
      ]);
    }
  },
});
