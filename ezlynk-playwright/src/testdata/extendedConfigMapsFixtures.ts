import { ExtendedConfigMapsPage } from '../pages/ExtendedConfigMapsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { EXTENDED_CONFIG_MAPS as data } from './extendedConfigMaps.js';

/**
 * Фикстуры кейса AA-900707-001: корень DRAFT папки Cal ID техника A со строкой профиля кейса (черновая
 * копия "AAT-REAL AA-900675 copy"). Cleanup: закрыть ECU Editor, вернуть записанные конфигурации,
 * удалить профиль кейса.
 */
export const test = defineTest.extend<{ extendedConfigMapsPage: ExtendedConfigMapsPage }>({
  /**
   * Выполняет Preconditions техника A, после теста — Cleanup кейса, в том числе после ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест со стартовой страницей профиля кейса.
   * @param testInfo — Данные теста: таймаут и номер повтора в имени профиля кейса.
   */
  extendedConfigMapsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    data.repeat.index = testInfo.repeatEachIndex;
    const extendedConfigMapsPage = new ExtendedConfigMapsPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await extendedConfigMapsPage.prepareCase();
      await use(extendedConfigMapsPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => extendedConfigMapsPage.cleanUpCase(),
      ]);
    }
  },
});
