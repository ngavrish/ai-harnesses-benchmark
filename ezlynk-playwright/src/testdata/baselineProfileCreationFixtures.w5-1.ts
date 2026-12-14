import { BaselineProfileCreationPage } from '../pages/BaselineProfileCreationPage.w5-1.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-901174-001: вход администратором, скачивание файлов техником A и страница Cal ID
 * до теста; удаление профиля "AA-901174" (Cleanup) после теста, даже при ошибке.
 */
export const test = defineTest.extend<{
  baselineProfileCreationPage: BaselineProfileCreationPage;
}>({
  /**
   * Готовит страницу Cal ID и после теста удаляет созданный профиль.
   * @param fixtures — Браузерная страница теста и браузер для контекста техника.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  baselineProfileCreationPage: async ({ page, browser }, use) => {
    const creationPage = new BaselineProfileCreationPage(page, browser);
    let prepareError: unknown;
    try {
      await creationPage.prepareCase();
      await use(creationPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => creationPage.deleteCaseProfiles(),
      ]);
    }
  },
});
