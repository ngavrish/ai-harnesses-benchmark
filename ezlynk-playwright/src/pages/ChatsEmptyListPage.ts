import { test, type Locator, type Page, type Response } from '@playwright/test';
import { CHATS_EMPTY_LIST as data } from '../testdata/chatsEmptyList.js';
import { WebPageObject } from './WebPageObject.w6.js';

type ChatsEmptyListFixtures = Parameters<
  Parameters<typeof import('../testdata/chatsEmptyListFixtures.js').test>[2]
>[0];

/**
 * Считает чаты в ответе списка контактов: {"unreadCount":0,"chats":{"countTotal":0,"records":[]}}.
 * @param body Тело ответа списка контактов чата.
 * @returns Число чатов; -1, если формат ответа не распознан.
 */
function countChats(body: unknown): number {
  const chats = (body as { chats?: { countTotal?: unknown; records?: unknown } } | null)?.chats;
  if (typeof chats?.countTotal === 'number') return chats.countTotal;
  if (Array.isArray(chats?.records)) return chats.records.length;
  return -1;
}

/**
 * Панель "CHATS" верхнего меню портала техника B (кейс AA-900938-001).
 * Preconditions: вход техником B, страница "Customers"; у техника нет кастомеров и чатов.
 * Сценарий открывает панель иконкой чата и проверяет плейсхолдер пустого списка. Данные стенда не меняются.
 */
export class ChatsEmptyListPage extends WebPageObject {
  /**
   * Связывает страницу кейса с браузерной страницей теста.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит иконку чата в верхнем меню.
   * @returns Локатор кнопки панели "CHATS".
   */
  get chatsButton(): Locator {
    return this.page.locator('app-chat-general-indicator');
  }

  /**
   * Находит раскрытую панель "CHATS".
   * @returns Локатор открытой панели.
   */
  get openChats(): Locator {
    return this.page.locator('app-chat-list.opened');
  }

  /**
   * Находит плейсхолдер пустого списка чатов в открытой панели.
   * @returns Локатор текста плейсхолдера.
   */
  get emptyPlaceholder(): Locator {
    return this.openChats.locator('.chat-list__empty');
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
    if (!new URL(this.page.url()).pathname.startsWith(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.page.locator('a[href*="play.google.com"]').first());
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      // После "Access now" страница перезагружается; событие load у неё может не наступить.
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.pageLoadTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Preconditions: техник B авторизован, открыта страница "Customers", контакты чата загружены и пусты.
   * Плейсхолдер панели показывается и при ошибке загрузки, поэтому неуспешный ответ — ошибка подготовки.
   */
  async prepareCase(): Promise<void> {
    // Слушатель подключается до входа: контакты запрашиваются сразу после авторизации.
    // Ответы, пришедшие на странице выбора портала (до перезагрузки "Access now"), не учитываются.
    const contacts = this.page.waitForResponse(
      (response: Response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === data.api.contacts &&
        !new URL(response.frame().url()).pathname.startsWith(data.routes.onboarding),
      { timeout: data.contactsTimeoutMs },
    );
    // Если вход упадёт раньше ответа, отказ ожидания не должен стать необработанным.
    contacts.catch(() => undefined);
    await this.logIn();
    await test.step(`Дождаться страницы "Customers" [путь=${data.routes.customers}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.customers), {
        timeout: data.pageLoadTimeoutMs,
        waitUntil: 'commit',
      });
    });
    await test.step(`Проверить отсутствие чатов техника [запрос=${data.api.contacts}]`, async () => {
      const response = await contacts;
      if (!response.ok())
        throw new Error(`Preconditions: ${data.api.contacts} → HTTP ${response.status()}`);
      const count = countChats(await response.json());
      if (count !== 0)
        throw new Error(
          `Preconditions: у техника B ${count} чатов (или ответ не распознан), нужно 0`,
        );
    });
    await this.waitFor(this.chatsButton);
  }

  /**
   * Сценарий AA-900938-001: пустая панель "CHATS" показывает плейсхолдер "You don't have any chats yet".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkEmptyChatsPlaceholder({
    chatsEmptyListPage: chats,
    expectedResult,
  }: ChatsEmptyListFixtures): Promise<void> {
    // Шаг 1: иконка чата в верхнем меню открывает панель "CHATS".
    await chats.click(chats.chatsButton);
    await chats.waitFor(chats.openChats);
    await chats.checkVisibility(chats.emptyPlaceholder, data.expected.placeholderShown);
    await chats.checkText(chats.emptyPlaceholder, data.emptyPlaceholder, expectedResult);
  }
}
