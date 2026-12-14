import type { Browser } from '@playwright/test';
import { SupportEmployeeRowColumnsPage } from '../pages/SupportEmployeeRowColumnsPage.js';
import { test as defineTest } from '../uiFixtures.w7.js';
import { SUPPORT_EMPLOYEE_ROW_COLUMNS as data } from './supportEmployeeRowColumns.js';

/**
 * Выполняет действие за сотрудника поддержки в отдельном браузерном контексте и закрывает его.
 * @param browser — Браузер теста.
 * @param action — Действие со страницей сотрудника поддержки.
 * @returns Результат действия.
 */
async function runAsSupport<T>(
  browser: Browser,
  action: (support: SupportEmployeeRowColumnsPage) => Promise<T>,
): Promise<T> {
  const context = await browser.newContext();
  try {
    return await action(new SupportEmployeeRowColumnsPage(await context.newPage()));
  } finally {
    await context.close();
  }
}

/**
 * Фикстура кейса AA-901199-001: Preconditions — у сотрудника поддержки SUPPORT_EMAIL заполнен
 * телефон (если пуст, задаётся в его "User Information"), администратор открыл
 * "Manage Support Personnel"; Cleanup — возвращает исходный пустой телефон, если его задала подготовка.
 */
export const test = defineTest.extend<{
  supportEmployeeRowColumnsPage: SupportEmployeeRowColumnsPage;
}>({
  /**
   * Готовит сотрудника поддержки и страницу администратора, после теста выполняет Cleanup.
   * @param fixtures — Браузер и страница администратора.
   * @param use — Выполняет тест с подготовленной страницей.
   * @param testInfo — Настройки текущего теста: тайм-аут.
   */
  supportEmployeeRowColumnsPage: async ({ browser, page }, use, testInfo) => {
    testInfo.setTimeout(data.testTimeoutMs);
    let phoneChanged = false;
    try {
      phoneChanged = await runAsSupport(browser, (support) => support.fillPhoneIfEmpty());
      const admin = new SupportEmployeeRowColumnsPage(page);
      await admin.prepareCase();
      await use(admin);
    } finally {
      if (phoneChanged) await runAsSupport(browser, (support) => support.clearPhone());
    }
  },
});
