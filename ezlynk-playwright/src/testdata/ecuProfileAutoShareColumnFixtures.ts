import { EcuProfileAutoShareColumnPage } from '../pages/EcuProfileAutoShareColumnPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { ECU_PROFILE_AUTO_SHARE_COLUMN as data } from './ecuProfileAutoShareColumn.js';

/**
 * Фикстура кейса AA-900279-001: до теста (Preconditions) входит техником A и открывает вкладку PUBLIC
 * раздела "ECU Profiles". Кейс данные не изменяет, Cleanup не требуется.
 */
export const test = defineTest.extend<{
  autoShareColumnPage: EcuProfileAutoShareColumnPage;
}>({
  /**
   * Готовит стартовую страницу кейса.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  autoShareColumnPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const autoShareColumnPage = new EcuProfileAutoShareColumnPage(page);
    await autoShareColumnPage.prepareAutoShareColumnCase();
    await use(autoShareColumnPage);
  },
});
