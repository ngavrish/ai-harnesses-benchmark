import { EcuProfileOwnerColumnPage } from '../pages/EcuProfileOwnerColumnPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { ECU_PROFILE_OWNER_COLUMN as data } from './ecuProfileOwnerColumn.js';

/**
 * Фикстура кейса AA-900278-001: до теста (Preconditions) входит техником A и открывает папку Cal ID
 * раздела PUBLIC. Кейс данные не изменяет, Cleanup не требуется.
 */
export const test = defineTest.extend<{
  ownerColumnPage: EcuProfileOwnerColumnPage;
}>({
  /**
   * Готовит стартовую страницу кейса.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  ownerColumnPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const ownerColumnPage = new EcuProfileOwnerColumnPage(page);
    await ownerColumnPage.prepareOwnerColumnCase();
    await use(ownerColumnPage);
  },
});
