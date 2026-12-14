import { test, type Locator, type Page, type Response } from '@playwright/test';
import { AUTO_LYNK_QUEUE_EMPTY as data } from '../testdata/autoLynkQueueEmpty.js';
import { WebPageObject } from './WebPageObject.w5.js';

type AutoLynkQueueEmptyFixtures = Parameters<
  Parameters<typeof import('../testdata/autoLynkQueueEmptyFixtures.js').test>[2]
>[0];

/**
 * Вкладка "QUEUE" раздела "Auto Lynk" техника B кейса AA-900891-001.
 * Preconditions: вход техником B и открытие "Auto Lynk" из бокового меню с проверкой, что очередь пуста.
 * Кейс данные стенда не меняет, Cleanup не требуется.
 */
export class AutoLynkQueueEmptyPage extends WebPageObject {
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
      .filter({ hasText: data.menuItem });
  }

  /**
   * Находит вкладку "QUEUE" раздела "Auto Lynk".
   * @returns Локатор вкладки.
   */
  get queueTab(): Locator {
    return this.page.locator(`a.tab[href="${data.routes.queue}"]`);
  }

  /**
   * Находит видимый заголовок таблицы списка QUEUE.
   * @returns Локатор заголовка таблицы.
   */
  get visibleTableHeader(): Locator {
    return this.page.locator('app-auto-lynk-queue app-table-header >> visible=true');
  }

  /**
   * Находит строки таблицы списка QUEUE.
   * @returns Локатор строк.
   */
  get tableRows(): Locator {
    return this.page.locator('app-auto-lynk-queue app-table-body-row');
  }

  /**
   * Находит плейсхолдер пустого списка QUEUE.
   * @returns Локатор плейсхолдера.
   */
  get emptyPlaceholder(): Locator {
    return this.page.locator('app-auto-lynk-queue app-table-empty-placeholder:visible');
  }

  /**
   * Находит заголовок плейсхолдера пустого списка QUEUE.
   * @returns Локатор заголовка.
   */
  get emptyPlaceholderTitle(): Locator {
    return this.emptyPlaceholder.locator('h4');
  }

  /**
   * Выполняет вход техником B и выходит со страницы выбора портала, если вход привёл на неё.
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
    if (!this.page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.page.locator('a[href*="play.google.com"]').first());
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.pageLoadTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Открывает "Auto Lynk" из бокового меню и проверяет по ответу списка, что очередь техника пуста.
   * Непустая очередь означает невыполненные Preconditions ("нет ни одного автолинка в QUEUE").
   */
  async openAutoLynkQueue(): Promise<void> {
    await test.step(`Дождаться бокового меню [пункт=${data.menuItem}]`, async () => {
      await this.autoLynkMenuItem.waitFor({ state: 'visible', timeout: data.pageLoadTimeoutMs });
    });
    const listResponse = this.waitForResponse(
      this.page,
      (r: Response) =>
        r.request().method() === 'GET' && new URL(r.url()).pathname === data.api.queueList,
    );
    await this.click(this.autoLynkMenuItem);
    const response = await listResponse;
    await test.step(`Проверить пустую очередь техника [api=${data.api.queueList}]`, async () => {
      if (!response.ok()) throw new Error(`GET ${data.api.queueList}: HTTP ${response.status()}`);
      const body = (await response.json()) as { countTotal?: number; records?: unknown[] };
      const count = body.countTotal ?? body.records?.length ?? 0;
      if (count !== 0)
        throw new Error(`Preconditions: в QUEUE техника B ${count} автолинков, нужно 0`);
    });
    await test.step(`Дождаться вкладки QUEUE [путь=${data.routes.queue}]`, async () => {
      await this.page.waitForURL(new RegExp(`${data.routes.queue}(\\?|$)`), {
        timeout: data.pageLoadTimeoutMs,
      });
    });
    await this.checkClass(this.queueTab, /\bactive\b/);
  }

  /**
   * Выполняет Preconditions: техник B авторизован, открыта вкладка "QUEUE" раздела "Auto Lynk".
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openAutoLynkQueue();
  }

  /**
   * Сценарий AA-900891-001: у техника без автолинков вместо таблицы QUEUE отображается
   * плейсхолдер "No items to display".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEmptyQueuePlaceholder({
    autoLynkQueueEmptyPage: queue,
    expectedResult,
  }: AutoLynkQueueEmptyFixtures): Promise<void> {
    // Шаг 1: просмотреть список вкладки "QUEUE".
    await queue.checkVisibility(queue.emptyPlaceholder, data.expected.placeholder);
    await queue.checkElementCount(queue.visibleTableHeader, 0, data.expected.placeholder);
    await queue.checkElementCount(queue.tableRows, 0, data.expected.placeholder);
    await queue.checkText(queue.emptyPlaceholderTitle, data.texts.placeholderTitle, expectedResult);
  }
}
