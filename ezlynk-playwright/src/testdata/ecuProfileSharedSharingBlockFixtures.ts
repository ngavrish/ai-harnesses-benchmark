import { EcuProfileSharedSharingBlockPage } from '../pages/EcuProfileSharedSharingBlockPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_SHARED_SHARING_BLOCK } from './ecuProfileSharedSharingBlock.js';

/**
 * Фикстура кейса AA-900356-001: вход техником A и открытая вкладка "TECH-TO-TECH SHARING"
 * расшаренного профиля "AAT-REAL B rated" до теста. Кейс только читает данные: уборки нет.
 */
export const test = defineTest.extend<{
  sharedSharingBlockPage: EcuProfileSharedSharingBlockPage;
}>({
  /**
   * Выполняет Preconditions кейса и передаёт ошибку подготовки в отчёт.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: загрузка профиля на стенде бывает дольше минуты.
   */
  sharedSharingBlockPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_SHARED_SHARING_BLOCK.testTimeoutMs);
    const sharedSharingBlockPage = new EcuProfileSharedSharingBlockPage(page);
    let prepareError: unknown;
    try {
      await sharedSharingBlockPage.prepareSharedSharingBlockCase();
      await use(sharedSharingBlockPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
      ]);
    }
  },
});
