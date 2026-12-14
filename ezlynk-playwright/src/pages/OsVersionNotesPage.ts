import { expect, test, type Locator, type Page } from '@playwright/test';
import { OS_VERSION_NOTES as data } from '../testdata/osVersionNotes.js';
import { WebPageObject } from './WebPageObject.js';

type OsVersionNotesFixtures = Parameters<
  Parameters<typeof import('../testdata/osVersionNotesFixtures.js').test>[2]
>[0];

/** Запись версии ОС из списка вкладки "OPERATING SYSTEM". */
type OsVersionRecord = {
  id: number;
  fullUpdateVersion: string;
  device: { name: string; id: number } | null;
  privateComments: string | null;
  releaseNotes: string | null;
};

/** Значения полей боковой панели версии ОС. */
type VersionNotes = { privateComments: string; releaseNotes: string };

/** Поле боковой панели версии ОС: суффикс test-id и шаблон адреса PUT сохранения. */
type NotesField = { testIdSuffix: string; api: RegExp };

const PRIVATE_COMMENTS: NotesField = {
  testIdSuffix: '_private-comments',
  api: data.api.privateComments,
};
const RELEASE_NOTES: NotesField = { testIdSuffix: '_release-notes', api: data.api.releaseNotes };

/**
 * Выбирает исходное значение поля: оставшееся от прерванного прогона новое значение
 * заменяется известным исходным значением версии ОС.
 * @param value Значение поля на сервере до теста.
 * @param newValue Новое значение поля из кейса.
 * @returns Значение, которое вернёт Cleanup.
 */
function selectOriginalValue(value: string | null, newValue: string): string {
  return value === newValue ? data.fallbackOriginal : (value ?? '');
}

/** Вкладка "OPERATING SYSTEM" раздела "EZ LYNK Display" > "Software Versions" с боковой панелью версии ОС. */
export class OsVersionNotesPage extends WebPageObject {
  /** Исходные значения полей версии ОС — их возвращает Cleanup. */
  private originalNotes: VersionNotes | undefined;

  /** Адрес списка версий ОС, который запрашивает вкладка "OPERATING SYSTEM". */
  private listUrl = '';

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит выбранное устройство в выпадающем списке вкладки.
   * @returns Локатор текущего значения списка устройств.
   */
  get deviceDropdown(): Locator {
    return this.page.locator('app-table-filter-dropdown app-dropdown-match .content');
  }

  /**
   * Находит строку версии ОС кейса в списке.
   * @returns Локатор строки версии.
   */
  get versionRow(): Locator {
    return this.page.locator('app-table-body app-table-body-row').filter({
      has: this.page.locator('.name', { hasText: new RegExp(`^\\s*${data.version}\\s*$`) }),
    });
  }

  /**
   * Находит значение "Full update" боковой панели — номер выбранной версии ОС.
   * @returns Локатор значения "Full update".
   */
  get fullUpdateValue(): Locator {
    return this.page.locator('app-pair-content[test-id$="_full-update"]');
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
   * Находит запись версии ОС кейса в ответе списка.
   * @param records Записи списка версий ОС.
   * @returns Запись версии ОС кейса.
   */
  findVersionRecord(records: OsVersionRecord[]): OsVersionRecord {
    const record = records.find(
      ({ fullUpdateVersion, device }) =>
        fullUpdateVersion === data.version && device?.name === data.deviceName,
    );
    if (!record)
      throw new Error(`Версия ОС ${data.version} не найдена в списке "OPERATING SYSTEM"`);
    return record;
  }

  /**
   * Открывает вкладку "OPERATING SYSTEM" и читает запись версии ОС кейса из ответа списка.
   * @param action Переход на вкладку: открытие адреса или перезагрузка страницы.
   * @returns Запись версии ОС кейса.
   */
  async loadOsTab(action: () => Promise<unknown>): Promise<OsVersionRecord> {
    const list = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === data.api.list &&
        response.ok(),
      { timeout: data.loginTimeoutMs },
    );
    list.catch(() => undefined);
    await action();
    const response = await list;
    this.listUrl = response.url();
    const body = (await response.json()) as { records: OsVersionRecord[] };
    await this.checkText(this.deviceDropdown, data.deviceName);
    await this.waitFor(this.versionRow);
    return this.findVersionRecord(body.records);
  }

  /**
   * Открывает вкладку "OPERATING SYSTEM" раздела "Software Versions".
   * @returns Запись версии ОС кейса из ответа списка.
   */
  openOsTab(): Promise<OsVersionRecord> {
    const { baseUrl } = data.adminCredentials;
    return this.loadOsTab(() =>
      test.step(`Открыть вкладку OPERATING SYSTEM [путь=${data.routes.os}]`, () =>
        this.page.goto(new URL(data.routes.os, baseUrl).href, { timeout: data.loginTimeoutMs })),
    );
  }

