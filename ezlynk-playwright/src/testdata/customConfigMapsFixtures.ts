import { CustomConfigMapsPage } from '../pages/CustomConfigMapsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { CUSTOM_CONFIG_MAPS as data } from './customConfigMaps.js';

/**
 * Фикстуры кейса AA-900708-001: корень DRAFT папки Cal ID техника A со строкой профиля кейса (черновая
 * копия "AAT-REAL AA-900675 copy") и своей custom ECM-конфигурацией. Cleanup: закрыть ECU Editor, вернуть
 * записанные конфигурации, удалить профиль и конфигурацию кейса.
 */
export const test = defineTest.extend<{ customConfigMapsPage: CustomConfigMapsPage }>({
  /**
   * Выполняет Preconditions техника A, после теста — Cleanup кейса, в том числе после ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест со стартовой страницей профиля кейса.
   * @param testInfo — Данные теста: таймаут и номер повтора в именах данных кейса.
   */
  customConfigMapsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    data.repeat.index = testInfo.repeatEachIndex;
    const customConfigMapsPage = new CustomConfigMapsPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await customConfigMapsPage.prepareCase();
      await use(customConfigMapsPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => customConfigMapsPage.cleanUpCase(),
      ]);
    }
  },
});
