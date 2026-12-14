import { AdminGuestTechnicianSearchGuest } from '../pages/AdminGuestTechnicianSearchGuest.w6.js';
import { AdminGuestTechnicianSearchPage } from '../pages/AdminGuestTechnicianSearchPage.w6.js';
import { test as defineTest } from '../uiFixtures.w6-1.js';
import { ADMIN_GUEST_TECHNICIAN_SEARCH as data } from './adminGuestTechnicianSearch.w6.js';

/**
 * Фикстура кейса AA-901146-001: до теста (Preconditions) в отдельном браузерном контексте готовит
 * гостевого техника с полным именем и выходит из его аккаунта, затем входит администратором;
 * после теста (Cleanup) очищает поле поиска и удаляет письма подтверждения логина.
 */
export const test = defineTest.extend<{
  adminGuestTechnicianSearchPage: AdminGuestTechnicianSearchPage;
}>({
  /**
   * Готовит гостевого техника и страницу администратора, выполняет Cleanup после теста.
   * @param fixtures — Браузер и страница теста.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  adminGuestTechnicianSearchPage: async ({ browser, page }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const guestContext = await browser.newContext();
    const guest = new AdminGuestTechnicianSearchGuest(
      await guestContext.newPage(),
      data.readEnv('WEB_BASE_URL'),
    );
    let guestEmail: string;
    try {
      guestEmail = await guest.prepareNamedGuest();
    } finally {
      await guest.cleanCase();
      await guestContext.close();
    }
    const admin = new AdminGuestTechnicianSearchPage(page, guestEmail);
    try {
      await admin.prepareCase();
      await use(admin);
    } finally {
      await admin.cleanCase();
    }
  },
});
