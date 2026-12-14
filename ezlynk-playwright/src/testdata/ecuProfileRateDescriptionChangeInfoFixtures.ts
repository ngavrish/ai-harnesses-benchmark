import { EcuProfileRateDescriptionChangeInfoPage } from '../pages/EcuProfileRateDescriptionChangeInfoPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { ECU_PROFILE_RATE_DESCRIPTION_CHANGE_INFO as data } from './ecuProfileRateDescriptionChangeInfo.js';

/**
 * Фикстура кейса AA-900337-002: до теста (Preconditions) входит техником A, создаёт две собственные
 * копии профиля, шарит одну технику B, назначает обеим рейт-тег кейса с описанием "a" и открывает
 * INFO расшаренной копии; после теста (Cleanup) входит техником A, удаляет описание и копии.
 */
export const test = defineTest.extend<{
  rateDescriptionChangeInfoPage: EcuProfileRateDescriptionChangeInfoPage;
}>({
  /**
   * Готовит стартовую страницу кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  rateDescriptionChangeInfoPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const rateDescriptionChangeInfoPage = new EcuProfileRateDescriptionChangeInfoPage(page);
    let prepared = false;
    try {
      await rateDescriptionChangeInfoPage.prepareRateDescriptionChangeCase();
      prepared = true;
      await use(rateDescriptionChangeInfoPage);
    } finally {
      // Ошибка Cleanup не подменяет уже выброшенную ошибку Preconditions.
      await rateDescriptionChangeInfoPage
        .cleanUpRateDescriptionChangeCase()
        .catch((error: unknown) => {
          if (prepared) throw error;
        });
    }
  },
});
