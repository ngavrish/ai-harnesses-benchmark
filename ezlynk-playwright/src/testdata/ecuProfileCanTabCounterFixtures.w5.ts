import { EcuProfileCanTabCounterPage } from '../pages/EcuProfileCanTabCounterPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE } from './ecuProfileCanCommandsTable.w5-1.js';
import { ECU_PROFILE_CAN_TAB_COUNTER } from './ecuProfileCanTabCounter.js';

/**
 * Фикстура кейса AA-900372-001: вход техником A, копии "CAN-EMPTY-372" и "CAN-TWO-372" с меткой
 * прогона и вкладка INFO первой до теста; удаление обеих копий после теста.
 */
export const test = defineTest.extend<{ canTabCounterPage: EcuProfileCanTabCounterPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имена копий.
   */
  canTabCounterPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_COMMANDS_TABLE.testTimeoutMs);
    ECU_PROFILE_CAN_TAB_COUNTER.runLabel.repeat = testInfo.repeatEachIndex;
    const canTabCounterPage = new EcuProfileCanTabCounterPage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await canTabCounterPage.prepareCanTabCounterCase();
      prepared = true;
      await use(canTabCounterPage);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const stage = canTabCounterPage.preparationStage;
      prepareError = prepared
        ? error
        : new Error(`Preconditions не выполнены [этап=${stage}]: ${reason}`, { cause: error });
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => canTabCounterPage.deleteCaseProfile(canTabCounterPage.twoProfileId),
        () => canTabCounterPage.deleteCaseProfile(canTabCounterPage.emptyProfileId),
      ]);
    }
  },
});
