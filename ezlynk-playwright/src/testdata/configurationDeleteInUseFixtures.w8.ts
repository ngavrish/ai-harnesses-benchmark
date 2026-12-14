import { ConfigurationDeleteInUsePage } from '../pages/ConfigurationDeleteInUsePage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { CONFIGURATION_DELETE_IN_USE as data } from './configurationDeleteInUse.w8.js';

/**
 * Фикстура кейса AA-900666-001: до теста (Preconditions) входит техником A, создаёт свою
 * Custom ECM-конфигурацию и черновую копию профиля на ней и открывает страницу конфигурации; после теста
 * (Cleanup) закрывает информационное окно, если оно открыто, удаляет свою копию, затем конфигурацию.
 */
export const test = defineTest.extend<{
  configurationDeleteInUsePage: ConfigurationDeleteInUsePage;
}>({
  /**
   * Готовит стартовую страницу и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: срок теста и номер повтора для имён.
   */
  configurationDeleteInUsePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const attempt = testInfo.repeatEachIndex + testInfo.retry * 100;
    const inUsePage = new ConfigurationDeleteInUsePage(page, attempt);
    let prepareError: unknown;
    try {
      await inUsePage.prepareInUseCase();
      await use(inUsePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => inUsePage.closeOpenInfoModal(),
        () => inUsePage.deleteCaseCopy(),
        () => inUsePage.deleteCustomConfig(),
      ]);
    }
  },
});
