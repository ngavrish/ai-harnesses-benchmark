import { EcuProfileBulkMoveModalPage } from '../pages/EcuProfileBulkMoveModalPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900569-001: вход техником A и три тестовые папки с папкой назначения в корне
 * Cal ID до теста; "Cancel" в окне перемещения, снятие чекбоксов и удаление своих папок после теста.
 */
export const test = defineTest.extend<{ bulkMoveModalPage: EcuProfileBulkMoveModalPage }>({
  /**
   * Готовит корень Cal ID кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  bulkMoveModalPage: async ({ page }, use) => {
    const bulkMoveModalPage = new EcuProfileBulkMoveModalPage(page);
    try {
      await bulkMoveModalPage.prepareBulkMoveModal();
      await use(bulkMoveModalPage);
    } finally {
      await cleanUpAll([
        () => bulkMoveModalPage.closeMoveModalIfOpen(),
        () => bulkMoveModalPage.clearCaseSelection(),
        () => bulkMoveModalPage.removeCreatedFolders(),
      ]);
    }
  },
});
