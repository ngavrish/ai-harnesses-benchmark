import { AvatarLetterPlaceholderPage } from '../pages/AvatarLetterPlaceholderPage.js';
import { test as defineTest } from '../uiFixtures.w7.js';

/**
 * Фикстура кейса AA-901013-001: Preconditions до теста, Cleanup (исходное "Name") — после, даже при падении.
 */
export const test = defineTest.extend<{ avatarLetterPage: AvatarLetterPlaceholderPage }>({
  /**
   * Готовит "Login Information" техника A с именем кейса и возвращает исходное "Name" после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   */
  avatarLetterPage: async ({ page }, use) => {
    const avatarLetterPage = new AvatarLetterPlaceholderPage(page);
    try {
      await avatarLetterPage.prepareCase();
      await use(avatarLetterPage);
    } finally {
      await avatarLetterPage.restoreName();
    }
  },
});
