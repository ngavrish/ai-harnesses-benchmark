import { EcuProfileCanRepeatRateSelectPage } from '../pages/EcuProfileCanRepeatRateSelectPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE } from './ecuProfileCanCommandsTable.w8-1.js';
import { ECU_PROFILE_CAN_REPEAT_RATE_SELECT } from './ecuProfileCanRepeatRateSelect.w8.js';

/**
 * Фикстура кейса AA-900394-001: вход техником A, копия "AA-900394 CAN" с меткой прогона без CAN-команд,
 * шаг "2. Add command" с заполненной строкой "Line 1"; после теста — закрытие визарда без сохранения и удаление
 * копии.
 */
export const test = defineTest.extend<{
  canRepeatRateSelectPage: EcuProfileCanRepeatRateSelectPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя копии.
   */
  canRepeatRateSelectPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_COMMANDS_TABLE.testTimeoutMs);
    ECU_PROFILE_CAN_REPEAT_RATE_SELECT.runLabel.repeat = testInfo.repeatEachIndex;
    const repeatRatePage = new EcuProfileCanRepeatRateSelectPage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await repeatRatePage.prepareCanRepeatRateCase();
      prepared = true;
      await use(repeatRatePage);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const stage = repeatRatePage.preparationStage;
      prepareError = prepared
        ? error
        : new Error(`Preconditions не выполнены [этап=${stage}]: ${reason}`, { cause: error });
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => repeatRatePage.closeWizardIfOpen(),
        () => repeatRatePage.deleteOwnCopy(repeatRatePage.repeatRateProfileId),
      ]);
    }
  },
});
