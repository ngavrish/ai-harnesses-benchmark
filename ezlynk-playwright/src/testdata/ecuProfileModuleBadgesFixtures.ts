import { EcuProfileModuleBadgesPage } from '../pages/EcuProfileModuleBadgesPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_MODULE_BADGES } from './ecuProfileModuleBadges.js';

/**
 * Фикстура кейса AA-900276-001: вход техником A, скачанный TCM-файл и созданный TCM-only профиль
 * до теста; удаление профиля и скачанного файла после теста.
 */
export const test = defineTest.extend<{ moduleBadgesPage: EcuProfileModuleBadgesPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: передача файлов и создание профиля бывают дольше минуты.
   */
  moduleBadgesPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_MODULE_BADGES.testTimeoutMs);
    const moduleBadgesPage = new EcuProfileModuleBadgesPage(page);
    let prepareError: unknown;
    try {
      await moduleBadgesPage.prepareModuleBadgesCase();
      await use(moduleBadgesPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => moduleBadgesPage.cleanUpModuleBadgesCase(),
      ]);
    }
  },
});
