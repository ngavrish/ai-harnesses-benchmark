import { EcuProfileRateDescriptionPage } from '../pages/EcuProfileRateDescriptionPage.js';
import { test as defineTest } from '../uiFixtures.js';

/**
 * Фикстура кейса AA-900336-001: вход техником A и открытие INFO собственного профиля до теста.
 * Данные не изменяются, поэтому Cleanup не требуется.
 */
export const test = defineTest.extend<{ rateDescriptionPage: EcuProfileRateDescriptionPage }>({
  /**
   * Готовит вкладку INFO собственного профиля техника A.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  rateDescriptionPage: async ({ page }, use) => {
    const rateDescriptionPage = new EcuProfileRateDescriptionPage(page);
    await rateDescriptionPage.prepareCase();
    await use(rateDescriptionPage);
  },
});
