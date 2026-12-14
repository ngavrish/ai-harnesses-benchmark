import { RecoveryPhoneNotificationPage } from '../pages/RecoveryPhoneNotificationPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { RECOVERY_PHONE_NOTIFICATION as data } from './recoveryPhoneNotification.js';

/**
 * Фикстура кейса AA-901017-001: вход техником A, "Login Information", recovery phone не заполнен.
 * Данные кейс не меняет (Cleanup не требуется), ошибки подготовки пробрасываются после теста.
 */
export const test = defineTest.extend<{
  recoveryPhoneNotificationPage: RecoveryPhoneNotificationPage;
}>({
  /**
   * Готовит экран "Login Information" техника A без recovery phone и пробрасывает ошибки подготовки.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: увеличивает срок теста для медленного стенда.
   */
  recoveryPhoneNotificationPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const recoveryPhoneNotificationPage = new RecoveryPhoneNotificationPage(page);
    let prepareError: unknown;
    try {
      await recoveryPhoneNotificationPage.prepareCase();
      await use(recoveryPhoneNotificationPage);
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