  /**
   * Шаг 3: обновляет страницу вкладки "OPERATING SYSTEM".
   */
  async openOsTabAgain(): Promise<void> {
    await this.loadOsTab(() =>
      test.step(`Открыть заново страницу вкладки OPERATING SYSTEM [путь=${data.routes.os}]`, () =>
        this.page.reload({ timeout: data.loginTimeoutMs })),
    );
  }

  /**
   * Шаг 1: выбирает версию ОС в списке и ждёт её боковую панель.
   * Клик сразу после загрузки списка иногда теряется, поэтому он повторяется до появления панели;
   * уже выбранную строку повторно не нажимает, чтобы не снять выбор.
   */
  async selectVersion(): Promise<void> {
    await test.step(`Выбрать версию ОС [версия=${data.version}]`, () =>
      expect(async () => {
        const rowClasses = ((await this.versionRow.getAttribute('class')) ?? '').split(/\s+/);
        if (!rowClasses.includes('selected')) await this.versionRow.click();
        await expect(this.fullUpdateValue).toHaveText(data.version, {
          timeout: data.rowClickTimeoutMs,
        });
      }).toPass({ timeout: data.loginTimeoutMs }));
    await this.waitFor(this.locateField(PRIVATE_COMMENTS));
    await this.waitFor(this.locateField(RELEASE_NOTES));
  }

  /**
   * Запоминает время в браузере, после которого ожидается перечитывание списка версий ОС.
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
   * Ждёт, пока страница целиком прочитает список версий ОС, запрошенный после заданного времени.
   * @param since Время performance.now(), после которого начат запрос.
   */
  async waitForListReload(since: number): Promise<void> {
    await test.step(`Дождаться перечитывания списка версий ОС [api=${data.api.list}]`, () =>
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
    saved.catch(() => undefined);
    await this.click(component.locator('.textarea__content__field__actions__button-ok'));
    await saved;
    await this.waitForListReload(since);
  }

  /**
   * Читает значения полей версии ОС кейса запросом сессии администратора.
   * @returns Значения "Private comments" и "Release notes" на сервере.
   */
  readServerNotes(): Promise<VersionNotes> {
    return test.step(`Прочитать заметки версии ОС [api=${data.api.list}]`, async () => {
      const response = await this.page.request.get(this.listUrl);
      if (!response.ok()) throw new Error(`Список версий ОС не прочитан: ${response.status()}`);
      const record = this.findVersionRecord(
        ((await response.json()) as { records: OsVersionRecord[] }).records,
      );
      return {
        privateComments: record.privateComments ?? '',
        releaseNotes: record.releaseNotes ?? '',
      };
    });
  }

  /**
   * Выполняет Preconditions: вход администратором, вкладка "OPERATING SYSTEM" устройства "bengal",
   * исходные значения полей версии ОС зафиксированы.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    const record = await this.openOsTab();
    this.originalNotes = {
      privateComments: selectOriginalValue(record.privateComments, data.newPrivateComments),
      releaseNotes: selectOriginalValue(record.releaseNotes, data.newReleaseNotes),
    };
  }

  /**
   * Cleanup: возвращает исходные значения полей, которые изменились на сервере,
   * и сверяет их с сервером.
   */
  async restoreOriginalNotes(): Promise<void> {
    const original = this.originalNotes;
    if (!original) return;
    const current = await this.readServerNotes();
    const changed = [
      { field: PRIVATE_COMMENTS, value: original.privateComments, now: current.privateComments },
      { field: RELEASE_NOTES, value: original.releaseNotes, now: current.releaseNotes },
    ].filter(({ value, now }) => value !== now);
    if (changed.length) {
      await this.openOsTab();
      await this.selectVersion();
      for (const { field, value } of changed) await this.saveField(field, value);
    }
    await this.checkDeepEqual(
      await this.readServerNotes(),
      original,
      'Исходные "Private comments" и "Release notes" версии ОС',
    );
  }

  /**
   * Сценарий AA-901325-001: правка "Private comments" и "Release notes" версии ОС сохраняется
   * после обновления страницы.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkNotesKeptAfterReload({
    osVersionNotesPage: page,
    expectedResult,
  }: OsVersionNotesFixtures): Promise<void> {
    // Шаг 1: выбрать версию ОС устройства "bengal".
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
    // Шаг 3: обновить страницу и снова выбрать ту же версию ОС.
    await page.openOsTabAgain();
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
