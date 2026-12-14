import { EcuProfileCanCommandNameSortPage } from '../pages/EcuProfileCanCommandNameSortPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { ECU_PROFILE_CAN_COMMAND_NAME_SORT as data } from './ecuProfileCanCommandNameSort.w6.js';

/**
 * Фикстура кейса AA-900380-001: вход техником A, копия профиля с тремя CAN-командами до теста;
 * удаление CAN-команд и копии профиля после теста.
 */
export const test = defineTest.extend<{
  canCommandNameSortPage: EcuProfileCanCommandNameSortPage;
}>({
  /**
   * Готовит вкладку "CAN COMMANDS (3)" и выполняет Cleanup кейса даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута: подготовка и Cleanup идут через медленный веб стенда.
   */
  canCommandNameSortPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const sortPage = new EcuProfileCanCommandNameSortPage(page);
    let prepareError: unknown;
    try {
      await sortPage.prepareCommandNameSortCase();
      await use(sortPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => sortPage.removeSortCommands(),
        () => sortPage.deleteSortProfile(),
      ]);
    }
  },
});
