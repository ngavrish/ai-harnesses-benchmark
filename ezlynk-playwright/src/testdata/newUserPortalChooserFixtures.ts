import { NewUserPortalChooserPage } from '../pages/NewUserPortalChooserPage.js';
import { test as defineTest } from '../uiFixtures.js';
import { NEW_USER_PORTAL_CHOOSER as data } from './newUserPortalChooser.js';

/**
 * Фикстура кейса AA-900050-001: до теста (Preconditions) регистрирует и подтверждает новый логин
 * в отдельном контексте браузера и открывает "LOG IN TO EZ LYNK" в новом контексте теста;
 * после теста (Cleanup) выходит из аккаунта и удаляет письма подтверждения из ящика.
 * Данные стенда кейс не изменяет.
 */
export const test = defineTest.extend<{
  newUserPortalChooserPage: NewUserPortalChooserPage;
}>({
  /**
   * Готовит страницу входа кейса и выполняет Cleanup после теста.
   * @param fixtures — Браузерная страница теста и браузер для контекста регистрации.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param info — Метаданные теста для увеличения таймаута на регистрацию и письмо.
   */
  newUserPortalChooserPage: async ({ page, browser }, use, info) => {
    info.setTimeout(data.testTimeoutMs);
    const loginPage = new NewUserPortalChooserPage(page, data.readEnv('WEB_BASE_URL'));
    try {
      await loginPage.prepareFirstLogin(browser);
      await use(loginPage);
    } finally {
      await loginPage.cleanCase();
    }
  },
});
