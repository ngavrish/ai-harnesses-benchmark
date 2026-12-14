import { ProfileAvatarUploadPage } from '../pages/ProfileAvatarUploadPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { PROFILE_AVATAR_UPLOAD as data } from './profileAvatarUpload.js';

/**
 * Фикстура кейса AA-901014-001: вход техником A и экран "Login Information" без фото профиля
 * до теста, Cleanup после теста — удалить фото, загруженное в кейсе.
 */
export const test = defineTest.extend<{ profileAvatarUploadPage: ProfileAvatarUploadPage }>({
  /**
   * Готовит экран "Login Information", после теста удаляет своё фото и пробрасывает ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: увеличивает срок теста для медленного стенда.
   */
  profileAvatarUploadPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const profileAvatarUploadPage = new ProfileAvatarUploadPage(page);
    let prepareError: unknown;
    try {
      await profileAvatarUploadPage.prepareCase();
      await use(profileAvatarUploadPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => profileAvatarUploadPage.removeOwnAvatar(),
      ]);
    }
  },
});
