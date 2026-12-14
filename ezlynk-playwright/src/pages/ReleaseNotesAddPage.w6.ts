import { expect, test, type Locator, type Page } from '@playwright/test';
import { RELEASE_NOTES_ADD as data } from '../testdata/releaseNotesAdd.w6.js';
import { WebPageObject } from './WebPageObject.w6-1.js';

type ReleaseNotesAddFixtures = Parameters<
  Parameters<typeof import('../testdata/releaseNotesAddFixtures.w6.js').test>[2]
>[0];

/** Значения строки записи в таблице вкладки. */
export type NoteRow = { version: string; platform: string; notes: string };

/** Подтверждение сохранения на стенде: ответ сервера на сохранение и открыто ли ещё окно "ADD NOTES". */
type SavedConfirmation = { status: number; addModalOpen: boolean };

/** Состояние после нажатия "Add": подтверждение сохранения, число и значения строк новой записи. */
type AddedNoteState = { confirmation: SavedConfirmation; rows: number; row: NoteRow | null };

const ROW_SELECTOR = 'app-admin-release-notes-list app-table-body-row';

/** Окно "ADD NOTES" и удаление записи на вкладке CLOUD раздела "Release Notes (What's New)" администратора. */
export class ReleaseNotesAddPage extends WebPageObject {
  /** Вход администратором выполнен — Cleanup может читать список и удалять записи. */
  private signedIn = false;

  /** Число записей вкладки из последнего ответа на первую страницу списка, которую запросило приложение. */
  private cloudTotal: Promise<number> | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей администратора и запоминает число записей вкладки
   * из ответов, которые приложение получает при открытии и обновлении списка.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
    page.on('response', (response) => {
      const url = new URL(response.url());
      if (url.pathname !== data.api.cloudList || url.searchParams.get('skip') !== '0') return;
      if (!response.ok()) return;
      const total = response.json().then((body: { countTotal: number }) => body.countTotal);
      total.catch(() => undefined);
      this.cloudTotal = total;
    });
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
   * Находит заголовок окна "ADD NOTES".
   * @returns Локатор заголовка.
   */
  get addModalTitle(): Locator {
    return this.addModal.locator('.title').first();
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
   * Возвращает число записей вкладки из последнего ответа на первую страницу списка, которую загрузило приложение.
   * @returns Общее число записей вкладки.
   */
  async readCloudTotal(): Promise<number> {
    return test.step(`Прочитать число записей из ответа списка [путь=${data.api.cloudList}]`, async () => {
      if (!this.cloudTotal) throw new Error('Приложение ещё не загрузило список записей');
      return this.cloudTotal;
    });
  }

  /**
   * Открывает вкладку CLOUD и подгружает прокруткой все её строки.
   */
  async openCloudTabWithAllRows(): Promise<void> {
    await this.openCloudTab();
    await this.loadAllRows(await this.readCloudTotal());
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
    await this.openCloudTabWithAllRows();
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
    await this.openCloudTabWithAllRows();
    const found = await this.caseNoteRows.count();
    for (let index = 0; index < found; index += 1) {
      await this.deleteFirstRunNote();
    }
    await this.openCloudTabWithAllRows();
    await this.checkDeepEqual(
      await this.caseNoteRows.count(),
      0,
      `Записи прогона с заметками ${this.note.notes} после удаления`,
    );
  }

  /**
   * Выполняет Preconditions: вход администратором и вкладка CLOUD; записи прогона на вкладке ещё нет.
   */
  async prepareAddCase(): Promise<void> {
    await this.logIn();
    await this.openCloudTabWithAllRows();
    await this.checkDeepEqual(
      await this.caseNoteRows.count(),
      0,
      `Записи прогона с заметками ${this.note.notes} до теста`,
    );
  }

  /**
   * Шаги 1–4: открывает окно "ADD NOTES", выбирает платформу, вводит версию и текст заметок.
   */
  async fillAddNotesForm(): Promise<void> {
    await this.click(this.addNotesButton);
    await this.waitFor(this.addModal);
    // Заголовок выводится заглавными буквами через CSS, поэтому сравнение без учёта регистра.
    await this.checkText(this.addModalTitle, new RegExp(`^\\s*${data.addModalTitle}\\s*$`, 'iu'));
    await this.click(this.modalPlatformField);
    const item = this.getModalPlatformItem(this.note.platform);
    await this.waitFor(item);
    await this.click(item);
    await this.checkText(this.modalPlatformField, this.note.platform);
    await this.fill(this.versionInput, this.note.version);
    await this.fill(this.notesInput, this.note.notes);
  }

  /**
   * Шаг 5: нажимает "Add", ждёт ответа на сохранение и обновлённого списка; читает подтверждение
   * сохранения (статус ответа и закрытие окна "ADD NOTES") и строку новой записи.
   * @returns Подтверждение сохранения, число строк записи прогона и их значения.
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
    await this.click(this.addButton);
    const status =
      await test.step(`Дождаться ответа на сохранение записи [версия=${this.note.version}]`, async () =>
        (await saved).status());
    const addModalOpen =
      await test.step(`Дождаться закрытия окна [заголовок=${data.addModalTitle}]`, async () =>
        this.addModal.waitFor({ state: 'hidden', timeout: data.modalCloseTimeoutMs }).then(
          () => false,
          () => true,
        ));
    if (!addModalOpen) {
      await test.step(`Дождаться обновления списка [путь=${data.api.cloudList}]`, async () => {
        const list = await refreshed;
        if (!list.ok()) throw new Error(`Список записей не обновился: ${list.status()}`);
      });
      await this.loadAllRows(await this.readCloudTotal());
    }
    return {
      confirmation: { status, addModalOpen },
      rows: await this.caseNoteRows.count(),
      row: await this.readRunNoteRow(),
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
   * Проверяет пункт 5.1: подтверждение сохранения так, как его показывает стенд (сервер принял запись,
   * окно "ADD NOTES" закрылось), и ровно одну новую строку прогона с введёнными версией, платформой и текстом.
   * @param actual Состояние после нажатия "Add".
   * @param expectedResult Текст пункта ожидаемого результата 5.1.
   */
  async checkAddedNote(actual: AddedNoteState, expectedResult: string): Promise<void> {
    await this.recordCheck(
      `Проверить шаг 5.1: подтверждение сохранения и новую запись [версия=${this.note.version}, платформа=${this.note.platform}, заметки=${this.note.notes}]`,
      async () => {
        expect(actual.confirmation, `${expectedResult} — подтверждение сохранения`).toEqual(
          data.savedConfirmation,
        );
        expect(
          { rows: actual.rows, row: actual.row },
          `${expectedResult} — новая запись в списке`,
        ).toEqual({ rows: 1, row: this.note });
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
