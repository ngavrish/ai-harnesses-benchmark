import { ReplyToConfirmedPage } from '../pages/ReplyToConfirmedPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { cleanUpAll } from './cleanup.js';
import { REPLY_TO_CONFIRMED as data } from './replyToConfirmed.w6.js';

/**
 * Фикстура кейса AA-900786-001: до теста (Preconditions) входит техником A, подтверждает адрес "tech",
 * сохраняет без подтверждения адрес "new", дожидается письма подтверждения для "new" и открывает
 * "Technician App Information"; после теста (Cleanup) возвращает и подтверждает "tech", возвращает
 * исходное "Send replies to" техника A, удаляет приглашение ("Delete invite" → "Delete") и письма кейса.
 */
export const test = defineTest.extend<{ replyToConfirmedPage: ReplyToConfirmedPage }>({
  /**
   * Готовит страницу кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на письма.
   */
  replyToConfirmedPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const settingsPage = new ReplyToConfirmedPage(page);
    let prepareError: unknown;
    try {
      await settingsPage.prepareCase();
      await use(settingsPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => settingsPage.restoreSupportEmail(),
        () => settingsPage.deleteInvitation(),
        () => settingsPage.deleteCaseMails(),
      ]);
    }
  },
});
