import { expect, test, type Locator, type Page } from '@playwright/test';
import { RELEASE_NOTES_ADD as data } from '../testdata/releaseNotesAdd.js';
import { isRunName } from '../testdata/runData.js';
import { WebPageObject } from './WebPageObject.js';

type ReleaseNotesAddFixtures = Parameters<
  Parameters<typeof import('../testdata/releaseNotesAddFixtures.js').test>[2]
>[0];

/** Значения строки записи в таблице вкладки. */
export type NoteRow = { version: string; platform: string; notes: string };

/** Состояние после нажатия "Add": показано ли подтверждение, число и значения строк новой записи. */
type AddedNoteState = { confirmationShown: boolean; rows: number; row: NoteRow | null };

/** Запись вкладки CLOUD из ответа API списка. */
type ListRecord = { id: number; notes: string | null };

const ROW_SELECTOR = 'app-admin-release-notes-list app-table-body-row';

/** Окно "ADD NOTES" и удаление записи на вкладке CLOUD раздела "Release Notes (What's New)" администратора. */
export class ReleaseNotesAddPage extends WebPageObject {
  /** Вход администратором выполнен — Cleanup может читать список и удалять записи. */
  private signedIn = false;

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Возвращает запись кейса (платформа, версия, текст с меткой прогона); наследники подставляют свою запись.
   * @returns Значения записи кейса.
   */
  protected get note(): NoteRow {
    return data.note;
  }

  /**
   * Находит строки таблицы Release Notes.
   * @returns Локатор строк.
   */
  get noteRows(): Locator {
    return this.page.locator(ROW_SELECTOR);
  }

  /**
   * Находит кнопку "Add notes" над таблицей.
   * @returns Локатор кнопки.
   */
  get addNotesButton(): Locator {
    return this.page.locator('app-button-icon', { hasText: data.buttons.addNotes });
  }

  /**
   * Находит содержимое окна "ADD NOTES" (сам хост app-modal имеет нулевой размер).
   * @returns Локатор окна.
   */
  get addModal(): Locator {
    return this.page.locator('app-admin-release-note-modal .app-modal__content');
  }

  /**
   * Находит поле "Select platform" окна "ADD NOTES".
   * @returns Локатор поля выбора платформы.
   */
  get modalPlatformField(): Locator {
    return this.addModal.locator('app-dropdown[formcontrolname="platform"] app-dropdown-match');
  }

  /**
   * Находит поле "Version" окна "ADD NOTES".
   * @returns Локатор поля версии.
   */
  get versionInput(): Locator {
    return this.addModal.locator('input[formcontrolname="versionName"]');
  }

  /**
   * Находит поле "Enter notes" окна "ADD NOTES".
   * @returns Локатор поля текста заметок.
   */
  get notesInput(): Locator {
    return this.addModal.locator('textarea[formcontrolname="notes"]');
  }

  /**
   * Находит кнопку "Add" окна "ADD NOTES".
   * @returns Локатор кнопки.
   */
  get addButton(): Locator {
    return this.addModal.locator('app-modal-footer app-button', {
      hasText: new RegExp(`^\\s*${data.buttons.add}\\s*$`, 'u'),
    });
  }

  /**
   * Находит подтверждение сохранения (компоненты уведомлений приложения).
   * @returns Локатор уведомления.
   */
  get confirmation(): Locator {
    return this.page.locator(data.confirmationSelector);
  }

  /**
   * Находит строки записи этого прогона по тексту ячейки "Release Notes" (текст содержит метку прогона).
   * @returns Локатор строк.
   */
  get caseNoteRows(): Locator {
    return this.noteRows.filter({
      has: this.page.locator('app-table-body-cell', { hasText: this.note.notes }),
    });
  }

  /**
   * Находит пункт "Delete" меню 3dot строки.
   * @returns Локатор пункта меню.
   */
  get deleteMenuItem(): Locator {
    return this.page.locator('app-context-menu-item', { hasText: data.buttons.delete });
  }

  /**
   * Находит окно "DELETE RELEASE NOTES".
   * @returns Локатор окна.
   */
  get deleteModal(): Locator {
    return this.page.locator('app-delete-modal').filter({
      has: this.page.locator('.title', { hasText: data.deleteModalTitle }),
    });
  }

  /**
   * Находит кнопку "Delete" окна "DELETE RELEASE NOTES".
   * @returns Локатор кнопки.
   */
  get deleteConfirmButton(): Locator {
    return this.deleteModal.locator('app-button', {
      hasText: new RegExp(`^\\s*${data.buttons.delete}\\s*$`, 'u'),
    });
  }

  /**
   * Находит пункт выпадающего списка платформ окна "ADD NOTES".
   * @param name Название платформы.
   * @returns Локатор пункта.
   */
  getModalPlatformItem(name: string): Locator {
    return this.addModal
      .locator('app-dropdown[formcontrolname="platform"] app-dropdown-item')
      .filter({ has: this.page.getByText(name, { exact: true }) });
  }

