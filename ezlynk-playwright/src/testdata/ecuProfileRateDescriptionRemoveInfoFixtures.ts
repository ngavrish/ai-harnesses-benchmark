import { EcuProfileRateDescriptionRemoveInfoPage } from '../pages/EcuProfileRateDescriptionRemoveInfoPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { ECU_PROFILE_RATE_DESCRIPTION_REMOVE_INFO as data } from './ecuProfileRateDescriptionRemoveInfo.js';

/**
 * Фикстура кейса AA-900337-003: до теста (Preconditions) входит техником A, создаёт две собственные
 * копии профиля, шарит одну технику B, назначает обеим рейт-тег кейса с описанием
 * "AA-900337-description-b" и открывает INFO расшаренной копии; после теста (Cleanup) входит
 * техником A, проверяет пустое описание (очищает при необходимости) и удаляет копии.
 */
export const test = defineTest.extend<{
  rateDescriptionRemoveInfoPage: EcuProfileRateDescriptionRemoveInfoPage;
}>({
  /**
   * Готовит стартовую страницу кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  rateDescriptionRemoveInfoPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const rateDescriptionRemoveInfoPage = new EcuProfileRateDescriptionRemoveInfoPage(page);
    let prepared = false;
    try {
      await rateDescriptionRemoveInfoPage.prepareRateDescriptionRemoveCase();
      prepared = true;
      await use(rateDescriptionRemoveInfoPage);
    } finally {
      // Ошибка Cleanup не подменяет уже выброшенную ошибку Preconditions.
      await rateDescriptionRemoveInfoPage
        .cleanUpRateDescriptionRemoveCase()
        .catch((error: unknown) => {
          if (prepared) throw error;
        });
    }
  },
});
