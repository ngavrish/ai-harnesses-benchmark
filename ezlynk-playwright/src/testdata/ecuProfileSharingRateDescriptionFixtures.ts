import { EcuProfileSharingRateDescriptionPage } from '../pages/EcuProfileSharingRateDescriptionPage.js';
import { test as defineTest } from '../uiFixtures.js';

/**
 * Фикстура кейса AA-900361-001: вход техником A и открытие вкладки sharing собственного профиля до теста.
 * Данные не изменяются, поэтому Cleanup не требуется.
 */
export const test = defineTest.extend<{
  sharingRateDescriptionPage: EcuProfileSharingRateDescriptionPage;
}>({
  /**
   * Готовит вкладку "TECH-TO-TECH SHARING (X)" собственного профиля техника A.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  sharingRateDescriptionPage: async ({ page }, use) => {
    const sharingRateDescriptionPage = new EcuProfileSharingRateDescriptionPage(page);
    await sharingRateDescriptionPage.prepareSharingCase();
    await use(sharingRateDescriptionPage);
  },
});
