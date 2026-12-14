import { expect, test, type Locator, type Page } from '@playwright/test';
import { APP_VERSION_NOTES as data } from '../testdata/appVersionNotes.js';
import { WebPageObject } from './WebPageObject.w6-1.js';

type AppVersionNotesFixtures = Parameters<
  Parameters<typeof import('../testdata/appVersionNotesFixtures.w6.js').test>[2]
>[0];

/** Значения полей боковой панели версии. */
type VersionNotes = { privateComments: string; releaseNotes: string };

/** Поле боковой панели версии: суффикс test-id и шаблон адреса PUT сохранения. */
type NotesField = { testIdSuffix: string; api: RegExp };

const PRIVATE_COMMENTS: NotesField = {
  testIdSuffix: '_private-comments',
  api: data.api.privateComments,
};
const RELEASE_NOTES: NotesField = { testIdSuffix: '_release-notes', api: data.api.releaseNotes };

/**
 * Выбирает исходное значение поля: пустое или оставшееся от прерванного прогона новое значение
 * заменяется известным исходным значением версии.
 * @param value Значение поля на боковой панели до теста.
 * @param newValue Новое значение поля из кейса.
 * @returns Значение, которое вернёт Cleanup.
 */
function selectOriginalValue(value: string, newValue: string): string {
  return !value || value === newValue ? data.fallbackOriginal : value;
}

/** Вкладка "APPS" раздела "EZ LYNK Display" > "Software Versions" с боковой панелью версии. */
export class AppVersionNotesPage extends WebPageObject {
  /** Исходные значения полей версии — их возвращает Cleanup. */
  private originalNotes: VersionNotes | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит выбранное приложение в выпадающем списке вкладки.
   * @returns Локатор текущего значения списка приложений.
   */
  get applicationDropdown(): Locator {
    return this.page.locator('app-table-filter-dropdown app-dropdown-match .content');
  }

  /**
   * Находит строку версии кейса в списке.
   * @returns Локатор строки версии.
   */
  get versionRow(): Locator {
    const name = data.version.replaceAll('.', '\\.');
    return this.page
      .locator('app-table-body app-table-body-row')
      .filter({ has: this.page.locator('.name', { hasText: new RegExp(`^\\s*${name}\\s*$`) }) });
  }

  /**
   * Находит поле боковой панели.
   * @param field Поле "Private comments" или "Release notes".
   * @returns Локатор компонента поля.
   */
  locateField(field: NotesField): Locator {
    return this.page.locator(`app-textarea[test-id$="${field.testIdSuffix}"]`);
  }

  /**
   * Находит отображаемое значение поля боковой панели.
   * @param field Поле "Private comments" или "Release notes".
   * @returns Локатор текста поля.
   */
  locateFieldValue(field: NotesField): Locator {
    return this.locateField(field).locator('p.textarea__content__field__field-item_text_preview');
  }

