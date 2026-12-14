import { SwitchExtendedConfigPage } from '../pages/SwitchExtendedConfigPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { SWITCH_EXTENDED_CONFIG as data } from './switchExtendedConfig.js';
import { readRunTag } from './runData.js';

/**
 * Фикстуры кейса AA-900499-001: вкладка "BINARIES & CONFIGURATIONS" черновой копии "AAT-REAL pub 5"
 * техника A со своими Extended-конфигурациями ECM и TCM. Cleanup: закрыть ECU Editor, вернуть исходные
 * конфигурации, удалить профиль и конфигурации кейса.
 */
export const test = defineTest.extend<{ switchExtendedPage: SwitchExtendedConfigPage }>({
  /**
   * Выполняет Preconditions техника A, после теста — Cleanup кейса, в том числе после ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест со стартовой вкладкой профиля кейса.
   * @param testInfo — Данные теста: таймаут и номер повтора в именах данных кейса.
   */
  switchExtendedPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    data.runLabel.suffix = `${readRunTag()}-r${testInfo.repeatEachIndex}`;
    const switchExtendedPage = new SwitchExtendedConfigPage(page);
    let failure: unknown;
    try {
      await switchExtendedPage.prepareExtendedCase();
      await use(switchExtendedPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => switchExtendedPage.cleanUpExtendedCase(),
      ]);
    }
  },
});
