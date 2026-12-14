import { DefaultConfigMapsPage } from '../pages/DefaultConfigMapsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { DEFAULT_CONFIG_MAPS as data } from './defaultConfigMaps.js';

/**
 * Фикстуры кейса AA-900706-001: корень DRAFT папки Cal ID техника A со строкой профиля кейса (черновая
 * копия "AAT-REAL AA-900675 copy" на Extended ECM). Cleanup: закрыть ECU Editor, вернуть записанные
 * конфигурации, удалить профиль кейса.
 */
export const test = defineTest.extend<{ defaultConfigMapsPage: DefaultConfigMapsPage }>({
  /**
   * Выполняет Preconditions техника A, после теста — Cleanup кейса, в том числе после ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест со стартовой страницей профиля кейса.
   * @param testInfo — Данные теста: таймаут и номер повтора в имени профиля кейса.
   */
  defaultConfigMapsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    data.repeat.index = testInfo.repeatEachIndex;
    const defaultConfigMapsPage = new DefaultConfigMapsPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await defaultConfigMapsPage.prepareCase();
      await use(defaultConfigMapsPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => defaultConfigMapsPage.cleanUpCase(),
      ]);
    }
  },
});
