import { test, type Locator } from '@playwright/test';
import { DEMO_HISTORY_EXPIRED as data } from '../testdata/demoHistoryExpired.js';
import { DemoBinaryRequiredPage } from './DemoBinaryRequiredPage.js';

type DemoHistoryExpiredFixtures = Parameters<
  Parameters<typeof import('../testdata/demoHistoryExpiredFixtures.js').test>[2]
>[0];

/** Запись истории браузера: идентификатор, адрес и заголовок страницы. */
export type HistoryEntry = { id: number; url: string; title: string };

/**
 * Экранирует спецсимволы регулярного выражения в тексте.
 * @param text Исходный текст.
 * @returns Текст, безопасный для вставки в регулярное выражение.
 */
function formatLiteralPattern(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * История браузера вкладки техника A и переход из неё на страницу "ECU EDITOR" demo-профиля старше 48 часов.
 * Страница chrome://history в изолированном контексте автотестов недоступна, поэтому история читается из
 * журнала переходов вкладки (Chrome DevTools Protocol), а выбор записи — переход к этой записи истории.
 */
export class DemoHistoryExpiredPage extends DemoBinaryRequiredPage {
  /**
   * Находит блок плейсхолдера несуществующей страницы.
   * @returns Локатор блока с картинкой 404 и текстом.
   */
  get notFoundPlaceholder(): Locator {
    return this.page.locator('.not-found-page-error');
  }

  /**
   * Находит картинку "404" плейсхолдера.
   * @returns Локатор картинки.
   */
  get notFoundImage(): Locator {
    return this.notFoundPlaceholder.locator('img');
  }

  /**
   * Находит текст плейсхолдера.
   * @returns Локатор текста "Ooops, this page doesn't seem to exist".
   */
  get notFoundMessage(): Locator {
    return this.notFoundPlaceholder.locator('p');
  }

  /**
   * Переводит адрес записи истории в путь на стенде (без адреса сервера), чтобы не выводить его в отчёт.
   * @param url Полный адрес записи истории.
   * @returns Путь с параметрами для адресов стенда, иначе исходный адрес.
   */
  formatStandPath(url: string): string {
    return url.startsWith(`${data.baseUrl}/`) ? url.slice(data.baseUrl.length) : url;
  }

  /**
   * Выполняет Preconditions: вход техником A, страница "ECU EDITOR" demo-профиля в истории вкладки
   * и стартовая страница "ECU Profiles" (вкладка PUBLIC).
   */
  async prepareHistory(): Promise<void> {
    await this.logIn();
    await this.openRoute(data.recordedDemo.path);
    // ECU Editor дорисовывает содержимое после загрузки страницы; под нагрузкой это до минуты.
    await test.step(`Дождаться содержимого ECU Editor [локатор=${this.notFoundPlaceholder}]`, () =>
      this.notFoundPlaceholder.waitFor({ state: 'visible', timeout: data.pageTimeoutMs }));
    await this.openCalIdTable('public');
  }

  /**
   * Выполняет шаг 1: открывает историю браузера вкладки техника A.
   * @returns Записи истории браузера.
   */
  async openBrowserHistory(): Promise<HistoryEntry[]> {
    return test.step(`Открыть историю браузера [вкладка=${'ECU Profiles'}]`, async () => {
      const session = await this.page.context().newCDPSession(this.page);
      try {
        const history = await session.send('Page.getNavigationHistory');
        return history.entries.map(({ id, url, title }) => ({ id, url, title }));
      } finally {
        await session.detach();
      }
    });
  }

  /**
   * Выполняет шаг 2: выбирает запись истории браузера и дожидается отрисовки открытой страницы.
   * @param entry Выбранная запись истории.
   */
  async openHistoryEntry(entry: HistoryEntry): Promise<void> {
    await test.step(`Открыть запись истории браузера [адрес=${data.recordedDemo.path}, заголовок=${entry.title}]`, async () => {
      const session = await this.page.context().newCDPSession(this.page);
      try {
        await session.send('Page.navigateToHistoryEntry', { entryId: entry.id });
      } finally {
        await session.detach();
      }
      await this.page.waitForURL(entry.url, { timeout: data.pageTimeoutMs });
    });
    await test.step(`Дождаться содержимого ECU Editor [локатор=${this.notFoundPlaceholder}]`, () =>
      this.notFoundPlaceholder.waitFor({ state: 'visible', timeout: data.pageTimeoutMs }));
  }

  /**
   * Сценарий AA-900747-001: в истории браузера есть запись страницы "ECU EDITOR" demo-профиля, созданного
   * не менее 48 часов назад; переход по ней показывает плейсхолдер с ошибкой 404.
   * @param fixtures Подготовленная вкладка техника A и текст ожидаемого результата.
   */
  static async checkExpiredDemoHistory({
    demoHistoryExpiredPage: demoPage,
    expectedResult,
  }: DemoHistoryExpiredFixtures): Promise<void> {
    // Preconditions: demo-профиль создан не менее чем за 48 часов до шага 1.
    await demoPage.checkMinimum(
      Date.now() - Date.parse(data.recordedDemo.createdAt),
      data.minDemoAgeMs,
      'возраст demo-профиля, мс',
    );
    const editorPath = data.recordedDemo.path;

    // Шаг 1: история браузера.
    const entries = await demoPage.openBrowserHistory();
    await demoPage.checkContains(
      entries.map(({ url }) => demoPage.formatStandPath(url)),
      editorPath,
      'адреса записей истории браузера',
      data.expected.historyEntry,
    );
    const entry = entries.find(({ url }) => demoPage.formatStandPath(url) === editorPath);
    if (!entry)
      throw new Error('Запись страницы ECU EDITOR demo-профиля не найдена в истории браузера');
    await demoPage.checkEqual(
      entry.title,
      data.editorTitle,
      'заголовок записи demo-профиля в истории браузера',
      data.expected.historyEntry,
    );

    // Шаг 2: выбор записи страницы "ECU EDITOR" demo-профиля.
    await demoPage.openHistoryEntry(entry);
    await demoPage.checkUrl(
      demoPage.page,
      new RegExp(`^https?://[^/]+${formatLiteralPattern(editorPath)}$`),
      {},
      data.expected.placeholder,
    );
    await demoPage.checkTitle(
      demoPage.page,
      data.editorTitle,
      undefined,
      data.expected.placeholder,
    );
    await demoPage.checkVisibility(demoPage.notFoundImage, data.expected.placeholder);
    await demoPage.checkAttribute(
      demoPage.notFoundImage,
      'src',
      data.notFoundImage,
      {},
      data.expected.placeholder,
    );
    await demoPage.checkText(
      demoPage.notFoundMessage,
      new RegExp(`^\\s*${formatLiteralPattern(data.notFoundText)}\\s*$`),
      expectedResult,
    );
  }
}
