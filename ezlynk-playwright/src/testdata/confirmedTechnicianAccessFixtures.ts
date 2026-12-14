import { ConfirmedTechnicianAccessPage } from '../pages/ConfirmedTechnicianAccessPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { CONFIRMED_TECHNICIAN_ACCESS as data } from './confirmedTechnicianAccess.js';

/**
 * Фикстура кейса AA-900063-001: до теста (Preconditions) в отдельном контексте браузера регистрирует
 * и подтверждает логин, делает его техником, выбирает портал флит-менеджера и выходит из аккаунта;
 * затем открывает "LOG IN TO EZ LYNK" в новом контексте теста.
 * После теста (Cleanup) выходит из аккаунта и удаляет письма подтверждения из ящика.
 * Данные стенда кейс не изменяет.
 */
export const test = defineTest.extend<{
  confirmedTechnicianAccessPage: ConfirmedTechnicianAccessPage;
}>({
  /**
   * Готовит страницу входа кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста и браузер для контекста регистрации.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  confirmedTechnicianAccessPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const loginPage = new ConfirmedTechnicianAccessPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await loginPage.prepareFirstLogin(browser);
      await use(loginPage);
    } finally {
      await loginPage.cleanCase();
    }
  },
});
