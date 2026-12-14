import { test as defineTest } from '../uiFixtures.w5-1.js';
import { ForgotPasswordPage } from '../pages/ForgotPasswordPage.w5-1.js';
import { loadUiConfig, WEB_ROUTES, type UiConfig } from '../config/ui.js';

type Fixtures = {
  uiConfig: UiConfig;
  recovery: ForgotPasswordPage;
};
export const test = defineTest.extend<Fixtures>({
  /**
   * Передаёт тесту проверенные настройки браузерного UI.
   * @param fixtures — Неиспользуемые зависимости.
   * @param use — Выполняет тест с настройками UI.
   */
  uiConfig: async ({}, use) => {
    await use(loadUiConfig());
  },
  /**
   * Открывает страницу восстановления доступа в настроенном варианте интерфейса.
   * @param fixtures — Страница, адрес стенда и вариант формы восстановления.
   * @param use — Выполняет тест с открытой формой восстановления.
   */
  recovery: async ({ page, config, uiConfig }, use) => {
    if (!config.webBaseUrl) throw new Error('Задайте WEB_BASE_URL для Web UI');
    const recovery = new ForgotPasswordPage(page, uiConfig.recoveryLayout);
    await recovery.goto(page, new URL(WEB_ROUTES.recovery, config.webBaseUrl).href);
    await use(recovery);
  },
});
export { expect } from '../ui/failureEvidence.js';
