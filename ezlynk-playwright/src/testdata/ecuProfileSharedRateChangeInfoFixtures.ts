import { EcuProfileSharedRateChangeInfoPage } from '../pages/EcuProfileSharedRateChangeInfoPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { ECU_PROFILE_SHARED_RATE_CHANGE_INFO as data } from './ecuProfileSharedRateChangeInfo.js';

/**
 * Фикстура кейса AA-900342-001: до теста (Preconditions) входит техником A, создаёт собственную
 * public-копию профиля, шарит её технику B, ставит "Unrated" и открывает INFO копии; после теста
 * (Cleanup) возвращает "Unrated" через "Confirm" и удаляет копию.
 */
export const test = defineTest.extend<{
  sharedRateChangeInfoPage: EcuProfileSharedRateChangeInfoPage;
}>({
  /**
   * Готовит стартовую страницу кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  sharedRateChangeInfoPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const sharedRateChangeInfoPage = new EcuProfileSharedRateChangeInfoPage(page);
    let prepared = false;
    try {
      await sharedRateChangeInfoPage.prepareSharedRateChangeInfoCase();
      prepared = true;
      await use(sharedRateChangeInfoPage);
    } finally {
      // Ошибка Cleanup не подменяет уже выброшенную ошибку Preconditions.
      await sharedRateChangeInfoPage.cleanUpSharedRateChangeInfoCase().catch((error: unknown) => {
        if (prepared) throw error;
      });
    }
  },
});
