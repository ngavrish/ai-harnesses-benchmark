import { EcuProfileCanCommandPageRemovePage } from '../pages/EcuProfileCanCommandPageRemovePage.w7-1.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_COMMAND_PAGE_REMOVE as data } from './ecuProfileCanCommandPageRemove.w7.js';

/**
 * Фикстура кейса AA-900402-001: вход техником A, копия профиля с двумя CAN-командами и страница команды
 * "AA-900402 cmd 1" до теста; удаление оставшихся команд и копии профиля после теста.
 */
export const test = defineTest.extend<{
  canCommandPageRemovePage: EcuProfileCanCommandPageRemovePage;
}>({
  /**
   * Готовит страницу CAN-команды и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: стенд медленный, тайм-аут увеличен.
   */
  canCommandPageRemovePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const pageRemovePage = new EcuProfileCanCommandPageRemovePage(page);
    let prepareError: unknown;
    try {
      await pageRemovePage.prepareCanCommandPageRemoveCase();
      await use(pageRemovePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => pageRemovePage.removeCaseCommands(),
        () => pageRemovePage.deleteCaseProfile(),
      ]);
    }
  },
});
