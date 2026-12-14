import { EcuProfileAutoShareTogglePage } from '../pages/EcuProfileAutoShareTogglePage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_AUTO_SHARE_TOGGLE } from './ecuProfileAutoShareToggle.w8.js';

/**
 * Фикстура кейса AA-900285-001: вход техником A, собственная public-копия "AAT-REAL ECMTCM public"
 * с выключенной автошарой и её вкладка INFO до теста; удаление копии после теста.
 */
export const test = defineTest.extend<{ autoShareTogglePage: EcuProfileAutoShareTogglePage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя копии.
   */
  autoShareTogglePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_AUTO_SHARE_TOGGLE.testTimeoutMs);
    ECU_PROFILE_AUTO_SHARE_TOGGLE.runLabel.repeat = testInfo.repeatEachIndex;
    const autoShareTogglePage = new EcuProfileAutoShareTogglePage(page);
    let prepareError: unknown;
    try {
      await autoShareTogglePage.prepareAutoShareToggleCase();
      await use(autoShareTogglePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => autoShareTogglePage.deleteRunCopies(),
      ]);
    }
  },
});
