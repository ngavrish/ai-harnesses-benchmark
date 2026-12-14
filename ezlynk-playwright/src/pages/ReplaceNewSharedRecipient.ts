import { expect, test, type Locator, type Page } from '@playwright/test';
import { ECU_PROFILE_REPLACE_NEW_SHARED as data } from '../testdata/ecuProfileReplaceNewShared.w7.js';
import { WebPageObject } from './WebPageObject.w7-1.js';

/** Сколько порций таблицы корня Cal ID догружать прокруткой в поисках строки. */
const MAX_LIST_PORTIONS = 15;
/** Сколько ждать новой порции строк после прокрутки. */
const LIST_PORTION_TIMEOUT_MS = 12_000;
/** Сколько раз прокручивать таблицу, если следующая порция не пришла. */
const LIST_SCROLL_ATTEMPTS = 3;
/** Прокрутка колёсиком над последней строкой таблицы. */
const LAZY_WHEEL_PX = 2000;

/**
 * Техник-получатель B ("AAT-ECU Tech B") кейса AA-900532-001 в отдельной сессии браузера: вход,
 * корневая Public-папка Cal ID и поиск строки профиля прокруткой с догрузкой порций.
 */
export class ReplaceNewSharedRecipient extends WebPageObject {
  /**
   * Связывает получателя с браузерной страницей его отдельной сессии.
   * @param page Браузерная страница отдельного контекста браузера.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит строки таблицы папки Cal ID получателя.
   * @returns Локатор строк таблицы.
   */
  get listRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит строку профиля в таблице получателя по имени (полное имя — в атрибуте title).
   * @param name Имя профиля.
   * @returns Локатор строки профиля.
   */
  getProfileRow(name: string): Locator {
    return this.page
      .locator('app-table-body-row[test-id^="ecu_profile_id_"]')
      .filter({ has: this.page.locator(`.profile-name-link[title="${name}"]`) });
  }

  /**
   * Открывает путь стенда с увеличенным тайм-аутом загрузки страницы.
   * @param path Путь внутри веб-приложения.
   */
  async openRoute(path: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${path}]`, async () => {
      await this.page.goto(new URL(path, data.recipientCredentials.baseUrl).href, {
        timeout: data.loginTimeoutMs,
      });
    });
  }

  /**
   * Выполняет вход техником B и выбирает портал TECHNICIAN, если вход привёл на выбор портала.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.recipientCredentials;
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_B_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
    if (!this.page.url().includes(data.routes.onboarding)) return;
    // "Access now" теряет клик до загрузки пользователя; ссылки магазинов приложений появляются после неё.
    await this.waitFor(this.page.locator('a[href*="play.google.com"]').first());
    await this.click(this.page.getByText('Access now', { exact: true }).first());
    await test.step(`Дождаться выхода из выбора портала [путь=${data.routes.onboarding}]`, async () => {
      await this.page.waitForURL(
        (url) =>
          url.pathname.startsWith('/wp/') && !url.pathname.startsWith(data.routes.onboarding),
        { timeout: data.loginTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Догружает порции таблицы прокруткой, как пользователь, пока строка не появится или список
   * не перестанет расти.
   * @param row Строка профиля.
   * @returns true, если строка появилась.
   */
  async scrollToListRow(row: Locator): Promise<boolean> {
    const rows = this.listRows;
    await test.step(`Дождаться строк таблицы получателя [локатор=${rows}]`, () =>
      rows.first().waitFor({ timeout: data.slowResponseTimeoutMs }));
    for (let portion = 0; portion < MAX_LIST_PORTIONS; portion += 1) {
      if ((await row.count()) > 0) return true;
      const shown = await rows.count();
      let grown = false;
      for (let attempt = 1; attempt <= LIST_SCROLL_ATTEMPTS && !grown; attempt += 1) {
        await test.step(`Прокрутить таблицу получателя до следующей порции [строк=${shown}, попытка=${attempt}]`, async () => {
          const last = rows.last();
          await last.scrollIntoViewIfNeeded();
          await last.hover();
          await this.page.mouse.wheel(0, LAZY_WHEEL_PX);
        });
        grown = await expect(rows)
          .not.toHaveCount(shown, { timeout: LIST_PORTION_TIMEOUT_MS })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) break;
    }
    return (await row.count()) > 0;
  }

  /**
   * Открывает корневую Public-папку Cal ID с сортировкой по имени по возрастанию и ищет строку
   * прокруткой с догрузкой порций.
   * @param row Строка профиля.
   * @returns true, если строка найдена.
   */
  async openRootAtRow(row: Locator): Promise<boolean> {
    await this.openRoute(`${data.routes.publicFolder}${data.routes.ascSort}`);
    return this.scrollToListRow(row);
  }

  /**
   * Preconditions получателя: дожидается расшаренного профиля в корне Cal ID, открывая папку заново
   * (шара появляется у получателя с задержкой).
   * @param name Имя расшаренного профиля.
   */
  async waitForSharedProfile(name: string): Promise<void> {
    const row = this.getProfileRow(name);
    const deadline = Date.now() + data.recipientWaitMs;
    while (!(await this.openRootAtRow(row))) {
      if (Date.now() > deadline)
        throw new Error(`Расшаренный профиль "${name}" не появился в корне Cal ID получателя`);
    }
  }
}
