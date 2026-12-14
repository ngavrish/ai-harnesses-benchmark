import { EcuProfileCanAddLinePage } from '../pages/EcuProfileCanAddLinePage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_ADD_LINE } from './ecuProfileCanAddLine.w8.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE } from './ecuProfileCanCommandsTable.w8-1.js';

/**
 * Фикстура кейса AA-900387-001: вход техником A, копия "AA-900387 CAN" с меткой прогона без CAN-команд,
 * шаг "2. Add command" со строкой "Line 1"; после теста — закрытие визарда без сохранения и удаление копии.
 */
export const test = defineTest.extend<{
  canAddLinePage: EcuProfileCanAddLinePage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя копии.
   */
  canAddLinePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_COMMANDS_TABLE.testTimeoutMs);
    ECU_PROFILE_CAN_ADD_LINE.runLabel.repeat = testInfo.repeatEachIndex;
    const addLinePage = new EcuProfileCanAddLinePage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await addLinePage.prepareCanAddLineCase();
      prepared = true;
      await use(addLinePage);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const stage = addLinePage.preparationStage;
      prepareError = prepared
        ? error
        : new Error(`Preconditions не выполнены [этап=${stage}]: ${reason}`, { cause: error });
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => addLinePage.closeWizardIfOpen(),
        () => addLinePage.deleteOwnCopy(addLinePage.addLineProfileId),
      ]);
    }
  },
});
