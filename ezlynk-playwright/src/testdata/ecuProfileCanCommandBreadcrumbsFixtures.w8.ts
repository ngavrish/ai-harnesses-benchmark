import { EcuProfileCanCommandBreadcrumbsPage } from '../pages/EcuProfileCanCommandBreadcrumbsPage.w8.js';
import { test as defineTest } from '../uiFixtures.w8-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_COMMAND_BREADCRUMBS } from './ecuProfileCanCommandBreadcrumbs.w8.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE } from './ecuProfileCanCommandsTable.w8-1.js';

/**
 * Фикстура кейса AA-900398-001: вход техником A, публичная копия "AA-900398 CAN" с меткой прогона
 * и командой "AA-900398 cmd", стартовая страница — страница команды. После теста через UI удаляются
 * только команда и копия этого прогона (копия — по своему id); чужие профили не трогаются.
 */
export const test = defineTest.extend<{
  canCommandBreadcrumbsPage: EcuProfileCanCommandBreadcrumbsPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя копии.
   */
  canCommandBreadcrumbsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_COMMANDS_TABLE.testTimeoutMs);
    ECU_PROFILE_CAN_COMMAND_BREADCRUMBS.runLabel.repeat = testInfo.repeatEachIndex;
    const canCommandBreadcrumbsPage = new EcuProfileCanCommandBreadcrumbsPage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await canCommandBreadcrumbsPage.prepareCanCommandBreadcrumbsCase();
      prepared = true;
      await use(canCommandBreadcrumbsPage);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const stage = canCommandBreadcrumbsPage.preparationStage;
      prepareError = prepared
        ? error
        : new Error(`Preconditions не выполнены [этап=${stage}]: ${reason}`, { cause: error });
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => canCommandBreadcrumbsPage.removeCommandBreadcrumbsCommand(),
        () => canCommandBreadcrumbsPage.deleteBreadcrumbsCaseProfile(),
      ]);
    }
  },
});
