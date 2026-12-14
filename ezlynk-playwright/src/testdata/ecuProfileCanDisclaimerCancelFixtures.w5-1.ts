import { EcuProfileCanDisclaimerCancelPage } from '../pages/EcuProfileCanDisclaimerCancelPage.w5-1.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE } from './ecuProfileCanCommandsTable.w5-2.js';
import { ECU_PROFILE_CAN_DISCLAIMER_CANCEL } from './ecuProfileCanDisclaimerCancel.w5.js';

/**
 * Фикстура кейса AA-900374-001: вход техником A, копия "AA-900374 CAN" с меткой прогона, вкладка
 * INFO копии с открытым "Disclaimer" до теста; Cleanup — удаление копии.
 */
export const test = defineTest.extend<{
  canDisclaimerCancelPage: EcuProfileCanDisclaimerCancelPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя копии.
   */
  canDisclaimerCancelPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_COMMANDS_TABLE.testTimeoutMs);
    ECU_PROFILE_CAN_DISCLAIMER_CANCEL.runLabel.repeat = testInfo.repeatEachIndex;
    const canDisclaimerCancelPage = new EcuProfileCanDisclaimerCancelPage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await canDisclaimerCancelPage.prepareCanDisclaimerCancelCase();
      prepared = true;
      await use(canDisclaimerCancelPage);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const stage = canDisclaimerCancelPage.preparationStage;
      prepareError = prepared
        ? error
        : new Error(`Preconditions не выполнены [этап=${stage}]: ${reason}`, { cause: error });
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => canDisclaimerCancelPage.deleteCaseProfile(canDisclaimerCancelPage.caseProfileCopyId),
      ]);
    }
  },
});
