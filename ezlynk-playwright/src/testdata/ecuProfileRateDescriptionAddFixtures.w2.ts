import { EcuProfileRateDescriptionAddPage } from '../pages/EcuProfileRateDescriptionAddPage.w2.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_RATE_DESCRIPTION_ADD as data } from './ecuProfileRateDescriptionAdd.js';

/**
 * Фикстура кейса AA-900292-001: Preconditions до теста (вход техником A, "Rate B" обоим профилям,
 * пустое описание "Rate B", сессия техника B) и Cleanup после теста, в том числе после ошибки.
 */
export const test = defineTest.extend<{
  rateDescriptionAddPage: EcuProfileRateDescriptionAddPage;
}>({
  /**
   * Готовит стартовую страницу кейса; после теста возвращает описание "Rate B" и исходные рейт-теги,
   * закрывает сессию техника B.
   * @param fixtures — Браузерная страница теста и браузер для сессии техника B.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  rateDescriptionAddPage: async ({ page, browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const rateDescriptionAddPage = new EcuProfileRateDescriptionAddPage(page, browser);
    let prepareError: unknown;
    try {
      await rateDescriptionAddPage.prepareRateDescriptionAddCase();
      await use(rateDescriptionAddPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => rateDescriptionAddPage.restoreRateDescriptionAddCase(),
      ]);
    }
  },
});
