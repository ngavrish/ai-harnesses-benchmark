import { EcuProfileCanSingleLineNoDeletePage } from '../pages/EcuProfileCanSingleLineNoDeletePage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE } from './ecuProfileCanCommandsTable.w8-1.js';
import { ECU_PROFILE_CAN_SINGLE_LINE_NO_DELETE } from './ecuProfileCanSingleLineNoDelete.w8.js';

/**
 * Фикстура кейса AA-900393-001: вход техником A, копия "AA-900393 CAN" с меткой прогона без CAN-команд,
 * шаг "2. Add command" только со строкой "Line 1"; после теста — закрытие визарда без сохранения и удаление копии.
 */
export const test = defineTest.extend<{
  canSingleLineNoDeletePage: EcuProfileCanSingleLineNoDeletePage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя копии.
   */
  canSingleLineNoDeletePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_COMMANDS_TABLE.testTimeoutMs);
    ECU_PROFILE_CAN_SINGLE_LINE_NO_DELETE.runLabel.repeat = testInfo.repeatEachIndex;
    const singleLinePage = new EcuProfileCanSingleLineNoDeletePage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await singleLinePage.prepareCanSingleLineCase();
      prepared = true;
      await use(singleLinePage);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const stage = singleLinePage.preparationStage;
      prepareError = prepared
        ? error
        : new Error(`Preconditions не выполнены [этап=${stage}]: ${reason}`, { cause: error });
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => singleLinePage.closeWizardIfOpen(),
        () => singleLinePage.deleteOwnCopy(singleLinePage.singleLineProfileId),
      ]);
    }
  },
});
