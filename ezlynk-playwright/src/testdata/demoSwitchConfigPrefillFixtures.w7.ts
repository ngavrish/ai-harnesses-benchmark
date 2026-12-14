import { DemoSwitchConfigPrefillPage } from '../pages/DemoSwitchConfigPrefillPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { DEMO_SWITCH_CONFIG_PREFILL as data } from './demoSwitchConfigPrefill.js';

/**
 * Фикстура кейса AA-900758-001: вход техником A, стартовая страница "ECU Profiles" вкладка PUBLIC.
 * Cleanup: визард смены конфигурации закрыт без сохранения, выход из demo-профиля кнопкой "Exit".
 */
export const test = defineTest.extend<{
  demoSwitchConfigPrefillPage: DemoSwitchConfigPrefillPage;
}>({
  /**
   * Выполняет Preconditions и Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход, создание demo-профиля и загрузка редактора дольше минуты.
   */
  demoSwitchConfigPrefillPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const demoSwitchConfigPrefillPage = new DemoSwitchConfigPrefillPage(page);
    let prepareError: unknown;
    try {
      await demoSwitchConfigPrefillPage.prepareCase();
      await use(demoSwitchConfigPrefillPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => demoSwitchConfigPrefillPage.cleanUpCase(),
      ]);
    }
  },
});
