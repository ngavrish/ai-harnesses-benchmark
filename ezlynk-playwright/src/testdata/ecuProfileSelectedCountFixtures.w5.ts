import { EcuProfileSelectedCountPage } from '../pages/EcuProfileSelectedCountPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900566-001: вход техником A и собственная папка-таблица с двумя папками
 * до теста; снятие чекбокса заголовка и удаление своей папки после теста.
 */
export const test = defineTest.extend<{ selectedCountPage: EcuProfileSelectedCountPage }>({
  /**
   * Готовит таблицу кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  selectedCountPage: async ({ page }, use) => {
    const selectedCountPage = new EcuProfileSelectedCountPage(page);
    try {
      await selectedCountPage.prepareSelectedCount();
      await use(selectedCountPage);
    } finally {
      await cleanUpAll([
        () => selectedCountPage.clearHeaderCheckbox(),
        () => selectedCountPage.removeContainer(),
      ]);
    }
  },
});
