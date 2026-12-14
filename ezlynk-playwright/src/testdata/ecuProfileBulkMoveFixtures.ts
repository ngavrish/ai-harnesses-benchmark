import { EcuProfileBulkMovePage } from '../pages/EcuProfileBulkMovePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900571-001: вход техником A, папка назначения и два тестовых элемента в корне
 * Cal ID до теста; возврат элементов в корень Cal ID и удаление своих папок после теста.
 */
export const test = defineTest.extend<{ bulkMovePage: EcuProfileBulkMovePage }>({
  /**
   * Готовит корень Cal ID кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  bulkMovePage: async ({ page }, use) => {
    const bulkMovePage = new EcuProfileBulkMovePage(page);
    try {
      await bulkMovePage.prepareBulkMove();
      await use(bulkMovePage);
    } finally {
      await cleanUpAll([
        () => bulkMovePage.closeMoveModalIfOpen(),
        () => bulkMovePage.restoreItemsToRoot(),
        () => bulkMovePage.removeMoveFolders(),
      ]);
    }
  },
});
