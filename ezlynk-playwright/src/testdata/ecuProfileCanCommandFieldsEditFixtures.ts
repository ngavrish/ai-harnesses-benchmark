import { EcuProfileCanCommandFieldsEditPage } from '../pages/EcuProfileCanCommandFieldsEditPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_COMMAND_FIELDS_EDIT } from './ecuProfileCanCommandFieldsEdit.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE } from './ecuProfileCanCommandsTable.js';

/**
 * Фикстура кейса AA-900399-001: вход техником A, копия "AA-900399 CAN" с меткой прогона и CAN-командой
 * "AA-900399 cmd", стартовая страница — страница команды; после теста — удаление команды и копии.
 * Копия на стенде создаётся в DRAFT (а не на PUBLIC, как в кейсе), поэтому открывается из DRAFT.
 */
export const test = defineTest.extend<{
  canCommandFieldsEditPage: EcuProfileCanCommandFieldsEditPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя копии.
   */
  canCommandFieldsEditPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_COMMANDS_TABLE.testTimeoutMs);
    ECU_PROFILE_CAN_COMMAND_FIELDS_EDIT.runLabel.repeat = testInfo.repeatEachIndex;
    const editPage = new EcuProfileCanCommandFieldsEditPage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await editPage.prepareCanCommandFieldsEditCase();
      prepared = true;
      await use(editPage);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const stage = editPage.preparationStage;
      prepareError = prepared
        ? error
        : new Error(`Preconditions не выполнены [этап=${stage}]: ${reason}`, { cause: error });
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => editPage.closeWizardIfOpen(),
        () => editPage.removeFieldsEditCommand(),
        () => editPage.deleteCaseProfile(editPage.fieldsProfileId),
      ]);
    }
  },
});
