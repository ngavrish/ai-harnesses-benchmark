import { test, type Locator, type Page, type Response } from '@playwright/test';
import { AUTO_LYNK_HISTORY_EMPTY as data } from '../testdata/autoLynkHistoryEmpty.js';
import { WebPageObject } from './WebPageObject.w6.js';

type AutoLynkHistoryEmptyFixtures = Parameters<
  Parameters<typeof import('../testdata/autoLynkHistoryEmptyFixtures.js').test>[2]
>[0];

/**
 * Вкладка "HISTORY" раздела "Auto Lynk" техника B (кейс AA-900918-001).
 * Preconditions: вход техником B, пункт "Auto Lynk" бокового меню, вкладка "HISTORY"; в истории за интервал
 * по умолчанию нет автолинков. Сценарий проверяет плейсхолдер пустого списка. Данные стенда не меняются.
 */
export class AutoLynkHistoryEmptyPage extends WebPageObject {
  /**
   * Связывает страницу кейса с браузерной страницей теста.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит пункт "Auto Lynk" бокового меню.
   * @returns Локатор ссылки.
   */
  get autoLynkMenuItem(): Locator {
    return this.page
      .locator(`a.sidebar-item[href="${data.routes.queue}"]:visible`)
      .filter({ hasText: data.menuItem })
      .first();
  }

  /**
   * Находит вкладку "HISTORY" (верхний регистр задаёт CSS).
   * @returns Локатор вкладки.
   */
  get historyTab(): Locator {
    return this.page.locator(`a.tab[href="${data.routes.history}"]`);
  }

  /**
   * Находит строки таблицы вкладки "HISTORY".
   * @returns Локатор строк.
   */
  get historyRows(): Locator {
    return this.page.locator('app-auto-lynk-history app-table-body-row');
  }

  /**
   * Находит видимый плейсхолдер пустого списка вкладки "HISTORY".
   * @returns Локатор плейсхолдера.
   */
  get emptyHistoryPlaceholder(): Locator {
    return this.page.locator('app-auto-lynk-history app-table-empty-placeholder:visible');
  }

  /**
   * Находит заголовок плейсхолдера пустого списка.
   * @returns Локатор заголовка.
   */
  get emptyHistoryTitle(): Locator {
    return this.emptyHistoryPlaceholder.locator('h4');
  }

  /**
   * Выполняет вход техником B и выбирает портал TECHNICIAN, если вход привёл на онбординг.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_B_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.pageLoadTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.pageLoadTimeoutMs });
    });
    if (new URL(this.page.url()).pathname.startsWith(data.routes.onboarding)) {
      // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
      await this.waitFor(this.page.locator('a[href*="play.google.com"]').first());
      await this.click(this.page.getByText('Access now', { exact: true }).first());
    }
    await test.step(`Дождаться портала техника [локатор=${this.autoLynkMenuItem}]`, async () => {
      await this.autoLynkMenuItem.waitFor({ state: 'visible', timeout: data.pageLoadTimeoutMs });
    });
  }

  /**
   * Открывает "Auto Lynk" → "HISTORY" и читает число записей истории из ответа списка.
   * @returns Число автолинков в истории за интервал по умолчанию.
   */
  async openHistory(): Promise<number> {
    await this.click(this.autoLynkMenuItem);
    await test.step(`Дождаться вкладки QUEUE [путь=${data.routes.queue}]`, async () => {
      await this.page.waitForURL(new RegExp(`${data.routes.queue}(\\?|$)`), {
        timeout: data.pageLoadTimeoutMs,
      });
    });
    const listResponse = this.waitForResponse(
      this.page,
      (r: Response) =>
        r.request().method() === data.historyListRequest.method &&
        new URL(r.url()).pathname === data.historyListRequest.path,
    );
    await this.click(this.historyTab);
    const response = await listResponse;
    return test.step(`Прочитать число записей истории [запрос=${data.historyListRequest.path}]`, async () => {
      if (!response.ok())
        throw new Error(`GET ${data.historyListRequest.path}: HTTP ${response.status()}`);
      const body = (await response.json()) as { countTotal?: number; records?: unknown[] };
      return body.countTotal ?? body.records?.length ?? 0;
    });
  }

  /**
   * Preconditions: техник B авторизован, открыта вкладка "HISTORY" раздела "Auto Lynk"; автолинков
   * за интервал по умолчанию нет.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    const historyCount = await this.openHistory();
    if (historyCount !== 0)
      throw new Error(
        `Preconditions: в HISTORY техника B ${historyCount} автолинков за интервал по умолчанию, нужно 0`,
      );
  }

  /**
   * Сценарий AA-900918-001: на пустой вкладке "HISTORY" вместо таблицы отображается плейсхолдер
   * "No items to display".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEmptyHistoryPlaceholder({
    autoLynkHistoryEmptyPage: history,
    expectedResult,
  }: AutoLynkHistoryEmptyFixtures): Promise<void> {
    // Шаг 1: просмотреть список вкладки "HISTORY".
    await history.checkVisibility(history.emptyHistoryPlaceholder, data.expected.placeholder);
    await history.checkElementCount(history.historyRows, 0, data.expected.placeholder);
    await history.checkText(history.emptyHistoryTitle, data.texts.placeholderTitle, expectedResult);
  }
}
