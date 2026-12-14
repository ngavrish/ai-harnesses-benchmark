import { EcuProfileCanDisclaimerPage } from '../pages/EcuProfileCanDisclaimerPage.w5-1.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE } from './ecuProfileCanCommandsTable.w5-2.js';
import { ECU_PROFILE_CAN_DISCLAIMER } from './ecuProfileCanDisclaimer.w5.js';

/**
 * Фикстура кейса AA-900373-001: вход техником A, копия "AA-900373 CAN" с меткой прогона и одной
 * CAN-командой, вкладка INFO копии до теста; Cleanup — Cancel, Accept, удаление команды и копии.
 */
export const test = defineTest.extend<{ canDisclaimerPage: EcuProfileCanDisclaimerPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя копии.
   */
  canDisclaimerPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_COMMANDS_TABLE.testTimeoutMs);
    ECU_PROFILE_CAN_DISCLAIMER.runLabel.repeat = testInfo.repeatEachIndex;
    const canDisclaimerPage = new EcuProfileCanDisclaimerPage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await canDisclaimerPage.prepareCanDisclaimerCase();
      prepared = true;
      await use(canDisclaimerPage);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const stage = canDisclaimerPage.preparationStage;
      prepareError = prepared
        ? error
        : new Error(`Preconditions не выполнены [этап=${stage}]: ${reason}`, { cause: error });
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => canDisclaimerPage.removeCaseCommandAfterDisclaimer(),
        () => canDisclaimerPage.deleteCaseProfile(canDisclaimerPage.caseProfileCopyId),
      ]);
    }
  },
});
