import { AdminAddTokensModalPage } from '../pages/AdminAddTokensModalPage.js';
import { AdminAddTokensModalTechnician } from '../pages/AdminAddTokensModalTechnician.js';
import { test as defineTest } from '../uiFixtures.js';
import { ADMIN_ADD_TOKENS_MODAL as data } from './adminAddTokensModal.js';

/**
 * Фикстура кейса AA-901152-001: до теста (Preconditions) готовит техника "Test Only Tech 1"
 * в отдельном браузерном контексте, затем входит администратором и открывает раздел "Technician"
 * результатов поиска; после теста (Cleanup) закрывает окно "ADD TOKENS" кнопкой "Cancel".
 */
export const test = defineTest.extend<{
  adminAddTokensModalPage: AdminAddTokensModalPage;
}>({
  /**
   * Готовит раздел "Technician" с техником кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузер и страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  adminAddTokensModalPage: async ({ browser, page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const technicianContext = await browser.newContext();
    const technician = new AdminAddTokensModalTechnician(
      await technicianContext.newPage(),
      data.readEnv('WEB_BASE_URL'),
    );
    let technicianEmail: string;
    try {
      technicianEmail = await technician.selectTechnicianEmail();
    } finally {
      await technician.cleanCase();
      await technicianContext.close();
    }
    const admin = new AdminAddTokensModalPage(page, technicianEmail);
    try {
      await admin.prepareCase();
      await use(admin);
    } finally {
      await admin.cleanCase();
    }
  },
});
