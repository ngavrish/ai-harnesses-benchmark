import { SupportPersonnelScrollPage } from '../pages/SupportPersonnelScrollPage.w5.js';
import { test as defineTest } from '../uiFixtures.w5-1.js';
import { cleanUpAll } from './cleanup.js';
import { SUPPORT_PERSONNEL_SCROLL as data } from './supportPersonnelScroll.w5.js';

/**
 * Фикстура кейса AA-901196-001: до теста (Preconditions) входит администратором в окне 1366×768,
 * приглашает 18 сотрудников поддержки кейса и открывает список, отфильтрованный по своей метке;
 * после теста (Cleanup) удаляет своих сотрудников и письма-приглашения.
 */
export const test = defineTest.extend<{ supportPersonnelScrollPage: SupportPersonnelScrollPage }>({
  /**
   * Готовит страницу "Manage Support Personnel" и выполняет Cleanup даже при ошибке.
   * @param fixtures — Браузерная страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста (таймаут, номер повтора для адресов сотрудников).
   */
  supportPersonnelScrollPage: async ({ page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const personnelPage = new SupportPersonnelScrollPage(
      page,
      info.repeatEachIndex + info.retry * 100,
    );
    let prepareError: unknown;
    try {
      await personnelPage.prepareCase();
      await use(personnelPage);
    } catch (error) {
      prepareError = error;
    } finally {
      await cleanUpAll([
        async () => {
          if (prepareError) throw prepareError;
        },
        () => personnelPage.cleanUpCase(),
      ]);
    }
  },
});
