import { NoConfigMapsPage } from '../pages/NoConfigMapsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { NO_CONFIG_MAPS as data } from './noConfigMaps.js';

/**
 * Фикстуры кейса AA-900709-001: корень DRAFT папки Cal ID техника A со строкой профиля кейса (черновая
 * копия "AAT-REAL AA-900675 copy"). Cleanup: закрыть ECU Editor, вернуть записанные конфигурации,
 * удалить профиль кейса.
 */
export const test = defineTest.extend<{ noConfigMapsPage: NoConfigMapsPage }>({
  /**
   * Выполняет Preconditions техника A, после теста — Cleanup кейса, в том числе после ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест со стартовой страницей профиля кейса.
   * @param testInfo — Данные теста: таймаут и номер повтора в имени профиля кейса.
   */
  noConfigMapsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    data.repeat.index = testInfo.repeatEachIndex;
    const noConfigMapsPage = new NoConfigMapsPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await noConfigMapsPage.prepareCase();
      await use(noConfigMapsPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => noConfigMapsPage.cleanUpCase(),
      ]);
    }
  },
});
