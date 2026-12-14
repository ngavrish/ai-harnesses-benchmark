import { ShareTechnicianEmailsPage } from '../pages/ShareTechnicianEmailsPage.w7.js';
import { test as defineTest } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from './cleanup.js';
import { SHARE_TECHNICIAN_EMAILS as data } from './shareTechnicianEmails.w7.js';

/**
 * Фикстура кейса AA-900563-001: вход техником A, запись Email из "SHARED BY ME" и корень Cal ID
 * со строкой папки до теста; закрытие визарда "NEW SHARE" без создания шары после теста.
 */
export const test = defineTest.extend<{ emailsPage: ShareTechnicianEmailsPage }>({
  /**
   * Готовит стартовую страницу кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Сведения о тесте для увеличения таймаута.
   */
  emailsPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const emailsPage = new ShareTechnicianEmailsPage(page);
    let prepareError: unknown;
    try {
      await emailsPage.prepareCase();
      await use(emailsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => emailsPage.closeShareWizard(),
      ]);
    }
  },
});
