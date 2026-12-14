import { test, type Locator } from '@playwright/test';
import { RELEASE_NOTES_ADD as listData } from '../testdata/releaseNotesAdd.w6.js';
import { RELEASE_NOTES_DELETE as data } from '../testdata/releaseNotesDelete.w6.js';
import { type NoteRow } from './ReleaseNotesAddPage.w6.js';
import { ReleaseNotesEditPage } from './ReleaseNotesEditPage.w6.js';

type ReleaseNotesDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/releaseNotesDeleteFixtures.w6.js').test>[2]
>[0];

const ROW_SELECTOR = 'app-admin-release-notes-list app-table-body-row';

/** Удаление записи через 3dot → "Delete" → окно "DELETE RELEASE NOTES" на вкладке CLOUD раздела "Release Notes (What's New)". */
export class ReleaseNotesDeletePage extends ReleaseNotesEditPage {
  /**
   * Возвращает одноразовую тестовую запись кейса AA-901260-001.
   * @returns Значения тестовой записи.
   */
  protected override get note(): NoteRow {
    return data.note;
  }

  /**
   * Находит опцию "Delete" открытого меню 3dot строки тестовой записи.
   * @returns Локатор опции.
   */
  get caseDeleteMenuItem(): Locator {
    return this.caseNoteRows.first().locator('app-context-menu-item', {
      hasText: new RegExp(`^\\s*${listData.buttons.delete}\\s*$`, 'u'),
    });
  }

  /**
   * Находит заголовок окна "DELETE RELEASE NOTES" (сам хост окна Playwright считает скрытым).
   * @returns Локатор заголовка.
   */
  get deleteModalTitle(): Locator {
    return this.page.locator('app-delete-modal .title', { hasText: listData.deleteModalTitle });
  }

  /**
   * Шаг 3: нажимает "Delete" в окне "DELETE RELEASE NOTES", ждёт удаления и перезагрузки списка,
   * затем подгружает прокруткой все записи вкладки. Только UI: ждёт ответы на запросы самого приложения,
   * общее число записей берёт из ответа списка, который приложение получило при открытии вкладки.
   */
  async confirmDeleteAndLoadList(): Promise<void> {
    const deleted = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname.startsWith(`${listData.api.releaseNotes}/`),
    );
    const refreshed = this.page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname === listData.api.cloudList && url.searchParams.get('skip') === '0';
    });
    await this.click(this.deleteConfirmButton);
    const pageSize =
      await test.step(`Дождаться удаления записи и обновления списка [заметки=${this.note.notes}]`, async () => {
        const response = await deleted;
        if (!response.ok()) throw new Error(`Запись не удалилась: ${response.status()}`);
        const list = await refreshed;
        if (!list.ok()) throw new Error(`Список записей не обновился: ${list.status()}`);
        return ((await list.json()) as { records: unknown[] }).records.length;
      });
    await this.waitFor(this.deleteModalTitle, 'detached');
    // После удаления приложение перерисовывает список только первой страницей: ждём перерисовки до прокрутки.
    await test.step(`Дождаться перерисовки списка первой страницей [строк=${pageSize}]`, async () => {
      await this.page.waitForFunction(
        ({ selector, size }) => document.querySelectorAll(selector).length === size,
        { selector: ROW_SELECTOR, size: pageSize },
      );
    });
    await this.loadAllRows(await this.readCloudTotal());
  }

  /**
   * Сценарий AA-901260-001: 3dot → опция "Delete" (1.1) → окно "DELETE RELEASE NOTES" (2.1) → "Delete" →
   * записи нет в списке (3.1).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 3.1.
   */
  static async checkDeleteNote({
    releaseNotesDeletePage: page,
    expectedResult,
  }: ReleaseNotesDeleteFixtures): Promise<void> {
    // Шаг 1: 3dot в строке записи → дропдаун с опцией "Delete" (1.1).
    await page.click(page.caseMenuButton);
    await page.checkVisibility(page.caseDeleteMenuItem, data.expected.deleteOption);
    // Шаг 2: опция "Delete" → окно "DELETE RELEASE NOTES" (2.1).
    await page.click(page.caseDeleteMenuItem);
    await page.checkVisibility(page.deleteModalTitle, data.expected.deleteModal);
    // Шаг 3: "Delete" в окне → записи нет в списке (3.1).
    await page.confirmDeleteAndLoadList();
    await page.checkElementCount(page.caseNoteRows, 0, expectedResult);
  }
}
