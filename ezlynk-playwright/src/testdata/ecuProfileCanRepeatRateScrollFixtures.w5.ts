import { EcuProfileCanRepeatRateScrollPage } from '../pages/EcuProfileCanRepeatRateScrollPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE } from './ecuProfileCanCommandsTable.w5-2.js';
import { ECU_PROFILE_CAN_REPEAT_RATE_SCROLL } from './ecuProfileCanRepeatRateScroll.w5.js';

/**
 * Фикстура кейса AA-900395-001: вход техником A, копия "AA-900395 CAN" с меткой прогона, визард
 * "+ Add command" на шаге "2. Add command" с заполненной строкой "Line 1"; Cleanup — закрыть визард
 * без сохранения и удалить копию.
 */
export const test = defineTest.extend<{
  canRepeatRateScrollPage: EcuProfileCanRepeatRateScrollPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя копии.
   */
  canRepeatRateScrollPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_COMMANDS_TABLE.testTimeoutMs);
    ECU_PROFILE_CAN_REPEAT_RATE_SCROLL.runLabel.repeat = testInfo.repeatEachIndex;
    const canRepeatRateScrollPage = new EcuProfileCanRepeatRateScrollPage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await canRepeatRateScrollPage.prepareCanRepeatRateScrollCase();
      prepared = true;
      await use(canRepeatRateScrollPage);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const stage = canRepeatRateScrollPage.preparationStage;
      prepareError = prepared
        ? error
        : new Error(`Preconditions не выполнены [этап=${stage}]: ${reason}`, { cause: error });
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => canRepeatRateScrollPage.cleanUpRateScrollCase(),
      ]);
    }
  },
});
