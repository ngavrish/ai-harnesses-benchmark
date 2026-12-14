import { EcuProfileRateDescriptionAddSharingPage } from '../pages/EcuProfileRateDescriptionAddSharingPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { ECU_PROFILE_RATE_DESCRIPTION_ADD_SHARING as data } from './ecuProfileRateDescriptionAddSharing.js';

/**
 * Фикстура кейса AA-900365-001: до теста (Preconditions) входит техником A, создаёт две собственные
 * public-копии профиля, шарит одну технику B, назначает обеим рейт-тег кейса с пустым описанием и
 * открывает вкладку sharing расшаренной копии; после теста (Cleanup) входит техником A, удаляет
 * описание и копии.
 */
export const test = defineTest.extend<{
  rateDescriptionAddSharingPage: EcuProfileRateDescriptionAddSharingPage;
}>({
  /**
   * Готовит стартовую страницу кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  rateDescriptionAddSharingPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const rateDescriptionAddSharingPage = new EcuProfileRateDescriptionAddSharingPage(page);
    let prepared = false;
    try {
      await rateDescriptionAddSharingPage.prepareRateDescriptionAddCase();
      prepared = true;
      await use(rateDescriptionAddSharingPage);
    } finally {
      // Ошибка Cleanup не подменяет уже выброшенную ошибку Preconditions.
      await rateDescriptionAddSharingPage
        .cleanUpRateDescriptionAddCase()
        .catch((error: unknown) => {
          if (prepared) throw error;
        });
    }
  },
});
