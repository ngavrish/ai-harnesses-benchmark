import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_CAN_EDIT_LINES_SAVE as data } from '../testdata/ecuProfileCanEditLinesSave.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileCanCommandPage } from './EcuProfileCanCommandPage.js';

type EditLinesSaveFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanEditLinesSaveFixtures.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactRegExp(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Редактор строк CAN-команды (AA-900404-001): подготовка копии "AA-900404 CAN" с командой "AA-900404 cmd",
 * окно "EDIT COMMAND LINES", блок "COMMAND LINES" страницы команды и Cleanup окна, команды и копии.
 */
export class EcuProfileCanEditLinesSavePage extends EcuProfileCanCommandPage {
  private editLinesProfileId: number | undefined;

  private editLinesCommandId: number | undefined;

  /**
   * Находит блок "COMMAND LINES" страницы команды.
   * @returns Локатор панели строк команды.
   */
  get commandLinesPanel(): Locator {
    return this.page.locator('app-can-command app-panel.command-lines-panel');
  }

  /**
   * Находит строки списка блока "COMMAND LINES".
   * @returns Локатор строк.
   */
  get commandLineItems(): Locator {
    return this.commandLinesPanel.locator('app-list-item');
  }

  /**
   * Находит код строки (Arb id и byte 1–8) в блоке "COMMAND LINES".
   * @param index Порядковый номер строки с нуля.
   * @returns Локатор кода строки.
   */
  findSavedLineCode(index: number): Locator {
    return this.commandLineItems.nth(index).locator('app-pair-content.code');
  }

  /**
   * Находит значение "Comment:" строки в блоке "COMMAND LINES".
   * @param index Порядковый номер строки с нуля.
   * @returns Локатор текста комментария.
   */
  findSavedLineComment(index: number): Locator {
    return this.commandLineItems
      .nth(index)
      .locator('.command-lines-panel__comment app-pair-content');
  }

  /**
   * Находит ссылку "Edit lines" блока "COMMAND LINES".
   * @returns Локатор ссылки.
   */
  get editLinesLink(): Locator {
    return this.commandLinesPanel.locator('a.edit-lines');
  }

  /**
   * Находит окно "EDIT COMMAND LINES" (сам тег app-edit-command-lines-modal не имеет размеров).
   * @returns Локатор окна.
   */
  get editLinesModal(): Locator {
    return this.page.locator('app-edit-command-lines-modal app-modal-responsive');
  }

  /**
   * Находит заголовок окна "EDIT COMMAND LINES".
   * @returns Локатор заголовка.
   */
  get editLinesModalTitle(): Locator {
    return this.editLinesModal.locator('app-modal-title .title');
  }

  /**
   * Находит строку окна "EDIT COMMAND LINES" по названию ("Line 1").
   * @param name Название строки.
   * @returns Локатор строки редактора.
   */
  findEditorLine(name: string): Locator {
    return this.editLinesModal.locator('app-edit-command-lines .line:not(.header-line)').filter({
      has: this.page.locator('.line-number-cell', { hasText: formatExactRegExp(name) }),
    });
  }

  /**
   * Находит поле значения строки окна по заголовку столбца ("Arb id", "byte 8").
   * @param name Название строки.
   * @param column Заголовок столбца.
   * @returns Локатор поля ввода.
   */
  async findEditorInput(name: string, column: string): Promise<Locator> {
    const headers = await test.step(`Прочитать заголовки столбцов [столбец=${column}]`, async () =>
      (
        await this.editLinesModal
          .locator('app-edit-command-lines .header-line .line-value-cell')
          .allTextContents()
      ).map((text) => text.trim()));
    await this.checkContains(headers, column, `столбец "${column}" есть в заголовке редактора`);
    return this.findEditorLine(name)
      .locator('.line-value-cell app-hex-input input')
      .nth(headers.indexOf(column));
  }

  /**
   * Находит ячейку "Comment" строки окна.
   * @param name Название строки.
   * @returns Локатор ячейки комментария.
   */
  findEditorCommentCell(name: string): Locator {
    return this.findEditorLine(name).locator('.line-comment-cell');
  }

  /**
   * Прокручивает ленивый список папки Cal ID, пока в нём не появится нужная строка.
   * @param row Локатор искомой строки.
   */
  async scrollToListRow(row: Locator): Promise<void> {
    const rows = this.page.locator('app-table-body-row');
    let stalled = 0;
    while (!(await row.count())) {
      const loaded = await rows.count();
      const grew = await test.step(`Прокрутить список профилей [загружено=${loaded}]`, async () => {
        await rows.last().scrollIntoViewIfNeeded();
        await rows.last().hover();
        await this.page.mouse.wheel(0, data.scrollStepPx);
        return this.page
          .waitForFunction(
            (count) => document.querySelectorAll('app-table-body-row').length > count,
            loaded,
            { timeout: data.rowsGrowTimeoutMs },
          )
          .then(
            () => true,
            () => false,
          );
      });
      stalled = grew ? 0 : stalled + 1;
      if (stalled >= data.scrollAttempts)
        throw new Error(`Строка не появилась в списке после ${stalled} прокруток: ${row}`);
    }
  }

  /**
   * Дожидается, пока пройдёт задержка app-button после предыдущего клика.
   * @param clickedAt Время предыдущего клика по performance.now() страницы.
   */
  async waitForButtonClickDelay(clickedAt: number): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction(({ since, ms }) => performance.now() - since >= ms, {
        since: clickedAt,
        ms: data.buttonClickDelayMs,
      });
    });
  }

  /**
   * Копирует "AAT-REAL ECMTCM public" из PUBLIC папки Cal ID под именем с меткой прогона без открытия редактора.
   */
  async copyEditLinesProfile(): Promise<void> {
    await this.openFolder('public');
    const sourceRow = this.getProfileRow(data.sourceProfileName);
    await this.scrollToListRow(sourceRow);
    await this.hover(sourceRow);
    await this.click(sourceRow.locator('app-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.copyOption));
    await this.fill(this.copyNameInput, data.profileName);
    await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const created = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.copyProfile &&
        response.ok(),
    );
    await this.click(this.getModalButton('app-modal-footer', 'Create'));
    this.editLinesProfileId = ((await (await created).json()) as { id: number }).id;
    await this.checkTextContains(this.infoModalContent, data.profileCreatedTitle);
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitFor(this.infoModalContent, 'detached');
  }

  /**
   * Открывает вкладку "CAN COMMANDS" копии; копия на стенде попадает в DRAFT, поэтому путь — из DRAFT.
   */
  async openEditLinesCanCommands(): Promise<void> {
    await this.openRoute(
      `${data.routes.draftFolder}/profile/${this.editLinesProfileId}/can-commands`,
    );
    await this.confirmDisclaimerIfShown();
  }

  /**
   * Находит строку команды кейса в таблице вкладки "CAN COMMANDS".
   * @returns Локатор строки таблицы.
   */
  get editLinesCommandRow(): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.text-cell', { hasText: formatExactRegExp(data.commandName) }),
    });
  }

  /**
   * Создаёт CAN-команду "AA-900404 cmd" визардом (пустой DESCRIPTION, Line 1: 7E0 / 01, интервал "None")
   * и открывает её страницу.
   */
  async createEditLinesCommand(): Promise<void> {
    await this.checkText(this.activeProfileTab, /^\s*can commands \(0\)\s*$/i);
    await this.click(this.addCommandButton);
    await this.checkText(this.activeStepTitle, formatExactRegExp(data.step1Title));
    await this.fill(this.activeWizardStep.locator('input[name="name"]'), data.commandName);
    await this.checkValue(this.activeWizardStep.locator('textarea[name="description"]'), '');
    await this.click(this.getStepButton('Next'));
    const clickedAt = await this.page.evaluate(() => performance.now());
    await this.checkText(this.activeStepTitle, formatExactRegExp(data.step2Title));
    const columns = (
      await this.activeWizardStep.locator('.header-line .line-value-cell').allTextContents()
    ).map((text) => text.trim());
    await this.fill(this.getLineInput(columns.indexOf(data.arbIdColumn)), data.original.arbId);
    await this.fill(this.getLineInput(columns.indexOf(data.byte1Column)), data.original.byte1);
    await this.waitForButtonClickDelay(clickedAt);
    await this.click(this.getStepButton('Next'));
    await this.checkText(this.activeStepTitle, formatExactRegExp(data.step3Title));
    const saved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === `${data.api.canCommands}${this.editLinesProfileId}` &&
        response.ok(),
    );
    await this.click(this.getStepButton('Save'));
    this.editLinesCommandId = ((await (await saved).json()) as { id: number }).id;
    await this.waitFor(this.commandWizard, 'detached');
    await this.click(
      this.editLinesCommandRow.locator('.main-column .text-cell', {
        hasText: formatExactRegExp(data.commandName),
      }),
    );
    await this.checkUrl(
      this.page,
      new RegExp(`/profile/${this.editLinesProfileId}/can-commands/${this.editLinesCommandId}`),
    );
  }

  /**
   * Нажимает "Edit lines" и проверяет исходное состояние строки "Line 1" в окне "EDIT COMMAND LINES".
   */
  async openEditLinesModal(): Promise<void> {
    await this.checkElementCount(this.commandLineItems, 1);
    await this.click(this.editLinesLink);
    await this.checkVisibility(this.editLinesModal);
    await this.checkText(this.editLinesModalTitle, formatExactRegExp(data.modalTitle));
    await this.checkElementCount(
      this.editLinesModal.locator('app-edit-command-lines .line:not(.header-line)'),
      1,
    );
    await this.checkValue(
      await this.findEditorInput(data.lineName, data.arbIdColumn),
      data.original.arbId,
    );
    await this.checkValue(
      await this.findEditorInput(data.lineName, data.byte1Column),
      data.original.byte1,
    );
    await this.checkValue(
      await this.findEditorInput(data.lineName, data.byte8Column),
      data.original.byte8,
    );
  }

  /**
   * Выполняет Preconditions: вход техником A, копия профиля, CAN-команда, её страница и окно "EDIT COMMAND LINES".
   */
  async prepareEditLinesSaveCase(): Promise<void> {
    await this.logIn();
    await this.deleteEditLinesProfile();
    await this.copyEditLinesProfile();
    await this.openEditLinesCanCommands();
    await this.createEditLinesCommand();
    await this.openEditLinesModal();
  }

  /**
   * Cleanup: закрывает окно "EDIT COMMAND LINES" кнопкой "Cancel" без сохранения, если оно открыто.
   */
  async closeEditLinesModalIfOpen(): Promise<void> {
    if (!(await this.editLinesModal.count())) return;
    await this.click(this.getModalButton('app-edit-command-lines-modal', 'Cancel'));
    await this.waitFor(this.editLinesModal, 'detached');
  }

  /**
   * Cleanup: удаляет CAN-команду кейса через 3dot → "Remove CAN command" → "Delete".
   */
  async removeEditLinesCommand(): Promise<void> {
    if (this.editLinesProfileId === undefined || this.editLinesCommandId === undefined) return;
    await this.closeEditLinesModalIfOpen();
    await this.openEditLinesCanCommands();
    await this.hover(this.editLinesCommandRow);
    await this.click(this.editLinesCommandRow.locator('app-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.removeCommandOption));
    const removed = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname.startsWith(data.api.canCommands) &&
        response.ok(),
    );
    await this.click(this.getModalButton('app-delete-modal', 'Delete'));
    await removed;
    await this.waitFor(this.editLinesCommandRow, 'detached');
    this.editLinesCommandId = undefined;
  }

  /**
   * Cleanup: удаляет копию профиля этого прогона из DRAFT папки Cal ID (чекбокс, корзина, "Delete").
   */
  async deleteEditLinesProfile(): Promise<void> {
    if (!isRunName(data.profileName)) throw new Error('Имя профиля без метки прогона');
    const { profiles = [] } = await this.openFolder('draft');
    if (!profiles.some((profile) => profile.name === data.profileName)) return;
    const rows = this.getProfileRow(data.profileName);
    await this.scrollToListRow(rows.first());
    for (const row of await rows.all()) await this.click(row.locator('app-check-box'));
    await this.click(this.page.locator('.delete-action'));
    const deleted = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems &&
        response.ok(),
    );
    await this.click(this.getModalButton('app-delete-ecu-item-modal', 'Delete'));
    await deleted;
    await this.checkElementCount(rows, 0);
    this.editLinesProfileId = undefined;
  }

  /**
   * Сценарий AA-900404-001: новые "Arb id", "byte 8" и "Comment" строки "Line 1" сохраняются кнопкой "Save"
   * и отображаются в блоке "COMMAND LINES".
   * @param fixtures Подготовленное окно "EDIT COMMAND LINES" и текст ожидаемого результата.
   */
  static async checkCanEditLinesSave({
    canEditLinesSavePage: page,
    expectedResult,
  }: EditLinesSaveFixtures): Promise<void> {
    const { edited, expected } = data;

    // Шаг 1: "7E1" в "Arb id" строки "Line 1".
    const arbIdInput = await page.findEditorInput(data.lineName, data.arbIdColumn);
    await page.fill(arbIdInput, edited.arbId);
    await page.checkValue(arbIdInput, edited.arbId, expected.arbIdShown);

    // Шаг 2: "FF" в "byte 8" строки "Line 1".
    const byte8Input = await page.findEditorInput(data.lineName, data.byte8Column);
    await page.fill(byte8Input, edited.byte8);
    await page.checkValue(byte8Input, edited.byte8, expected.byte8Shown);

    // Шаг 3: "AA-900404 edited" в "Comment" строки "Line 1".
    const commentCell = page.findEditorCommentCell(data.lineName);
    await page.click(commentCell.locator('.textarea__content'));
    await page.fill(commentCell.locator('textarea'), edited.comment);
    await page.checkValue(commentCell.locator('textarea'), edited.comment, expected.commentShown);

    // Шаг 4: "Save" окна "EDIT COMMAND LINES".
    const saved = page.waitForResponse(
      page.page,
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname ===
          `${data.api.canCommands}${page.editLinesProfileId}/${page.editLinesCommandId}/lines` &&
        response.ok(),
    );
    await page.click(page.getModalButton('app-edit-command-lines-modal', 'Save'));
    await saved;
    await page.checkElementCount(page.editLinesModal, 0, expected.linesSaved);
    await page.checkElementCount(page.commandLineItems, 1, expected.linesSaved);
    const middleBytes = Array.from({ length: 6 }, () => data.emptyByte);
    const savedCode = [edited.arbId, data.original.byte1, ...middleBytes, edited.byte8];
    await page.checkText(
      page.findSavedLineCode(0),
      formatExactRegExp(savedCode.join(' ')),
      expected.linesSaved,
    );
    await page.checkText(
      page.findSavedLineComment(0),
      formatExactRegExp(edited.comment),
      expectedResult,
    );
  }
}
