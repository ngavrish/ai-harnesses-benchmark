import { SharedCalIdProfilesLinkPage } from '../pages/SharedCalIdProfilesLinkPage.w5.js';
import { SharedCalIdProfilesRecipient } from '../pages/SharedCalIdProfilesRecipient.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { SHARED_CAL_ID_PROFILES_LINK as data } from './sharedCalIdProfilesLink.js';

/**
 * Фикстуры кейса AA-900844-001: техник B в отдельной сессии браузера на списке шар от техника A
 * ("SHARED WITH ME") и техник A на списке шар техника B ("SHARED BY ME").
 * Cleanup кейсом не требуется: данные не изменяются; сессия техника B закрывается.
 */
export const test = defineTest.extend<{
  sharedCalIdProfilesRecipient: SharedCalIdProfilesRecipient;
  sharedCalIdProfilesLinkPage: SharedCalIdProfilesLinkPage;
}>({
  /**
   * Готовит техника B в отдельном контексте браузера.
   * @param fixtures — Браузер теста.
   * @param use — Выполняет тест с подготовленным техником B.
   * @param testInfo — Данные теста для увеличения таймаута.
   */
  sharedCalIdProfilesRecipient: async ({ browser }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const context = await browser.newContext();
    const recipient = new SharedCalIdProfilesRecipient(await context.newPage());
    try {
      await recipient.prepareRecipient();
      await use(recipient);
    } finally {
      await context.close();
    }
  },
  /**
   * Готовит техника A на списке шар техника B и пробрасывает ошибку подготовки.
   * @param fixtures — Браузерная страница теста и подготовленный техник B.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  sharedCalIdProfilesLinkPage: async ({ page, sharedCalIdProfilesRecipient }, use) => {
    const ownerPage = new SharedCalIdProfilesLinkPage(page);
    let prepareError: unknown;
    try {
      // Техник B подготовлен в своей сессии до техника A.
      await sharedCalIdProfilesRecipient.waitFor(sharedCalIdProfilesRecipient.profilesLink);
      await ownerPage.prepareOwner();
      await use(ownerPage);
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
