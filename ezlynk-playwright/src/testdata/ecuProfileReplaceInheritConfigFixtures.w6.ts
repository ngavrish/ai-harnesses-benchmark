import { EcuProfileReplaceInheritConfigPage } from '../pages/EcuProfileReplaceInheritConfigPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_REPLACE_INHERIT_CONFIG } from './ecuProfileReplaceInheritConfig.w6.js';

/**
 * Фикстура кейса AA-900538-001: вход техником A, скачанные BIN-файлы, исходный профиль (ECM Default, TCM OEM)
 * и визард замены на шаге "3. Select configuration" до теста; удаление профилей прогона и файлов после теста.
 */
export const test = defineTest.extend<{
  replaceInheritConfigPage: EcuProfileReplaceInheritConfigPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: скачивание, создание и удаление бывают дольше минуты.
   */
  replaceInheritConfigPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_REPLACE_INHERIT_CONFIG.testTimeoutMs);
    const replaceInheritConfigPage = new EcuProfileReplaceInheritConfigPage(page);
    let prepareError: unknown;
    try {
      await replaceInheritConfigPage.prepareInheritConfigCase();
      await use(replaceInheritConfigPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => replaceInheritConfigPage.cleanUpInheritConfigCase(),
      ]);
    }
  },
});
