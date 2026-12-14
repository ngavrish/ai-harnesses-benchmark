import { test, type Locator } from '@playwright/test';
import { RELEASE_NOTES_ADD as listData } from '../testdata/releaseNotesAdd.w6.js';
import { RELEASE_NOTES_EDIT as data } from '../testdata/releaseNotesEdit.w6.js';
import { readRunTag } from '../testdata/runData.w5.js';
import { ReleaseNotesAddPage, type NoteRow } from './ReleaseNotesAddPage.w6.js';

type ReleaseNotesEditFixtures = Parameters<
  Parameters<typeof import('../testdata/releaseNotesEditFixtures.w6.js').test>[2]
>[0];

/**
 * Изменение записи через 3dot → "Edit" → окно "EDIT NOTES" на вкладке CLOUD раздела "Release Notes (What's New)".
 * Только UI: число записей берётся из ответа приложения на его собственный запрос списка, строки — с экрана.
 */
export class ReleaseNotesEditPage extends ReleaseNotesAddPage {
  /**
   * Возвращает тестовую запись кейса AA-901258-001 с исходным текстом заметок.
   * @returns Значения тестовой записи.
   */
  protected override get note(): NoteRow {
    return data.note;
  }

  /**
   * Возвращает новый текст заметок из шага 3; наследники подставляют свой текст.
   * @returns Текст заметок после изменения.
   */
  protected get editedNotes(): string {
    return data.editedNotes;
  }

  /**
   * Находит строку тестовой записи по версии и метке прогона в тексте: строка находится и до, и после изменения текста.
   * @returns Локатор строк записи прогона.
   */
  override get caseNoteRows(): Locator {
    return this.noteRows
      .filter({ has: this.page.getByText(this.note.version, { exact: true }) })
      .filter({ has: this.page.locator('app-table-body-cell', { hasText: readRunTag() }) });
  }

  /**
   * Находит кнопку 3dot строки тестовой записи.
   * @returns Локатор кнопки.
   */
  get caseMenuButton(): Locator {
    return this.caseNoteRows.first().locator('app-release-notes-context-menu .dropdown-icon');
  }

  /**
   * Находит опцию "Edit" открытого меню 3dot строки тестовой записи.
   * @returns Локатор опции.
   */
  get editMenuItem(): Locator {
    return this.caseNoteRows.first().locator('app-context-menu-item', {
      hasText: new RegExp(`^\\s*${data.buttons.edit}\\s*$`, 'u'),
    });
  }

  /**
   * Находит окно "EDIT NOTES".
   * @returns Локатор содержимого окна.
   */
  get editModal(): Locator {
    return this.addModal.filter({
      has: this.page.locator('.title', { hasText: data.editModalTitle }),
    });
  }

  /**
   * Находит кнопку "Save" окна "EDIT NOTES".
   * @returns Локатор кнопки.
   */
  get saveButton(): Locator {
    return this.editModal.locator('app-modal-footer app-button', {
      hasText: new RegExp(`^\\s*${data.buttons.save}\\s*$`, 'u'),
    });
  }

  /**
   * Находит ячейку "Release Notes" строки тестовой записи.
   * @returns Локатор ячейки.
   */
  get caseNotesCell(): Locator {
    return this.caseNoteRows.first().locator('app-table-body-cell').nth(listData.cells.notes);
  }

  /**
   * Ждёт ответа на изменяющий запрос к записям и обновления первой страницы списка.
   * @param method HTTP-метод запроса: POST — добавление, PUT — изменение.
   * @param submit Нажатие кнопки, отправляющей запрос.
   */
  async submitAndWaitForList(method: 'POST' | 'PUT', submit: Locator): Promise<void> {
    const saved = this.page.waitForResponse(
      (response) =>
        response.request().method() === method &&
        new URL(response.url()).pathname.startsWith(data.api.releaseNotes),
    );
    const refreshed = this.page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname === listData.api.cloudList && url.searchParams.get('skip') === '0';
    });
    await this.click(submit);
    await test.step(`Дождаться сохранения записи [метод=${method}, версия=${this.note.version}]`, async () => {
      const response = await saved;
      if (!response.ok()) throw new Error(`Запись не сохранилась: ${response.status()}`);
      const list = await refreshed;
      if (!list.ok()) throw new Error(`Список записей не обновился: ${list.status()}`);
    });
    await this.waitFor(this.addModal, 'hidden');
    await this.loadAllRows(await this.readCloudTotal());
  }

  /**
   * Выполняет Preconditions: вход администратором, вкладка CLOUD и тестовая запись, добавленная через "Add notes".
   */
  async prepareEditCase(): Promise<void> {
    await this.prepareAddCase();
    await this.fillAddNotesForm();
    await this.submitAndWaitForList('POST', this.addButton);
    await this.waitFor(this.caseNoteRows.first());
  }

  /**
   * Шаги 2–4: "Edit" → замена текста в окне "EDIT NOTES" → "Save"; ждёт сохранения и обновлённого списка.
   */
  async replaceNotesAndSave(): Promise<void> {
    await this.click(this.editMenuItem);
    await this.waitFor(this.editModal);
    await this.fill(this.notesInput, this.editedNotes);
    await this.submitAndWaitForList('PUT', this.saveButton);
  }

  /**
   * Сценарий AA-901258-001: 3dot → опция "Edit" (1.1) → изменение текста → "Save" → новый текст в записи (4.1).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 4.1.
   */
  static async checkEditNotes({
    releaseNotesEditPage: page,
    expectedResult,
  }: ReleaseNotesEditFixtures): Promise<void> {
    // Шаг 1: 3dot в строке записи → дропдаун с опцией "Edit" (1.1).
    await page.click(page.caseMenuButton);
    await page.checkVisibility(page.editMenuItem, data.expected.editOption);
    // Шаги 2–4: "Edit" → новый текст → "Save".
    await page.replaceNotesAndSave();
    // 4.1: в записи отображается изменённый текст.
    await page.checkText(page.caseNotesCell, page.editedNotes, expectedResult);
  }
}
