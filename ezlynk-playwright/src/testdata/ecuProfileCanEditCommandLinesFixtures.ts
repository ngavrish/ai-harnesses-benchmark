import { EcuProfileCanEditCommandLinesPage } from '../pages/EcuProfileCanEditCommandLinesPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE } from './ecuProfileCanCommandsTable.js';
import { ECU_PROFILE_CAN_EDIT_COMMAND_LINES } from './ecuProfileCanEditCommandLines.js';

/**
 * Фикстура кейса AA-900403-001: вход техником A, копия "AA-900403 CAN" с меткой прогона и CAN-командой
 * "AA-900403 cmd" из двух строк, стартовая страница — страница команды; после теста — "Cancel" окна
 * "EDIT COMMAND LINES", удаление команды и копии. Копия на стенде создаётся в DRAFT (а не на PUBLIC, как в кейсе).
 */
export const test = defineTest.extend<{
  canEditCommandLinesPage: EcuProfileCanEditCommandLinesPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя копии.
   */
  canEditCommandLinesPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_COMMANDS_TABLE.testTimeoutMs);
    ECU_PROFILE_CAN_EDIT_COMMAND_LINES.runLabel.repeat = testInfo.repeatEachIndex;
    const linesPage = new EcuProfileCanEditCommandLinesPage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await linesPage.prepareCanEditCommandLinesCase();
      prepared = true;
      await use(linesPage);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const stage = linesPage.preparationStage;
      prepareError = prepared
        ? error
        : new Error(`Preconditions не выполнены [этап=${stage}]: ${reason}`, { cause: error });
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => linesPage.closeEditLinesModalIfOpen(),
        () => linesPage.closeWizardIfOpen(),
        () => linesPage.removeEditLinesCommand(),
        () => linesPage.deleteCaseProfile(linesPage.editLinesProfileId),
      ]);
    }
  },
});
