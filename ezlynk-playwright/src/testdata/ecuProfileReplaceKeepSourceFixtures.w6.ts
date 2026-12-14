import { EcuProfileReplaceKeepSourcePage } from '../pages/EcuProfileReplaceKeepSourcePage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_REPLACE_KEEP_SOURCE } from './ecuProfileReplaceKeepSource.w6.js';

/**
 * Фикстура кейса AA-900535-001: вход техником A, своя копия "AAT-REAL pub 3" (с меткой прогона) в подпапке
 * "AAT-REAL Folder with content" и визард замены на шаге "6. Confirm replacement" до теста;
 * после теста удаление через UI по id только профилей этого прогона (новый профиль замены и копия-исходник).
 */
export const test = defineTest.extend<{ replaceKeepSourcePage: EcuProfileReplaceKeepSourcePage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя копии, публикация бывает дольше минуты.
   */
  replaceKeepSourcePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_REPLACE_KEEP_SOURCE.testTimeoutMs);
    ECU_PROFILE_REPLACE_KEEP_SOURCE.runLabel.repeat = testInfo.repeatEachIndex;
    const replaceKeepSourcePage = new EcuProfileReplaceKeepSourcePage(page);
    let prepareError: unknown;
    try {
      await replaceKeepSourcePage.prepareKeepSourceCase();
      await use(replaceKeepSourcePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => replaceKeepSourcePage.deleteKeepSourceProfiles(),
      ]);
    }
  },
});