  /**
   * Выполняет вход администратором AA (стартовая страница администратора — Firmware Versions).
   */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.credentials;
    await this.goto(this.page, baseUrl);
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: data.buttons.logIn }));
    await test.step(`Дождаться стартовой страницы администратора [путь=${data.routes.firmware}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.firmware), {
        timeout: data.loginTimeoutMs,
      });
    });
    this.signedIn = true;
  }

  /**
   * Запрашивает в браузере все записи вкладки CLOUD.
   * @returns Общее число записей и записи вкладки.
   */
  async readCloudRecords(): Promise<{ total: number; records: ListRecord[] }> {
    return test.step(`Прочитать записи вкладки через API [путь=${data.api.cloudList}]`, async () =>
      this.page.evaluate(async (path) => {
        /**
         * Читает первую страницу списка вкладки заданного размера.
         * @param take Число запрашиваемых записей.
         * @returns Общее число записей и записи страницы.
         */
        const read = async (take: number) => {
          const response = await fetch(`${path}?skip=0&take=${take}`, {
            headers: { Accept: 'application/json' },
          });
          if (!response.ok) throw new Error(`Список записей не загрузился: ${response.status}`);
          return (await response.json()) as { countTotal: number; records: ListRecord[] };
        };
        const { countTotal } = await read(1);
        const { records } = await read(Math.max(countTotal, 1));
        return { total: countTotal, records };
      }, data.api.cloudList));
  }

  /**
   * Находит записи этого прогона (текст заметок с меткой прогона) через API.
   * @returns Идентификаторы записей прогона.
   */
  async readRunNoteIds(): Promise<number[]> {
    const { records } = await this.readCloudRecords();
    return records
      .filter((record) => record.notes !== null && isRunName(record.notes))
      .map((record) => record.id);
  }

  /**
   * Прокручивает список, пока бесконечная прокрутка не подгрузит все записи вкладки.
   * @param total Число записей вкладки.
   */
  async loadAllRows(total: number): Promise<void> {
    for (
      let loaded = await this.noteRows.count();
      loaded < total;
      loaded = await this.noteRows.count()
    ) {
      const nextPage = this.page.waitForResponse((response) => {
        const url = new URL(response.url());
        return (
          url.pathname === data.api.cloudList && url.searchParams.get('skip') === String(loaded)
        );
      });
      await test.step(`Прокрутить список записей [загружено=${loaded}, всего=${total}]`, async () => {
        await this.noteRows.last().scrollIntoViewIfNeeded();
        await this.page.mouse.wheel(0, data.scrollStepPx);
        const response = await nextPage;
        if (!response.ok()) throw new Error(`Страница списка не загрузилась: ${response.status()}`);
        await this.noteRows.nth(loaded).waitFor();
      });
    }
  }

  /**
   * Открывает вкладку CLOUD раздела "Release Notes (What's New)" по адресу и ждёт первую страницу списка.
   * Боковое меню администратора раскрывается только наведением, поэтому раздел открывается по адресу.
   */
  async openCloudTab(): Promise<void> {
    const firstPage = this.page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname === data.api.cloudList && url.searchParams.get('skip') === '0';
    });
    await this.goto(this.page, new URL(data.routes.cloudTab, data.credentials.baseUrl).href);
    await test.step(`Дождаться списка вкладки [путь=${data.api.cloudList}]`, async () => {
      const response = await firstPage;
      if (!response.ok()) throw new Error(`Список записей не загрузился: ${response.status()}`);
    });
    await this.waitFor(this.noteRows.first());
    await this.waitFor(this.addNotesButton);
  }

  /**
   * Удаляет через UI первую строку записи прогона: 3dot → "Delete" → "Delete" в окне "DELETE RELEASE NOTES".
   */
  async deleteFirstRunNote(): Promise<void> {
    await this.openCloudTab();
    await this.loadAllRows((await this.readCloudRecords()).total);
    await this.click(
      this.caseNoteRows.first().locator('app-release-notes-context-menu .dropdown-icon'),
    );
    await this.click(this.deleteMenuItem);
    await this.waitFor(this.deleteConfirmButton);
    const deleted = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname.startsWith(`${data.api.releaseNotes}/`),
    );
    await this.click(this.deleteConfirmButton);
    await test.step(`Дождаться удаления записи [заметки=${this.note.notes}]`, async () => {
      const response = await deleted;
      if (!response.ok()) throw new Error(`Запись не удалилась: ${response.status()}`);
    });
    await this.waitFor(this.deleteModal, 'detached');
  }

  /**
   * Cleanup: удаляет через UI записи этого прогона, если вход состоялся, и проверяет, что их не осталось.
   */
  async removeRunNotes(): Promise<void> {
    if (!this.signedIn) return;
    const found = await this.readRunNoteIds();
    for (let index = 0; index < found.length; index += 1) {
      await this.deleteFirstRunNote();
    }
    await this.checkDeepEqual(
      await this.readRunNoteIds(),
      [],
      `Записи прогона с заметками ${this.note.notes} после удаления`,
    );
  }

  /**
   * Выполняет Preconditions: вход администратором и вкладка CLOUD; записи прогона на вкладке ещё нет.
   */
  async prepareAddCase(): Promise<void> {
    await this.logIn();
    await this.openCloudTab();
    await this.checkDeepEqual(
      await this.readRunNoteIds(),
      [],
      `Записи прогона с заметками ${this.note.notes} до теста`,
    );
  }

  /**
   * Шаги 1–4: открывает окно "ADD NOTES", выбирает платформу, вводит версию и текст заметок.
   */
  async fillAddNotesForm(): Promise<void> {
    await this.click(this.addNotesButton);
    await this.waitFor(this.addModal);
    await this.click(this.modalPlatformField);
    const item = this.getModalPlatformItem(this.note.platform);
    await this.waitFor(item);
    await this.click(item);
    await this.checkText(this.modalPlatformField, this.note.platform);
    await this.fill(this.versionInput, this.note.version);
    await this.fill(this.notesInput, this.note.notes);
  }

  /**
   * Шаг 5: нажимает "Add", ждёт сохранения и обновлённого списка; читает подтверждение и строку новой записи.
   * @returns Показано ли подтверждение, число строк записи прогона и их значения.
   */
  async submitAndReadState(): Promise<AddedNoteState> {
    const saved = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.releaseNotes,
    );
    const refreshed = this.page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname === data.api.cloudList && url.searchParams.get('skip') === '0';
    });
    // Уведомление, оставшееся от подготовки, не должно засчитываться как подтверждение этого сохранения.
    await this.waitFor(this.confirmation, 'detached');
    // Подтверждение может быть кратковременным, поэтому ожидание начинается до нажатия "Add".
    const confirmationShown = this.confirmation
      .first()
      .waitFor({ timeout: data.confirmationTimeoutMs })
      .then(
        () => true,
        () => false,
      );
    await this.click(this.addButton);
    await test.step(`Дождаться сохранения записи [версия=${this.note.version}]`, async () => {
      const response = await saved;
      if (!response.ok()) throw new Error(`Запись не сохранилась: ${response.status()}`);
      const list = await refreshed;
      if (!list.ok()) throw new Error(`Список записей не обновился: ${list.status()}`);
    });
    await this.waitFor(this.addModal, 'hidden');
    await this.loadAllRows((await this.readCloudRecords()).total);
    const row = await this.readRunNoteRow();
    return {
      confirmationShown:
        await test.step(`Дождаться подтверждения сохранения [компонент=${data.confirmationSelector}]`, async () =>
          confirmationShown),
      rows: await this.caseNoteRows.count(),
      row,
    };
  }

  /**
   * Читает версию, платформу и текст заметок строки записи прогона.
   * @returns Значения строки или null, если строки нет.
   */
  async readRunNoteRow(): Promise<NoteRow | null> {
    return test.step(`Прочитать строку записи [заметки=${this.note.notes}]`, async () => {
      if ((await this.caseNoteRows.count()) === 0) return null;
      return this.caseNoteRows.first().evaluate((row, cells) => {
        const texts = [...row.querySelectorAll<HTMLElement>('app-table-body-cell')].map(
          (cell) => cell.querySelector('[title]')?.getAttribute('title') ?? cell.innerText,
        );
        return {
          version: (texts[cells.version] ?? '').trim(),
          platform: (texts[cells.platform] ?? '').trim(),
          notes: (texts[cells.notes] ?? '').trim(),
        };
      }, data.cells);
    });
  }

  /**
   * Проверяет подтверждение сохранения и строку новой записи (пункт 5.1).
   * @param actual Состояние после нажатия "Add".
   * @param expectedResult Текст пункта ожидаемого результата 5.1.
   */
  async checkAddedNote(actual: AddedNoteState, expectedResult: string): Promise<void> {
    await this.recordCheck(
      `Проверить шаг 5.1: подтверждение и новую запись [версия=${this.note.version}, платформа=${this.note.platform}]`,
      async () => {
        expect(actual, expectedResult).toEqual({
          confirmationShown: true,
          rows: 1,
          row: this.note,
        });
      },
      expectedResult,
    );
  }

  /**
   * Сценарий AA-901257-001: "Add notes" на вкладке CLOUD, затем подтверждение и новая запись в списке.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 5.1.
   */
  static async checkAddNotes({
    releaseNotesAddPage: page,
    expectedResult,
  }: ReleaseNotesAddFixtures): Promise<void> {
    // Шаги 1–4: окно "ADD NOTES", платформа, версия, текст.
    await page.fillAddNotesForm();
    // Шаг 5: "Add" → подтверждение и новая запись (5.1).
    const state = await page.submitAndReadState();
    await page.checkAddedNote(state, expectedResult);
  }
}
