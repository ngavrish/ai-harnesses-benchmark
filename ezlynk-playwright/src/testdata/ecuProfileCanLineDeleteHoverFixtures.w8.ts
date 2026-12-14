import { EcuProfileCanLineDeleteHoverPage } from '../pages/EcuProfileCanLineDeleteHoverPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE } from './ecuProfileCanCommandsTable.w8-1.js';
import { ECU_PROFILE_CAN_LINE_DELETE_HOVER } from './ecuProfileCanLineDeleteHover.w8.js';

/**
 * Фикстура кейса AA-900392-001: вход техником A, копия "AA-900392 CAN" с меткой прогона без CAN-команд,
 * шаг "2. Add command" со строками "Line 1" и "Line 2"; после теста — закрытие визарда без сохранения и
 * удаление копии.
 */
export const test = defineTest.extend<{
  canLineDeleteHoverPage: EcuProfileCanLineDeleteHoverPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя копии.
   */
  canLineDeleteHoverPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_COMMANDS_TABLE.testTimeoutMs);
    ECU_PROFILE_CAN_LINE_DELETE_HOVER.runLabel.repeat = testInfo.repeatEachIndex;
    const lineDeletePage = new EcuProfileCanLineDeleteHoverPage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await lineDeletePage.prepareCanLineDeleteHoverCase();
      prepared = true;
      await use(lineDeletePage);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const stage = lineDeletePage.preparationStage;
      prepareError = prepared
        ? error
        : new Error(`Preconditions не выполнены [этап=${stage}]: ${reason}`, { cause: error });
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => lineDeletePage.closeWizardIfOpen(),
        () => lineDeletePage.deleteOwnCopy(lineDeletePage.lineDeleteProfileId),
      ]);
    }
  },
});
