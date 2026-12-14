import { EcuProfileCanFirstLineFieldsPage } from '../pages/EcuProfileCanFirstLineFieldsPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE } from './ecuProfileCanCommandsTable.w8-1.js';
import { ECU_PROFILE_CAN_FIRST_LINE_FIELDS } from './ecuProfileCanFirstLineFields.w8.js';

/**
 * Фикстура кейса AA-900386-001: вход техником A, draft-копия "AA-900386 CAN" с меткой прогона без CAN-команд,
 * шаг "1. Add command" с введённым NAME; после теста — закрытие визарда без сохранения и удаление копии.
 */
export const test = defineTest.extend<{
  canFirstLineFieldsPage: EcuProfileCanFirstLineFieldsPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя копии.
   */
  canFirstLineFieldsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_COMMANDS_TABLE.testTimeoutMs);
    ECU_PROFILE_CAN_FIRST_LINE_FIELDS.runLabel.repeat = testInfo.repeatEachIndex;
    const fieldsPage = new EcuProfileCanFirstLineFieldsPage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await fieldsPage.prepareCanFirstLineFieldsCase();
      prepared = true;
      await use(fieldsPage);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const stage = fieldsPage.preparationStage;
      prepareError = prepared
        ? error
        : new Error(`Preconditions не выполнены [этап=${stage}]: ${reason}`, { cause: error });
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => fieldsPage.closeWizardIfOpen(),
        () => fieldsPage.deleteOwnCopy(fieldsPage.firstLineProfileId),
      ]);
    }
  },
});
