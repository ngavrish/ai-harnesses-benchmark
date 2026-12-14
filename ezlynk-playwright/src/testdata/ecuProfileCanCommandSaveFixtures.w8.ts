import { EcuProfileCanCommandSavePage } from '../pages/EcuProfileCanCommandSavePage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_COMMAND_SAVE } from './ecuProfileCanCommandSave.w8.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE } from './ecuProfileCanCommandsTable.w8-1.js';

/**
 * Фикстура кейса AA-900396-001: вход техником A, копия "AA-900396 CAN" с меткой прогона без CAN-команд,
 * шаг "2. Add command" с заполненной строкой "Line 1"; после теста — закрытие визарда без сохранения,
 * удаление команды "AA-900396 cmd" и копии.
 */
export const test = defineTest.extend<{
  canCommandSavePage: EcuProfileCanCommandSavePage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя копии.
   */
  canCommandSavePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_COMMANDS_TABLE.testTimeoutMs);
    ECU_PROFILE_CAN_COMMAND_SAVE.runLabel.repeat = testInfo.repeatEachIndex;
    const savePage = new EcuProfileCanCommandSavePage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await savePage.prepareCanCommandSaveCase();
      prepared = true;
      await use(savePage);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const stage = savePage.preparationStage;
      prepareError = prepared
        ? error
        : new Error(`Preconditions не выполнены [этап=${stage}]: ${reason}`, { cause: error });
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => savePage.closeWizardIfOpen(),
        () => savePage.removeSavedCommand(),
        () => savePage.deleteOwnCopy(savePage.saveProfileId),
      ]);
    }
  },
});
