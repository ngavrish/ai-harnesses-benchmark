import { EcuProfileNewViewDemoPage } from '../pages/EcuProfileNewViewDemoPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_ADD_WIZARD_PREFILL } from './ecuProfileAddWizardPrefill.js';

/**
 * Фикстура кейса AA-900274-001: вход техником A и открытая первая папка Cal ID вкладки PUBLIC;
 * после теста закрывает demo-визард крестиком без создания профиля.
 */
export const test = defineTest.extend<{ newViewDemoPage: EcuProfileNewViewDemoPage }>({
  /**
   * Готовит страницу папки Cal ID, после теста закрывает demo-визард и передаёт ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: вход ждёт список клиентов до 180 с.
   */
  newViewDemoPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_ADD_WIZARD_PREFILL.testTimeoutMs);
    const newViewDemoPage = new EcuProfileNewViewDemoPage(page);
    let prepareError: unknown;
    try {
      await newViewDemoPage.prepareCase();
      await use(newViewDemoPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => newViewDemoPage.closeWizard(),
      ]);
    }
  },
});
