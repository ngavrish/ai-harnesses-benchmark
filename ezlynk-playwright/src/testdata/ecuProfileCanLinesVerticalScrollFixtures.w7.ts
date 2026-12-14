import { EcuProfileCanLinesVerticalScrollPage } from '../pages/EcuProfileCanLinesVerticalScrollPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_LINES_VERTICAL_SCROLL as data } from './ecuProfileCanLinesVerticalScroll.w7.js';

/**
 * Фикстура кейса AA-900391-001: вход техником A, публичная копия профиля без CAN-команд и визард
 * на шаге "2. Add command" со строками до "Line 20" до теста; закрытие визарда и удаление копии после теста.
 */
export const test = defineTest.extend<{
  canLinesVerticalScrollPage: EcuProfileCanLinesVerticalScrollPage;
}>({
  /**
   * Готовит шаг "2. Add command" с 20 строками и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: стенд медленный, тайм-аут увеличен.
   */
  canLinesVerticalScrollPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const linesScrollPage = new EcuProfileCanLinesVerticalScrollPage(page);
    let prepareError: unknown;
    try {
      await linesScrollPage.prepareCanLinesVerticalScrollCase();
      await use(linesScrollPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => linesScrollPage.closeLinesWizard(),
        () => linesScrollPage.deleteEmptyProfile(),
      ]);
    }
  },
});
