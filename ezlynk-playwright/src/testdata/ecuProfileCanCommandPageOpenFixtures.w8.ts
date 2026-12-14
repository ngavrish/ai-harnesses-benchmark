import { EcuProfileCanCommandPageOpenPage } from '../pages/EcuProfileCanCommandPageOpenPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_COMMAND_PAGE_OPEN } from './ecuProfileCanCommandPageOpen.w8.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE } from './ecuProfileCanCommandsTable.w8-1.js';

/**
 * Фикстура кейса AA-900397-001: вход техником A, копия "AA-900397 CAN" с меткой прогона и единственной
 * CAN-командой "AA-900397 cmd", стартовая вкладка "CAN COMMANDS (1)"; после теста — удаление команды и копии.
 */
export const test = defineTest.extend<{
  canCommandPageOpenPage: EcuProfileCanCommandPageOpenPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя копии.
   */
  canCommandPageOpenPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_COMMANDS_TABLE.testTimeoutMs);
    ECU_PROFILE_CAN_COMMAND_PAGE_OPEN.runLabel.repeat = testInfo.repeatEachIndex;
    const openPage = new EcuProfileCanCommandPageOpenPage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await openPage.prepareCanCommandPageOpenCase();
      prepared = true;
      await use(openPage);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const stage = openPage.preparationStage;
      prepareError = prepared
        ? error
        : new Error(`Preconditions не выполнены [этап=${stage}]: ${reason}`, { cause: error });
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => openPage.closeWizardIfOpen(),
        () => openPage.removePageOpenCommand(),
        () => openPage.deleteOwnCopy(openPage.pageOpenProfileId),
      ]);
    }
  },
});
