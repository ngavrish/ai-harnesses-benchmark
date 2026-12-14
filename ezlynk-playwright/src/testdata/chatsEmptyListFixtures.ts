import { ChatsEmptyListPage } from '../pages/ChatsEmptyListPage.js';
import { test as defineTest } from '../uiFixtures.w6.js';

/**
 * Фикстура кейса AA-900938-001: до теста (Preconditions) входит техником B, ждёт страницу "Customers"
 * и пустой список контактов чата. Cleanup не требуется: кейс данные стенда не изменяет.
 */
export const test = defineTest.extend<{ chatsEmptyListPage: ChatsEmptyListPage }>({
  /**
   * Готовит страницу "Customers" техника B с загруженным пустым списком контактов чата.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  chatsEmptyListPage: async ({ page }, use) => {
    const chatsEmptyListPage = new ChatsEmptyListPage(page);
    await chatsEmptyListPage.prepareCase();
    await use(chatsEmptyListPage);
  },
});
