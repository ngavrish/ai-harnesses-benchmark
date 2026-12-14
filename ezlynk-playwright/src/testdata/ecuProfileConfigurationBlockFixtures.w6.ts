import { EcuProfileConfigurationBlockPage } from '../pages/EcuProfileConfigurationBlockPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CONFIGURATION_BLOCK as data } from './ecuProfileConfigurationBlock.w6.js';

/**
 * Фикстура кейса AA-900347-001: Preconditions до теста (вход техником A, скачанные BIN-файлы, 5 профилей
 * кейса, стартовая вкладка "BINARIES & CONFIGURATIONS" профиля "AA-900347 ECM") и Cleanup после теста,
 * в том числе после ошибки.
 */
export const test = defineTest.extend<{
  configurationBlockPage: EcuProfileConfigurationBlockPage;
}>({
  /**
   * Готовит профили кейса; после теста закрывает дропдаун, удаляет профили прогона и скачанные файлы.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: тайм-аут и номер повтора в именах профилей.
   */
  configurationBlockPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    data.repeat.index = testInfo.repeatEachIndex;
    const configurationBlockPage = new EcuProfileConfigurationBlockPage(page);
    let prepareError: unknown;
    try {
      await configurationBlockPage.prepareConfigurationBlockCase();
      await use(configurationBlockPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => configurationBlockPage.cleanUpConfigurationBlockCase(),
      ]);
    }
  },
});
