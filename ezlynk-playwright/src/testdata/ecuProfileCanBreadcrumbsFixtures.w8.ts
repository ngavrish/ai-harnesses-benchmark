import { EcuProfileCanBreadcrumbsPage } from '../pages/EcuProfileCanBreadcrumbsPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_BREADCRUMBS } from './ecuProfileCanBreadcrumbs.w8.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE } from './ecuProfileCanCommandsTable.w8-1.js';

/**
 * Фикстура кейса AA-900378-001: вход техником A, публичная копия "AA-900378 CAN" с меткой прогона
 * и одной CAN-командой, стартовая вкладка "CAN COMMANDS (1)"; удаление команды и копии после теста.
 */
export const test = defineTest.extend<{ canBreadcrumbsPage: EcuProfileCanBreadcrumbsPage }>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя копии.
   */
  canBreadcrumbsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_COMMANDS_TABLE.testTimeoutMs);
    ECU_PROFILE_CAN_BREADCRUMBS.runLabel.repeat = testInfo.repeatEachIndex;
    const canBreadcrumbsPage = new EcuProfileCanBreadcrumbsPage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await canBreadcrumbsPage.prepareCanBreadcrumbsCase();
      prepared = true;
      await use(canBreadcrumbsPage);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const stage = canBreadcrumbsPage.preparationStage;
      prepareError = prepared
        ? error
        : new Error(`Preconditions не выполнены [этап=${stage}]: ${reason}`, { cause: error });
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => canBreadcrumbsPage.removeBreadcrumbsCaseCommand(),
        () => canBreadcrumbsPage.deleteBreadcrumbsCaseProfile(),
      ]);
    }
  },
});
