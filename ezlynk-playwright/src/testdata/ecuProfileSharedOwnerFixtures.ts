import { EcuProfileSharedOwnerPage } from '../pages/EcuProfileSharedOwnerPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { ECU_PROFILE_SHARED_OWNER as data } from './ecuProfileSharedOwner.js';

/**
 * Фикстура кейса AA-900335-001: до теста (Preconditions) входит техником A и открывает вкладку INFO
 * профиля "AAT-REAL B rated". Кейс данные не изменяет, Cleanup не требуется.
 */
export const test = defineTest.extend<{
  sharedOwnerPage: EcuProfileSharedOwnerPage;
}>({
  /**
   * Готовит стартовую страницу кейса.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  sharedOwnerPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const sharedOwnerPage = new EcuProfileSharedOwnerPage(page);
    await sharedOwnerPage.prepareSharedOwnerCase();
    await use(sharedOwnerPage);
  },
});
