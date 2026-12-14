import { EcuProfileCanNameValidationPage } from '../pages/EcuProfileCanNameValidationPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE } from './ecuProfileCanCommandsTable.w8-1.js';
import { ECU_PROFILE_CAN_NAME_VALIDATION } from './ecuProfileCanNameValidation.w8.js';

/**
 * Фикстура кейса AA-900385-001: вход техником A, draft-копия "AA-900385 CAN" с меткой прогона без CAN-команд,
 * открытый шаг "1. Add command"; после теста — закрытие визарда без сохранения и удаление копии.
 */
export const test = defineTest.extend<{
  canNameValidationPage: EcuProfileCanNameValidationPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя копии.
   */
  canNameValidationPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_COMMANDS_TABLE.testTimeoutMs);
    ECU_PROFILE_CAN_NAME_VALIDATION.runLabel.repeat = testInfo.repeatEachIndex;
    const validationPage = new EcuProfileCanNameValidationPage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await validationPage.prepareCanNameValidationCase();
      prepared = true;
      await use(validationPage);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const stage = validationPage.preparationStage;
      prepareError = prepared
        ? error
        : new Error(`Preconditions не выполнены [этап=${stage}]: ${reason}`, { cause: error });
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => validationPage.closeWizardIfOpen(),
        () => validationPage.deleteOwnCopy(validationPage.nameValidationProfileId),
      ]);
    }
  },
});
