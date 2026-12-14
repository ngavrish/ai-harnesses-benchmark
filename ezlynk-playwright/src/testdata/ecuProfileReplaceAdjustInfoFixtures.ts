import { EcuProfileReplaceAdjustInfoPage } from '../pages/EcuProfileReplaceAdjustInfoPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_REPLACE_ADJUST_INFO } from './ecuProfileReplaceAdjustInfo.js';

/**
 * Фикстура кейса AA-900527-001: вход техником A, свой public-профиль с описаниями и Release notes,
 * визард замены на шаге "4. Adjust profile info"; после теста удаление созданного и исходного профилей.
 */
export const test = defineTest.extend<{ adjustInfoPage: EcuProfileReplaceAdjustInfoPage }>({
  /**
   * Выполняет Preconditions кейса и уборку профилей прогона даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имена профилей.
   */
  adjustInfoPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_REPLACE_ADJUST_INFO.testTimeoutMs);
    ECU_PROFILE_REPLACE_ADJUST_INFO.repeat.index = testInfo.repeatEachIndex;
    const adjustInfoPage = new EcuProfileReplaceAdjustInfoPage(page);
    let prepareError: unknown;
    try {
      await adjustInfoPage.prepareAdjustInfoCase();
      await use(adjustInfoPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => adjustInfoPage.deleteAdjustInfoProfiles(),
      ]);
    }
  },
});
