import { AdminAddTokensPage } from '../pages/AdminAddTokensPage.js';
import { AdminAddTokensTechnician } from '../pages/AdminAddTokensTechnician.js';
import { test as defineTest } from '../uiFixtures.js';
import { ADMIN_ADD_TOKENS as data } from './adminAddTokens.js';

/**
 * Фикстура кейса AA-901153-001: до теста (Preconditions) готовит техника "AA-901153 tech"
 * в отдельном браузерном контексте, затем входит администратором и открывает окно "ADD TOKENS"
 * техника; после теста (Cleanup) возвращает баланс значением -10 и удаляет письма подтверждения.
 */
export const test = defineTest.extend<{
  adminAddTokensPage: AdminAddTokensPage;
}>({
  /**
   * Готовит окно "ADD TOKENS" техника кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузер и страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  adminAddTokensPage: async ({ browser, page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const technicianContext = await browser.newContext();
    const technician = new AdminAddTokensTechnician(
      await technicianContext.newPage(),
      data.readEnv('WEB_BASE_URL'),
    );
    let technicianEmail: string;
    try {
      // Техник регистрируется и выходит: его контекст закрывается вместе с сессией.
      technicianEmail = await technician.selectTechnicianEmail();
    } finally {
      await technician.cleanCase();
      await technicianContext.close();
    }
    const admin = new AdminAddTokensPage(page, technicianEmail);
    try {
      await admin.prepareCase();
      await use(admin);
    } finally {
      await admin.cleanCase();
    }
  },
});
