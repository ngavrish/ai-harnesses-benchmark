import { ReplyToUnconfirmedPage } from '../pages/ReplyToUnconfirmedPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { REPLY_TO_UNCONFIRMED as data } from './replyToUnconfirmed.w5.js';

/**
 * Фикстура кейса AA-900785-001: до теста (Preconditions) входит техником A, подтверждает адрес кейса
 * "tech" в "Send replies to" и открывает "Technician App Information"; после теста (Cleanup)
 * возвращает и подтверждает "tech", удаляет приглашение ("Delete invite" → "Delete"), возвращает
 * исходное "Send replies to" техника A и удаляет письма кейса из ящика.
 */
export const test = defineTest.extend<{ replyToUnconfirmedPage: ReplyToUnconfirmedPage }>({
  /**
   * Готовит страницу кейса и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на письма.
   */
  replyToUnconfirmedPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const settingsPage = new ReplyToUnconfirmedPage(page);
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
