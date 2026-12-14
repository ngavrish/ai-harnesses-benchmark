import { EcuProfileCanDisclaimerRememberPage } from '../pages/EcuProfileCanDisclaimerRememberPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_DISCLAIMER_REMEMBER } from './ecuProfileCanDisclaimerRemember.w8.js';

/**
 * Фикстура кейса AA-900376-001: собственный техник с меткой прогона, профиль "AA-900376 CAN" с
 * командой "AA-900376 cmd", вкладка INFO с открытым "Disclaimer" до теста; Cleanup — удаление
 * команды и профиля, писем подтверждения и контекста техника A.
 */
export const test = defineTest.extend<{
  canDisclaimerRememberPage: EcuProfileCanDisclaimerRememberPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузер и страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имена данных.
   */
  canDisclaimerRememberPage: async ({ browser, page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_DISCLAIMER_REMEMBER.testTimeoutMs);
    ECU_PROFILE_CAN_DISCLAIMER_REMEMBER.runLabel.repeat = testInfo.repeatEachIndex;
    const casePage = new EcuProfileCanDisclaimerRememberPage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await casePage.prepareCanDisclaimerRememberCase(browser);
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
        () => casePage.closeSourceContext(),
        () => casePage.removeCaseCommand(),
        () => casePage.deleteOwnCopy(casePage.ownProfileId),
        () => casePage.registrant.cleanCase(),
      ]);
    }
  },
});
