import { EcuProfileCanDisclaimerSavedPage } from '../pages/EcuProfileCanDisclaimerSavedPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_DISCLAIMER_SAVED } from './ecuProfileCanDisclaimerSaved.js';

/**
 * Фикстура кейса AA-900377-001: собственный техник с меткой прогона и флагом компании = 1, профиль
 * "AA-900377 CAN" с командой "AA-900377 cmd", стартовая вкладка INFO до теста; Cleanup — удаление
 * команды и профиля, писем подтверждения и контекста техника A.
 */
export const test = defineTest.extend<{
  canDisclaimerSavedPage: EcuProfileCanDisclaimerSavedPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузер и страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имена данных.
   */
  canDisclaimerSavedPage: async ({ browser, page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_DISCLAIMER_SAVED.testTimeoutMs);
    ECU_PROFILE_CAN_DISCLAIMER_SAVED.runLabel.repeat = testInfo.repeatEachIndex;
    const casePage = new EcuProfileCanDisclaimerSavedPage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await casePage.prepareCanDisclaimerSavedCase(browser);
      prepared = true;
      await use(casePage);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const stage = casePage.preparationStage;
      prepareError = prepared
        ? error
        : new Error(`Preconditions не выполнены [этап=${stage}]: ${reason}`, { cause: error });
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => casePage.closeEcmSourceContext(),
        () => casePage.removeSavedCaseCommand(),
        () => casePage.deleteCaseProfile(casePage.savedCaseProfileId),
        () => casePage.signUp.cleanCase(),
      ]);
    }
  },
});
