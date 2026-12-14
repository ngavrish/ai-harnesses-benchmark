import { EcuProfileCanDisclaimerRepeatPage } from '../pages/EcuProfileCanDisclaimerRepeatPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE } from './ecuProfileCanCommandsTable.w5-2.js';
import { ECU_PROFILE_CAN_DISCLAIMER_REPEAT } from './ecuProfileCanDisclaimerRepeat.w5.js';

/**
 * Фикстура кейса AA-900375-001: вход техником A, копия "AA-900375 CAN" с командой "AA-900375 cmd",
 * вкладка INFO копии с открытым "Disclaimer" до теста; Cleanup — "Accept", удаление команды и копии.
 */
export const test = defineTest.extend<{
  canDisclaimerRepeatPage: EcuProfileCanDisclaimerRepeatPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имена копии и команды.
   */
  canDisclaimerRepeatPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_COMMANDS_TABLE.testTimeoutMs);
    ECU_PROFILE_CAN_DISCLAIMER_REPEAT.runLabel.repeat = testInfo.repeatEachIndex;
    const canDisclaimerRepeatPage = new EcuProfileCanDisclaimerRepeatPage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await canDisclaimerRepeatPage.prepareCanDisclaimerRepeatCase();
      prepared = true;
      await use(canDisclaimerRepeatPage);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const stage = canDisclaimerRepeatPage.preparationStage;
      prepareError = prepared
        ? error
        : new Error(`Preconditions не выполнены [этап=${stage}]: ${reason}`, { cause: error });
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => canDisclaimerRepeatPage.removeRepeatCaseCommand(),
        () => canDisclaimerRepeatPage.deleteCaseProfile(canDisclaimerRepeatPage.caseProfileCopyId),
      ]);
    }
  },
});
