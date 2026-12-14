import { EcuProfileDragMovePage } from '../pages/EcuProfileDragMovePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900574-001: вход техником A, папка назначения и три тестовых элемента в корне
 * Cal ID до теста; возврат элементов в корень Cal ID и удаление своих папок после теста.
 */
export const test = defineTest.extend<{ dragMovePage: EcuProfileDragMovePage }>({
  /**
   * Готовит корень Cal ID кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  dragMovePage: async ({ page }, use) => {
    const dragMovePage = new EcuProfileDragMovePage(page);
    try {
      await dragMovePage.prepareDragMove();
      await use(dragMovePage);
    } finally {
      await cleanUpAll([
        () => dragMovePage.closeMoveModalIfOpen(),
        () => dragMovePage.restoreDraggedItems(),
        () => dragMovePage.removeDragFolders(),
      ]);
    }
  },
});
