import { EcuProfileRateDescriptionRemoveSharingPage } from '../pages/EcuProfileRateDescriptionRemoveSharingPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { ECU_PROFILE_RATE_DESCRIPTION_REMOVE_SHARING as data } from './ecuProfileRateDescriptionRemoveSharing.js';

/**
 * Фикстура кейса AA-900365-003: до теста (Preconditions) входит техником A, создаёт две собственные
 * public-копии профиля, шарит одну технику B, назначает обеим рейт-тег кейса, задаёт описание
 * "AA-900365-description-b" через "RATE SETTINGS" и открывает вкладку sharing расшаренной копии;
 * после теста (Cleanup) входит техником A, возвращает пустое описание и удаляет копии.
 */
export const test = defineTest.extend<{
  rateDescriptionRemoveSharingPage: EcuProfileRateDescriptionRemoveSharingPage;
}>({
  /**
   * Готовит стартовую страницу кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  rateDescriptionRemoveSharingPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const rateDescriptionRemoveSharingPage = new EcuProfileRateDescriptionRemoveSharingPage(page);
    let prepared = false;
    try {
      await rateDescriptionRemoveSharingPage.prepareRateDescriptionRemoveCase();
      prepared = true;
      await use(rateDescriptionRemoveSharingPage);
    } finally {
      // Ошибка Cleanup не подменяет уже выброшенную ошибку Preconditions.
      await rateDescriptionRemoveSharingPage
        .cleanUpRateDescriptionRemoveCase()
        .catch((error: unknown) => {
          if (prepared) throw error;
        });
    }
  },
});
