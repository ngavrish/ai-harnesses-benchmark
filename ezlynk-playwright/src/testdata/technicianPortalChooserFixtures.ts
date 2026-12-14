import { TechnicianPortalChooserPage } from '../pages/TechnicianPortalChooserPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { TECHNICIAN_PORTAL_CHOOSER as data } from './technicianPortalChooser.js';

/**
 * Фикстура кейса AA-900050-002: до теста (Preconditions) в отдельном контексте браузера регистрирует
 * и подтверждает логин, делает его техником через форму "Fill in to complete the registration"
 * и выходит из аккаунта; затем открывает "LOG IN TO EZ LYNK" в новом контексте теста.
 * После теста (Cleanup) выходит из аккаунта и удаляет письма подтверждения из ящика.
 * Данные стенда кейс не изменяет.
 */
export const test = defineTest.extend<{
  technicianPortalChooserPage: TechnicianPortalChooserPage;
}>({
  /**
   * Готовит страницу входа кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста и браузер для контекста регистрации.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  technicianPortalChooserPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const loginPage = new TechnicianPortalChooserPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await loginPage.prepareFirstLogin(browser);
      await use(loginPage);
    } finally {
      await loginPage.cleanCase();
    }
  },
});
