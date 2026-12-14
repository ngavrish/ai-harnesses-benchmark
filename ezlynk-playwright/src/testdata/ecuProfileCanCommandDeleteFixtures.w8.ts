import { EcuProfileCanCommandDeletePage } from '../pages/EcuProfileCanCommandDeletePage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_COMMAND_DELETE } from './ecuProfileCanCommandDelete.w8.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE } from './ecuProfileCanCommandsTable.w8-1.js';

/**
 * Фикстура кейса AA-900382-001: вход техником A, draft-копия "AA-900382 CAN" с меткой прогона
 * и CAN-командами "AA-900382 cmd 1"/"AA-900382 cmd 2", стартовая вкладка CAN; после теста —
 * удаление оставшихся команд и копии.
 */
export const test = defineTest.extend<{ canCommandDeletePage: EcuProfileCanCommandDeletePage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя копии.
   */
  canCommandDeletePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_COMMANDS_TABLE.testTimeoutMs);
    ECU_PROFILE_CAN_COMMAND_DELETE.runLabel.repeat = testInfo.repeatEachIndex;
    const deletePage = new EcuProfileCanCommandDeletePage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await deletePage.prepareCanCommandDeleteCase();
      prepared = true;
      await use(deletePage);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const stage = deletePage.preparationStage;
      prepareError = prepared
        ? error
        : new Error(`Preconditions не выполнены [этап=${stage}]: ${reason}`, { cause: error });
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => deletePage.removeRemainingCaseCommands(),
        () => deletePage.deleteOwnCopy(deletePage.deleteCaseProfileId),
      ]);
    }
  },
});
