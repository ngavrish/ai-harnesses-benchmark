import { SwitchMixedConfigPage } from '../pages/SwitchMixedConfigPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { SWITCH_MIXED_CONFIG as data } from './switchMixedConfig.js';
import { readRunTag } from './runData.js';

/**
 * Фикстуры кейса AA-900505-001: вкладка "BINARIES & CONFIGURATIONS" черновой копии "AAT-REAL pub 5"
 * техника A, для которой доступны своя Custom ECM и своя Extended TCM. Cleanup: закрыть ECU Editor,
 * вернуть исходные конфигурации, удалить профиль и конфигурации кейса.
 */
export const test = defineTest.extend<{ switchMixedConfigPage: SwitchMixedConfigPage }>({
  /**
   * Выполняет Preconditions техника A, после теста — Cleanup кейса, в том числе после ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест со стартовой вкладкой профиля кейса.
   * @param testInfo — Данные теста: таймаут и номер повтора в именах данных кейса.
   */
  switchMixedConfigPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    data.runLabel.suffix = `${readRunTag()}-r${testInfo.repeatEachIndex}`;
    const switchMixedConfigPage = new SwitchMixedConfigPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await switchMixedConfigPage.prepareMixedCase();
      await use(switchMixedConfigPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => switchMixedConfigPage.cleanUpMixedCase(),
      ]);
    }
  },
});
