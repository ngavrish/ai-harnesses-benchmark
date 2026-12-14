import { EcuProfileRateDescriptionEditPage } from '../pages/EcuProfileRateDescriptionEditPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { ECU_PROFILE_RATE_DESCRIPTION_EDIT as data } from './ecuProfileRateDescriptionEdit.js';

/**
 * Фикстура кейса AA-900337-001: до теста (Preconditions) входит техником A, назначает рейт-тег
 * кейса с пустым описанием двум собственным профилям и открывает INFO расшаренного профиля;
 * после теста (Cleanup) входит техником A, удаляет описание и возвращает исходный рейт-тег.
 */
export const test = defineTest.extend<{
  rateDescriptionEditPage: EcuProfileRateDescriptionEditPage;
}>({
  /**
   * Готовит стартовую страницу кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  rateDescriptionEditPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const rateDescriptionEditPage = new EcuProfileRateDescriptionEditPage(page);
    let prepared = false;
    try {
      await rateDescriptionEditPage.prepareRateDescriptionEditCase();
      prepared = true;
      await use(rateDescriptionEditPage);
    } finally {
      // Ошибка Cleanup не подменяет уже выброшенную ошибку Preconditions.
      await rateDescriptionEditPage.cleanUpRateDescriptionEditCase().catch((error: unknown) => {
        if (prepared) throw error;
      });
    }
  },
});
