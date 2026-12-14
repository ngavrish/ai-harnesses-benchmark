import { EcuProfileConfigListScrollPage } from '../pages/EcuProfileConfigListScrollPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CONFIG_LIST_SCROLL } from './ecuProfileConfigListScroll.w6.js';

/**
 * Фикстура кейса AA-900411-001: вход техником A, свои Custom ECM-конфигурации, ECM-файл и визард
 * "Create ECU Profile" на шаге "4. Select configuration" до теста; закрытие визарда без создания профиля,
 * удаление своих конфигураций и файла после теста.
 */
export const test = defineTest.extend<{ configListScrollPage: EcuProfileConfigListScrollPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора и тайм-аут (подготовка создаёт несколько конфигураций).
   */
  configListScrollPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CONFIG_LIST_SCROLL.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const configListScrollPage = new EcuProfileConfigListScrollPage(page, attempt);
    let prepareError: unknown;
    try {
      await configListScrollPage.prepareConfigListCase();
      await use(configListScrollPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => configListScrollPage.cleanUpConfigListCase(),
      ]);
    }
  },
});
