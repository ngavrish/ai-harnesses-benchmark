import { EcuProfileDragLabelPage } from '../pages/EcuProfileDragLabelPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900576-001: вход техником A и корень Cal ID на вкладке PUBLIC до теста;
 * отпускание кнопки мыши над исходной строкой и снятие чекбоксов после теста.
 */
export const test = defineTest.extend<{ dragLabelPage: EcuProfileDragLabelPage }>({
  /**
   * Готовит корень Cal ID кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  dragLabelPage: async ({ page }, use) => {
    const dragLabelPage = new EcuProfileDragLabelPage(page);
    try {
      await dragLabelPage.prepareDragLabel();
      await use(dragLabelPage);
    } finally {
      await cleanUpAll([
        () => dragLabelPage.finishDragOverSource(),
        () => dragLabelPage.clearRowSelection(),
      ]);
    }
  },
});
