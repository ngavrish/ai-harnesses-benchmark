import { GuestTechnicianAccessPage } from '../pages/GuestTechnicianAccessPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { GUEST_TECHNICIAN_ACCESS as data } from './guestTechnicianAccess.js';

/**
 * Фикстура кейса AA-900057-001: до теста (Preconditions) регистрирует и подтверждает новый логин
 * в отдельном контексте браузера и открывает "LOG IN TO EZ LYNK" в новом контексте теста;
 * после теста (Cleanup) выходит из аккаунта и удаляет письма подтверждения из ящика.
 * Гостевой аккаунт техника по кейсу не удаляется; данные стенда кейс не изменяет.
 */
export const test = defineTest.extend<{
  guestTechnicianAccessPage: GuestTechnicianAccessPage;
}>({
  /**
   * Готовит страницу входа кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста и браузер для контекста регистрации.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  guestTechnicianAccessPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const loginPage = new GuestTechnicianAccessPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await loginPage.prepareFirstLogin(browser);
      await use(loginPage);
    } finally {
      await loginPage.cleanCase();
    }
  },
});