  /**
   * Выполняет вход администратором AA.
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.adminCredentials;
    await test.step(`Открыть форму входа [учётная_запись=${'ADMIN_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Открывает вкладку "APPS" и ждёт список версий, который запрашивает само приложение.
   * @param action Переход на вкладку: открытие адреса или перезагрузка страницы.
   */
  async loadAppsTab(action: () => Promise<unknown>): Promise<void> {
    const list = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === data.api.list &&
        response.ok(),
      { timeout: data.loginTimeoutMs },
    );
    await action();
    await list;
    await this.checkText(this.applicationDropdown, data.applicationName);
    await this.waitFor(this.versionRow);
  }

  /**
   * Открывает вкладку "APPS" раздела "Software Versions".
   */
  async openAppsTab(): Promise<void> {
    const { baseUrl } = data.adminCredentials;
    await this.loadAppsTab(() =>
      test.step(`Открыть вкладку APPS [путь=${data.routes.apps}]`, () =>
        this.page.goto(new URL(data.routes.apps, baseUrl).href, { timeout: data.loginTimeoutMs })),
    );
  }

  /**
   * Шаг 3: обновляет страницу вкладки "APPS".
   */
  async openAppsTabAgain(): Promise<void> {
    await this.loadAppsTab(() =>
      test.step(`Открыть заново страницу вкладки APPS [путь=${data.routes.apps}]`, () =>
        this.page.reload({ timeout: data.loginTimeoutMs })),
    );
  }

  /**
   * Шаг 1: выбирает версию в списке и ждёт боковую панель.
   * Клик сразу после загрузки списка иногда теряется, поэтому он повторяется.
   */
  async selectVersion(): Promise<void> {
    await test.step(`Выбрать версию приложения [версия=${data.version}]`, () =>
      expect(async () => {
        await this.versionRow.click();
        await this.locateField(PRIVATE_COMMENTS).waitFor({ timeout: data.rowClickTimeoutMs });
      }).toPass({ timeout: data.loginTimeoutMs }));
    await this.waitFor(this.locateField(RELEASE_NOTES));
  }

  /**
   * Запоминает время в браузере, после которого ожидается перечитывание списка версий.
   * @returns Время performance.now() страницы.
   */
  readBrowserTime(): Promise<number> {
    return test.step(`Запомнить время браузера [api=${data.api.list}]`, () =>
      this.page.evaluate(() => {
        performance.clearResourceTimings();
        return performance.now();
      }));
  }

  /**
   * Ждёт, пока страница целиком прочитает список версий, запрошенный после заданного времени.
   * @param since Время performance.now(), после которого начат запрос.
   */
  async waitForListReload(since: number): Promise<void> {
    await test.step(`Дождаться перечитывания списка версий [api=${data.api.list}]`, () =>
      this.page.waitForFunction(
        ({ path, start }) =>
          performance
            .getEntriesByType('resource')
            .some(
              (entry) =>
                new URL(entry.name).pathname === path &&
                entry.startTime >= start &&
                (entry as PerformanceResourceTiming).responseEnd > 0,
            ),
        { path: data.api.list, start: since },
        { timeout: data.loginTimeoutMs },
      ));
  }

  /**
   * Шаг 2: вводит значение в поле боковой панели и сохраняет его иконкой подтверждения.
   * @param field Поле "Private comments" или "Release notes".
   * @param value Новое значение поля.
   */
  async saveField(field: NotesField, value: string): Promise<void> {
    const component = this.locateField(field);
    await this.click(this.locateFieldValue(field));
    await this.fill(component.locator('textarea'), value);
    const since = await this.readBrowserTime();
    const saved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'PUT' &&
        field.api.test(new URL(response.url()).pathname) &&
        response.ok(),
    );
    await this.click(component.locator('.textarea__content__field__actions__button-ok'));
    await saved;
    await this.waitForListReload(since);
  }

  /**
   * Читает значения полей с боковой панели выбранной версии.
   * @returns Значения "Private comments" и "Release notes" на экране.
   */
  readShownNotes(): Promise<VersionNotes> {
    return test.step(`Прочитать заметки версии на боковой панели [версия=${data.version}]`, async () => ({
      privateComments: (await this.locateFieldValue(PRIVATE_COMMENTS).innerText()).trim(),
      releaseNotes: (await this.locateFieldValue(RELEASE_NOTES).innerText()).trim(),
    }));
  }

  /**
   * Открывает вкладку "APPS" заново, выбирает версию кейса и читает её поля с экрана.
   * @returns Значения "Private comments" и "Release notes" на боковой панели.
   */
  async openVersionNotes(): Promise<VersionNotes> {
    await this.openAppsTab();
    await this.selectVersion();
    return this.readShownNotes();
  }

  /**
   * Выполняет Preconditions: вход администратором, вкладка "APPS" приложения "EZ LYNK ELD",
   * исходные значения полей версии зафиксированы с боковой панели.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    const shown = await this.openVersionNotes();
    this.originalNotes = {
      privateComments: selectOriginalValue(shown.privateComments, data.newPrivateComments),
      releaseNotes: selectOriginalValue(shown.releaseNotes, data.newReleaseNotes),
    };
    // Шаг 1 кейса начинается со списка без выбранной версии.
    await this.openAppsTab();
  }

  /**
   * Cleanup: на боковой панели возвращает исходные значения изменённых полей,
   * затем открывает вкладку заново и сверяет поля на экране.
   */
  async restoreOriginalNotes(): Promise<void> {
    const original = this.originalNotes;
    if (!original) return;
    const current = await this.openVersionNotes();
    const changed = [
      { field: PRIVATE_COMMENTS, value: original.privateComments, now: current.privateComments },
      { field: RELEASE_NOTES, value: original.releaseNotes, now: current.releaseNotes },
    ].filter(({ value, now }) => value !== now);
    for (const { field, value } of changed) await this.saveField(field, value);
    await this.checkDeepEqual(
      await this.openVersionNotes(),
      original,
      'Исходные "Private comments" и "Release notes" версии',
    );
  }

  /**
   * Сценарий AA-901315-001: правка "Private comments" и "Release notes" сохраняется после
   * обновления страницы.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkNotesKeptAfterReload({
    appVersionNotesPage: page,
    expectedResult,
  }: AppVersionNotesFixtures): Promise<void> {
    // Шаг 1: выбрать версию "EZ LYNK ELD".
    await page.selectVersion();
    // Шаг 2: ввести и подтвердить новые значения обоих полей.
    await page.saveField(PRIVATE_COMMENTS, data.newPrivateComments);
    await page.saveField(RELEASE_NOTES, data.newReleaseNotes);
    // 2.1: в полях отображаются новые значения.
    await page.checkText(
      page.locateFieldValue(PRIVATE_COMMENTS),
      data.newPrivateComments,
      data.expected.privateCommentsShown,
    );
    await page.checkText(
      page.locateFieldValue(RELEASE_NOTES),
      data.newReleaseNotes,
      data.expected.releaseNotesShown,
    );
    // Шаг 3: обновить страницу и снова выбрать ту же версию.
    await page.openAppsTabAgain();
    await page.selectVersion();
    // 3.1: после обновления значения сохранены.
    await page.checkText(
      page.locateFieldValue(PRIVATE_COMMENTS),
      data.newPrivateComments,
      data.expected.privateCommentsKept,
    );
    await page.checkText(
      page.locateFieldValue(RELEASE_NOTES),
      data.newReleaseNotes,
      expectedResult,
    );
  }
}
