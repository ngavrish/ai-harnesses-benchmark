import { SwitchNoConfigPage } from '../pages/SwitchNoConfigPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { SWITCH_NO_CONFIG as data } from './switchNoConfig.js';
import { readRunTag } from './runData.js';

/**
 * Фикстуры кейса AA-900503-001: вкладка "BINARIES & CONFIGURATIONS" черновой копии "AAT-REAL pub 5"
 * техника A с выбранными конфигурациями. Cleanup: закрыть ECU Editor, вернуть исходные конфигурации,
 * удалить профиль кейса.
 */
export const test = defineTest.extend<{ switchNoConfigPage: SwitchNoConfigPage }>({
  /**
   * Выполняет Preconditions техника A, после теста — Cleanup кейса, в том числе после ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест со стартовой вкладкой профиля кейса.
   * @param testInfo — Данные теста: таймаут и номер повтора в имени профиля кейса.
   */
  switchNoConfigPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    data.runLabel.suffix = `${readRunTag()}-r${testInfo.repeatEachIndex}`;
    const switchNoConfigPage = new SwitchNoConfigPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await switchNoConfigPage.prepareNoConfigCase();
      await use(switchNoConfigPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => switchNoConfigPage.cleanUpNoConfigCase(),
      ]);
    }
  },
});
