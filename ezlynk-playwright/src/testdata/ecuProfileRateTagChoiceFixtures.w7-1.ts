import { EcuProfileRateTagChoicePage } from '../pages/EcuProfileRateTagChoicePage.w7-1.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_RATE_TAG_CHOICE } from './ecuProfileRateTagChoice.w7.js';

/**
 * Фикстура кейса AA-900417-001: вход техником A, описание "Rate B", скачанный ECM-файл и визард на шаге
 * "5. Add details" до теста; закрытие визарда, возврат описания и удаление файла после теста.
 */
export const test = defineTest.extend<{ rateTagChoicePage: EcuProfileRateTagChoicePage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов бывает дольше минуты.
   */
  rateTagChoicePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_RATE_TAG_CHOICE.testTimeoutMs);
    const rateTagChoicePage = new EcuProfileRateTagChoicePage(page);
    let prepareError: unknown;
    try {
      await rateTagChoicePage.prepareRateTagChoiceCase();
      await use(rateTagChoicePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => rateTagChoicePage.cleanUpRateTagChoiceCase(),
      ]);
    }
  },
});
