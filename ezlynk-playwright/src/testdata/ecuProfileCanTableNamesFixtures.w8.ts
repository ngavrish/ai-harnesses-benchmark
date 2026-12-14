import { EcuProfileCanTableNamesPage } from '../pages/EcuProfileCanTableNamesPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE } from './ecuProfileCanCommandsTable.w8-1.js';
import { ECU_PROFILE_CAN_TABLE_NAMES } from './ecuProfileCanTableNames.w8.js';

/**
 * Фикстура кейса AA-900379-001: вход техником A, draft-копия "AA-900379 CAN" с меткой прогона
 * и тремя CAN-командами, стартовая вкладка INFO; удаление команд и копии после теста.
 */
export const test = defineTest.extend<{ canTableNamesPage: EcuProfileCanTableNamesPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя копии.
   */
  canTableNamesPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_COMMANDS_TABLE.testTimeoutMs);
    ECU_PROFILE_CAN_TABLE_NAMES.runLabel.repeat = testInfo.repeatEachIndex;
    const namesPage = new EcuProfileCanTableNamesPage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await namesPage.prepareCanTableNamesCase();
      prepared = true;
      await use(namesPage);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const stage = namesPage.preparationStage;
      prepareError = prepared
        ? error
        : new Error(`Preconditions не выполнены [этап=${stage}]: ${reason}`, { cause: error });
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => namesPage.removeTableNamesCommands(),
        () => namesPage.deleteOwnCopy(namesPage.namesProfileId),
      ]);
    }
  },
});
