import { EcuProfileCanLinesScrollPage } from '../pages/EcuProfileCanLinesScrollPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE } from './ecuProfileCanCommandsTable.w8-1.js';
import { ECU_PROFILE_CAN_LINES_SCROLL } from './ecuProfileCanLinesScroll.w8.js';

/**
 * Фикстура кейса AA-900390-001: вход техником A, копия "AA-900390 CAN" с меткой прогона без CAN-команд,
 * шаг "2. Add command" со строками до "Line N" без скролла; после теста — закрытие визарда без сохранения
 * и удаление копии.
 */
export const test = defineTest.extend<{
  canLinesScrollPage: EcuProfileCanLinesScrollPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя копии.
   */
  canLinesScrollPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_COMMANDS_TABLE.testTimeoutMs);
    ECU_PROFILE_CAN_LINES_SCROLL.runLabel.repeat = testInfo.repeatEachIndex;
    const linesScrollPage = new EcuProfileCanLinesScrollPage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await linesScrollPage.prepareCanLinesScrollCase();
      prepared = true;
      await use(linesScrollPage);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const stage = linesScrollPage.preparationStage;
      prepareError = prepared
        ? error
        : new Error(`Preconditions не выполнены [этап=${stage}]: ${reason}`, { cause: error });
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => linesScrollPage.closeWizardIfOpen(),
        () => linesScrollPage.deleteOwnCopy(linesScrollPage.linesScrollProfileId),
      ]);
    }
  },
});
