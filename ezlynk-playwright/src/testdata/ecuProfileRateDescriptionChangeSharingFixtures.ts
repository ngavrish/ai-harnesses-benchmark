import { EcuProfileRateDescriptionChangeSharingPage } from '../pages/EcuProfileRateDescriptionChangeSharingPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { ECU_PROFILE_RATE_DESCRIPTION_CHANGE_SHARING as data } from './ecuProfileRateDescriptionChangeSharing.js';

/**
 * Фикстура кейса AA-900365-002: до теста (Preconditions) входит техником A, создаёт две собственные
 * public-копии профиля, шарит одну технику B, назначает обеим рейт-тег кейса, задаёт описание
 * "AA-900365-description-a" через "RATE SETTINGS" и открывает вкладку sharing расшаренной копии;
 * после теста (Cleanup) входит техником A, удаляет описание и копии.
 */
export const test = defineTest.extend<{
  rateDescriptionChangeSharingPage: EcuProfileRateDescriptionChangeSharingPage;
}>({
  /**
   * Готовит стартовую страницу кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  rateDescriptionChangeSharingPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const rateDescriptionChangeSharingPage = new EcuProfileRateDescriptionChangeSharingPage(page);
    let prepared = false;
    try {
      await rateDescriptionChangeSharingPage.prepareRateDescriptionChangeCase();
      prepared = true;
      await use(rateDescriptionChangeSharingPage);
    } finally {
      // Ошибка Cleanup не подменяет уже выброшенную ошибку Preconditions.
      await rateDescriptionChangeSharingPage
        .cleanUpRateDescriptionChangeCase()
        .catch((error: unknown) => {
          if (prepared) throw error;
        });
    }
  },
});
