import { EcuProfileSharedRateChangeSharingPage } from '../pages/EcuProfileSharedRateChangeSharingPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { ECU_PROFILE_SHARED_RATE_CHANGE_SHARING as data } from './ecuProfileSharedRateChangeSharing.js';

/**
 * Фикстура кейса AA-900363-001: до теста (Preconditions) входит техником A, создаёт собственную
 * public-копию профиля, шарит её технику B, открывает вкладку sharing и записывает исходный
 * рейт-тег; после теста (Cleanup) возвращает рейт-тег, снимает шару и удаляет копию.
 */
export const test = defineTest.extend<{
  sharedRateChangeSharingPage: EcuProfileSharedRateChangeSharingPage;
}>({
  /**
   * Готовит стартовую страницу кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  sharedRateChangeSharingPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const sharedRateChangeSharingPage = new EcuProfileSharedRateChangeSharingPage(page);
    let prepared = false;
    try {
      await sharedRateChangeSharingPage.prepareSharedRateChangeSharingCase();
      prepared = true;
      await use(sharedRateChangeSharingPage);
    } finally {
      // Ошибка Cleanup не подменяет уже выброшенную ошибку Preconditions.
      await sharedRateChangeSharingPage
        .cleanUpSharedRateChangeSharingCase()
        .catch((error: unknown) => {
          if (prepared) throw error;
        });
    }
  },
});
