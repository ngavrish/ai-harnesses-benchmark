import { EcuProfileCanCommandsTablePage } from '../pages/EcuProfileCanCommandsTablePage.w5.js';
import { test as defineTest } from '../uiFixtures.w5.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE } from './ecuProfileCanCommandsTable.w5-1.js';

/**
 * Фикстура кейса AA-900370-001: вход техником A, публичная копия профиля с двумя CAN-командами и её
 * вкладка INFO до теста; удаление CAN-команд и копии профиля после теста.
 */
export const test = defineTest.extend<{ canCommandsTablePage: EcuProfileCanCommandsTablePage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя копии.
   */
  canCommandsTablePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_COMMANDS_TABLE.testTimeoutMs);
    ECU_PROFILE_CAN_COMMANDS_TABLE.runLabel.repeat = testInfo.repeatEachIndex;
    const canCommandsTablePage = new EcuProfileCanCommandsTablePage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await canCommandsTablePage.prepareCanCommandsTableCase();
      prepared = true;
      await use(canCommandsTablePage);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const stage = canCommandsTablePage.preparationStage;
      prepareError = prepared
        ? error
        : new Error(`Preconditions не выполнены [этап=${stage}]: ${reason}`, { cause: error });
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => canCommandsTablePage.removeCaseCommands(),
        () => canCommandsTablePage.deleteOwnProfiles('public'),
        () => canCommandsTablePage.deleteOwnProfiles('draft'),
      ]);
    }
  },
});
