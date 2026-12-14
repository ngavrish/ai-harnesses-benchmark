import { EcuProfileCanAddCommandStepPage } from '../pages/EcuProfileCanAddCommandStepPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_ADD_COMMAND_STEP } from './ecuProfileCanAddCommandStep.w8.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE } from './ecuProfileCanCommandsTable.w8-1.js';

/**
 * Фикстура кейса AA-900384-001: вход техником A, draft-копия "AA-900384 CAN" с меткой прогона без CAN-команд,
 * стартовая вкладка "CAN COMMANDS (0)"; после теста — закрытие визарда без сохранения и удаление копии.
 */
export const test = defineTest.extend<{
  canAddCommandStepPage: EcuProfileCanAddCommandStepPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя копии.
   */
  canAddCommandStepPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_COMMANDS_TABLE.testTimeoutMs);
    ECU_PROFILE_CAN_ADD_COMMAND_STEP.runLabel.repeat = testInfo.repeatEachIndex;
    const stepPage = new EcuProfileCanAddCommandStepPage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await stepPage.prepareCanAddCommandStepCase();
      prepared = true;
      await use(stepPage);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const stage = stepPage.preparationStage;
      prepareError = prepared
        ? error
        : new Error(`Preconditions не выполнены [этап=${stage}]: ${reason}`, { cause: error });
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => stepPage.closeWizardIfOpen(),
        () => stepPage.deleteOwnCopy(stepPage.addStepProfileId),
      ]);
    }
  },
});
