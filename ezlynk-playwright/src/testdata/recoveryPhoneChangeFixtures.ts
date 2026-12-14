import { RecoveryPhoneChangePage } from '../pages/RecoveryPhoneChangePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { RECOVERY_PHONE_CHANGE as data } from './recoveryPhoneChange.js';

/**
 * Фикстура кейса AA-900077-001. Preconditions: новый подтверждённый техник с меткой прогона авторизован,
 * открыт "Login Information". Cleanup: окно мастера закрыто, письма подтверждения удалены; новый
 * recovery phone по кейсу остаётся у собственного техника прогона.
 */
export const test = defineTest.extend<{
  recoveryPhoneChangePage: RecoveryPhoneChangePage;
}>({
  /**
   * Готовит экран "Login Information" техника кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: увеличивает срок теста на регистрацию, письмо и SMS.
   */
  recoveryPhoneChangePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const recoveryPhoneChangePage = new RecoveryPhoneChangePage(page, data.readEnv('WEB_BASE_URL'));
    let prepareError: unknown;
    try {
      await recoveryPhoneChangePage.prepareCase();
      await use(recoveryPhoneChangePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        () => recoveryPhoneChangePage.cleanUpCase(),
        async () => {
          if (prepareError) throw prepareError;
        },
      ]);
    }
  },
});
