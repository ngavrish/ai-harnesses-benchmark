import { RecoveryPhoneCodePage } from '../pages/RecoveryPhoneCodePage.js';
import { test as defineTest } from '../uiFixtures.js';
import { cleanUpAll } from './cleanup.js';
import { RECOVERY_PHONE_CODE as data } from './recoveryPhoneCode.js';

/**
 * Фикстура кейса AA-901020-001: Preconditions — вход техником A, "Login Information", recovery phone
 * не заполнен; Cleanup — окно "CHANGE RECOVERY PHONE" закрыто без кода, поле осталось пустым.
 */
export const test = defineTest.extend<{
  recoveryPhoneCodePage: RecoveryPhoneCodePage;
}>({
  /**
   * Готовит экран "Login Information" техника A без recovery phone и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Сведения о тесте: увеличивает срок теста для медленного стенда.
   */
  recoveryPhoneCodePage: async ({ page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const recoveryPhoneCodePage = new RecoveryPhoneCodePage(page);
    let prepareError: unknown;
    let prepared = false;
    try {
      await recoveryPhoneCodePage.prepareCase();
      prepared = true;
      await use(recoveryPhoneCodePage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepared) await recoveryPhoneCodePage.closeWithoutCode();
        },
        async () => {
          if (prepareError) throw prepareError;
        },
      ]);
    }
  },
});
