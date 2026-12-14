import { BlockExpiryPage } from '../pages/BlockExpiryPage.w8.js';
import { test as defineTest } from '../uiFixtures.js';
import { BLOCK_EXPIRY as data } from './blockExpiry.w8.js';

/**
 * Фикстура кейса AA-900023-002: Preconditions — новый подтверждённый техник кейса выбрал портал техника
 * в браузере теста, вышел и заблокирован десятью неверными паролями (время блокировки записано);
 * Cleanup — выход из аккаунта и удаление писем о блокировке и подтверждения.
 */
export const test = defineTest.extend<{ blockExpiryPage: BlockExpiryPage }>({
  /**
   * Готовит заблокированный логин кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузер, страница и HTTP-контекст теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста (тайм-аут с ожиданием 24 часов).
   */
  blockExpiryPage: async ({ browser, page, request }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    const expiryPage = new BlockExpiryPage(page, request);
    try {
      await expiryPage.prepareUnblockCase(browser);
      await use(expiryPage);
    } finally {
      await expiryPage.cleanUpUnblockCase();
    }
  },
});
