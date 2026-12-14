import { RecoveryPhoneConfirmPage } from '../pages/RecoveryPhoneConfirmPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { RECOVERY_PHONE_CONFIRM as data } from './recoveryPhoneConfirm.js';

/**
 * Фикстура кейса AA-900075-001. Preconditions: новый подтверждённый техник с меткой прогона авторизован,
 * открыт "Login Information", recovery phone не задан. Cleanup: окно мастера закрыто, письма подтверждения
 * удалены; подтверждённый recovery phone по кейсу остаётся у собственного техника прогона.
 */
export const test = defineTest.extend<{
  recoveryPhoneConfirmPage: RecoveryPhoneConfirmPage;
}>({
  /**
   * Готовит экран "Login Information" техника кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: увеличивает срок теста на регистрацию, письмо и SMS.
   */
  recoveryPhoneConfirmPage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const recoveryPhoneConfirmPage = new RecoveryPhoneConfirmPage(
      page,
      data.readEnv('WEB_BASE_URL'),
    );
    let prepareError: unknown;
    try {
      await recoveryPhoneConfirmPage.prepareCase();
      await use(recoveryPhoneConfirmPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        () => recoveryPhoneConfirmPage.cleanUpCase(),
        async () => {
          if (prepareError) throw prepareError;
        },
      ]);
    }
  },
});
