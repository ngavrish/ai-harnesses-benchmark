import { ProfileAvatarDeletePage } from '../pages/ProfileAvatarDeletePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { PROFILE_AVATAR_DELETE as data } from './profileAvatarDelete.js';

/**
 * Фикстура кейса AA-901015-001: вход техником A, "Login Information" и загруженное фото кейса
 * до теста; Cleanup после теста — удалить своё фото, если сценарий его не удалил.
 */
export const test = defineTest.extend<{ profileAvatarDeletePage: ProfileAvatarDeletePage }>({
  /**
   * Готовит экран с фото кейса, после теста удаляет оставшееся своё фото и пробрасывает ошибки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: увеличивает срок теста для медленного стенда.
   */
  profileAvatarDeletePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const profileAvatarDeletePage = new ProfileAvatarDeletePage(page);
    let prepareError: unknown;
    try {
      await profileAvatarDeletePage.prepareCase();
      await use(profileAvatarDeletePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => profileAvatarDeletePage.removeOwnAvatar(),
      ]);
    }
  },
});
