import { EcuProfileCanCommandDraftBreadcrumbsPage } from '../pages/EcuProfileCanCommandDraftBreadcrumbsPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_COMMAND_DRAFT_BREADCRUMBS } from './ecuProfileCanCommandDraftBreadcrumbs.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE } from './ecuProfileCanCommandsTable.js';

/**
 * Фикстура кейса AA-900398-002: вход техником A, draft-копия "AA-900398 CAN" с меткой прогона
 * и командой "AA-900398 cmd", стартовая страница — страница команды; удаление команды и копии после теста.
 */
export const test = defineTest.extend<{
  canCommandDraftBreadcrumbsPage: EcuProfileCanCommandDraftBreadcrumbsPage;
}>({
  /**
   * Выполняет Preconditions кейса и Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: номер повтора входит в имя копии.
   */
  canCommandDraftBreadcrumbsPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(ECU_PROFILE_CAN_COMMANDS_TABLE.testTimeoutMs);
    ECU_PROFILE_CAN_COMMAND_DRAFT_BREADCRUMBS.runLabel.repeat = testInfo.repeatEachIndex;
    const draftPage = new EcuProfileCanCommandDraftBreadcrumbsPage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await draftPage.prepareCanCommandDraftBreadcrumbsCase();
      prepared = true;
      await use(draftPage);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const stage = draftPage.preparationStage;
      prepareError = prepared
        ? error
        : new Error(`Preconditions не выполнены [этап=${stage}]: ${reason}`, { cause: error });
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => draftPage.removeCommandBreadcrumbsCommand(),
        () => draftPage.deleteBreadcrumbsCaseProfile(),
      ]);
    }
  },
});
