import { EcuProfileCanRemoveMenuPage } from '../pages/EcuProfileCanRemoveMenuPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE } from './ecuProfileCanCommandsTable.w8-1.js';
import { ECU_PROFILE_CAN_REMOVE_MENU } from './ecuProfileCanRemoveMenu.w8.js';

/**
 * Фикстура кейса AA-900381-001: вход техником A, draft-копия "AA-900381 CAN" с меткой прогона
 * и CAN-командой "AA-900381 cmd", стартовая вкладка CAN; после теста — Cancel окна,
 * удаление команды и копии.
 */
export const test = defineTest.extend<{ canRemoveMenuPage: EcuProfileCanRemoveMenuPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя копии.
   */
  canRemoveMenuPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_COMMANDS_TABLE.testTimeoutMs);
    ECU_PROFILE_CAN_REMOVE_MENU.runLabel.repeat = testInfo.repeatEachIndex;
    const menuPage = new EcuProfileCanRemoveMenuPage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await menuPage.prepareCanRemoveMenuCase();
      prepared = true;
      await use(menuPage);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const stage = menuPage.preparationStage;
      prepareError = prepared
        ? error
        : new Error(`Preconditions не выполнены [этап=${stage}]: ${reason}`, { cause: error });
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => menuPage.removeCaseCommandAfterMenu(),
        () => menuPage.deleteOwnCopy(menuPage.removeMenuProfileId),
      ]);
    }
  },
});
