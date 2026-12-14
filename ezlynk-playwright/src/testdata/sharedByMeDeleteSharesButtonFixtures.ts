import { SharedByMeDeleteSharesButtonPage } from '../pages/SharedByMeDeleteSharesButtonPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';

/**
 * Фикстура кейса AA-900874-001: вход техником A, открытие "Sharing To Techs" (вкладка "SHARED BY ME")
 * и проверка по ответу списка, что техник B есть среди получателей шар. Cleanup не требуется: тест только читает.
 */
export const test = defineTest.extend<{
  sharedByMeDeleteSharesButtonPage: SharedByMeDeleteSharesButtonPage;
}>({
  /**
   * Готовит страницу "Sharing To Techs" со списком "SHARED BY ME" и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  sharedByMeDeleteSharesButtonPage: async ({ page }, use) => {
    const sharedByMeDeleteSharesButtonPage = new SharedByMeDeleteSharesButtonPage(page);
    let prepareError: unknown;
    try {
      await sharedByMeDeleteSharesButtonPage.prepareCase();
      await sharedByMeDeleteSharesButtonPage.openSharingToTechsWithList();
      await sharedByMeDeleteSharesButtonPage.waitFor(
        sharedByMeDeleteSharesButtonPage.newShareButton,
      );
      await use(sharedByMeDeleteSharesButtonPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
      ]);
    }
  },
});
