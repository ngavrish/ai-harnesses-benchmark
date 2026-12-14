import { SwitchDefaultConfigPage } from '../pages/SwitchDefaultConfigPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { SWITCH_DEFAULT_CONFIG as data } from './switchDefaultConfig.js';
import { readRunTag } from './runData.js';

/**
 * Фикстуры кейса AA-900501-001: вкладка "BINARIES & CONFIGURATIONS" черновой копии "AAT-REAL pub 5"
 * техника A, переведённой с Default-конфигураций на "No configuration". Cleanup: закрыть ECU Editor,
 * вернуть исходные конфигурации, удалить профиль кейса.
 */
export const test = defineTest.extend<{ switchDefaultConfigPage: SwitchDefaultConfigPage }>({
  /**
   * Выполняет Preconditions техника A, после теста — Cleanup кейса, в том числе после ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест со стартовой вкладкой профиля кейса.
   * @param testInfo — Данные теста: таймаут и номер повтора в имени профиля кейса.
   */
  switchDefaultConfigPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    data.runLabel.suffix = `${readRunTag()}-r${testInfo.repeatEachIndex}`;
    const switchDefaultConfigPage = new SwitchDefaultConfigPage(page, testInfo.repeatEachIndex);
    let failure: unknown;
    try {
      await switchDefaultConfigPage.prepareDefaultCase();
      await use(switchDefaultConfigPage);
    } catch (error) {
      failure = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (failure) throw failure;
        },
        () => switchDefaultConfigPage.cleanUpNoConfigCase(),
      ]);
    }
  },
});
