import { test, type Locator, type Page } from '@playwright/test';
import { RELEASE_NOTES_ADD as listData } from '../testdata/releaseNotesAdd.w6.js';
import { RELEASE_NOTES_LINK as data } from '../testdata/releaseNotesLink.w6.js';
import type { NoteRow } from './ReleaseNotesAddPage.w6.js';
import { ReleaseNotesEditPage } from './ReleaseNotesEditPage.w6.js';

type ReleaseNotesLinkFixtures = Parameters<
  Parameters<typeof import('../testdata/releaseNotesLinkFixtures.w6.js').test>[2]
>[0];

/**
 * Ссылка в тексте записи: добавление через "EDIT NOTES" и переход по ней из окна "VIEW NOTES".
 * Только UI: данные читаются с экрана, ответы стенда — лишь на запросы, отправленные самим приложением.
 */
export class ReleaseNotesLinkPage extends ReleaseNotesEditPage {
  /**
   * Возвращает тестовую запись кейса AA-901259-001 с исходным текстом заметок.
   * @returns Значения тестовой записи.
   */
  protected override get note(): NoteRow {
    return data.note;
  }

  /**
   * Возвращает текст заметок после шага 3: исходный текст и ссылка в конце.
   * @returns Текст заметок со ссылкой.
   */
  protected override get editedNotes(): string {
    return data.editedNotes;
  }

  /**
   * Находит содержимое окна "VIEW NOTES" (отдельный компонент, не окно ADD/EDIT; хост app-modal нулевого размера).
   * @returns Локатор окна.
   */
  get viewModal(): Locator {
    return this.page
      .locator('app-modal .app-modal__content')
      .filter({ has: this.page.locator('.title', { hasText: data.viewModalTitle }) });
  }

  /**
   * Находит ссылку в тексте записи окна "VIEW NOTES".
   * @returns Локатор ссылки.
   */
  get viewNotesLink(): Locator {
    return this.viewModal.locator(
      `app-modal-body.release-note-container p.release-note a[href="${data.link}"]`,
    );
  }

  /**
   * Шаг 5: нажимает строку записи (ячейку "Release Notes") и ждёт окно "VIEW NOTES" со ссылкой.
   */
  async openViewNotes(): Promise<void> {
    await this.click(this.caseNotesCell);
    await this.waitFor(this.viewModal);
    await this.waitFor(this.viewNotesLink);
  }

  /**
   * Шаг 6: нажимает ссылку в тексте записи и ждёт открывшуюся вкладку.
   * @returns Страница, открытая по ссылке.
   */
  async clickLinkAndWaitForPage(): Promise<Page> {
    const opened = this.page.waitForEvent('popup', { timeout: listData.loginTimeoutMs });
    opened.catch(() => undefined);
    await this.click(this.viewNotesLink);
    const popup = await test.step(`Дождаться страницы по ссылке [ссылка=${data.link}]`, () =>
      opened);
    await test.step(`Дождаться загрузки страницы [ссылка=${data.link}]`, () =>
      popup.waitForLoadState('domcontentloaded'));
    return popup;
  }

  /**
   * Сценарий AA-901259-001: 3dot → "Edit" (1.1) → ссылка в конце текста → "Save" → ссылка в тексте (4.1)
   * → строка записи → "VIEW NOTES" → нажатие ссылки → открывается https://example.com (6.1).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 6.1.
   */
  static async checkLinkOpens({
    releaseNotesLinkPage: page,
    expectedResult,
  }: ReleaseNotesLinkFixtures): Promise<void> {
    // Шаг 1: 3dot в строке записи → дропдаун с опцией "Edit" (1.1).
    await page.click(page.caseMenuButton);
    await page.checkVisibility(page.editMenuItem, data.expected.editOption);
    // Шаги 2–4: "Edit" → ссылка в конец текста → "Save".
    await page.replaceNotesAndSave();
    // 4.1: в тексте записи отображается ссылка.
    await page.checkText(page.caseNotesCell, data.editedNotes, data.expected.linkShown);
    // Шаги 5–6: строка записи → окно "VIEW NOTES" → нажатие ссылки.
    await page.openViewNotes();
    const opened = await page.clickLinkAndWaitForPage();
    // 6.1: открывается страница https://example.com.
    await page.checkUrl(opened, data.openedUrl, {}, expectedResult);
  }
}
