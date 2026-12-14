import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_CAN_EDIT_COMMAND_LINES as data } from '../testdata/ecuProfileCanEditCommandLines.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE as table } from '../testdata/ecuProfileCanCommandsTable.js';
import { EcuProfileCanCommandPageOpenPage } from './EcuProfileCanCommandPageOpenPage.js';

type CanEditCommandLinesFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanEditCommandLinesFixtures.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactPattern(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Редактор строк CAN-команды (AA-900403-001): подготовка копии "AA-900403 CAN" с командой "AA-900403 cmd"
 * из двух строк, страница команды, ссылка "Edit lines" и уборка окна, команды и копии.
 */
export class EcuProfileCanEditCommandLinesPage extends EcuProfileCanCommandPageOpenPage {
  /** Id копии "AA-900403 CAN" этого прогона. */
  editLinesProfileId: number | undefined;

  /** Id команды "AA-900403 cmd" из ответа стенда на сохранение. */
  editLinesCommandId: number | undefined;

  /**
   * Находит ссылку "Edit lines" блока "COMMAND LINES".
   * @returns Локатор ссылки.
   */
  get editLinesLink(): Locator {
    return this.commandLinesPanel.locator('a.edit-lines');
  }

  /**
   * Находит окно модального "EDIT COMMAND LINES" (сам тег app-edit-command-lines-modal не имеет размеров).
   * @returns Локатор окна модального.
   */
  get editLinesModal(): Locator {
    return this.page.locator('app-edit-command-lines-modal app-modal-responsive');
  }

  /**
   * Находит заголовок модального окна "EDIT COMMAND LINES".
   * @returns Локатор заголовка.
   */
  get editLinesModalTitle(): Locator {
    return this.editLinesModal.locator('app-modal-title .title');
  }

  /**
   * Находит ячейки строки заголовков редактора без служебной ячейки удаления строки.
   * @returns Локатор ячеек заголовков.
   */
  get editLinesHeaderCells(): Locator {
    return this.editLinesModal.locator(
      'app-edit-command-lines .header-line > .cell:not(.line-delete-cell)',
    );
  }

  /**
   * Находит строки команды в модальном окне (без строки заголовков).
   * @returns Локатор строк.
   */
  get editLinesRows(): Locator {
    return this.editLinesModal.locator('app-edit-command-lines .line:not(.header-line)');
  }

  /**
   * Находит ячейку названия строки.
   * @param line Локатор строки.
   * @returns Локатор ячейки названия.
   */
  findLineNameCell(line: Locator): Locator {
    return line.locator('.line-number-cell');
  }

  /**
   * Находит поля значений строки (Arb id, byte 1–8).
   * @param line Локатор строки.
   * @returns Локатор полей ввода.
   */
  findLineValueInputs(line: Locator): Locator {
    return line.locator('.line-value-cell app-hex-input input');
  }

  /**
   * Находит ячейку "Comment" строки.
   * @param line Локатор строки.
   * @returns Локатор ячейки комментария.
   */
  findLineCommentCell(line: Locator): Locator {
    return line.locator('.line-comment-cell');
  }

  /**
   * Находит строку шага "2. Add command" визарда по названию ("Line 1", "Line 2").
   * @param name Название строки.
   * @returns Локатор строки визарда.
   */
  findWizardLine(name: string): Locator {
    return this.commandLines.filter({
      has: this.page.locator('.line-number-cell', { hasText: formatExactPattern(name) }),
    });
  }

  /**
   * Находит поле значения строки визарда по заголовку столбца.
   * @param name Название строки.
   * @param column Заголовок столбца ("Arb id", "byte 1"…).
   * @returns Локатор поля ввода.
   */
  async findWizardLineInput(name: string, column: string): Promise<Locator> {
    const headers = (await this.valueHeaderCells.allTextContents()).map((text) => text.trim());
    await this.checkContains(headers, column, `столбец "${column}" есть в заголовке строки`);
    return this.findLineValueInputs(this.findWizardLine(name)).nth(headers.indexOf(column));
  }

  /**
   * Вводит Arb id и byte 1 в строку шага "2. Add command".
   * @param line Название и значения строки.
   * @param line.name Название строки.
   * @param line.arbId Значение "Arb id".
   * @param line.byte1 Значение "byte 1".
   */
  async fillWizardLine(line: { name: string; arbId: string; byte1: string }): Promise<void> {
    const arbIdInput = await this.findWizardLineInput(line.name, data.arbIdColumn);
    await this.fill(arbIdInput, line.arbId);
    await this.checkValue(arbIdInput, line.arbId);
    const byte1Input = await this.findWizardLineInput(line.name, data.byte1Column);
    await this.fill(byte1Input, line.byte1);
    await this.checkValue(byte1Input, line.byte1);
  }

  /**
   * Читает значения полей Arb id и byte 1–8 строки модального окна.
   * @param line Локатор строки.
   * @returns Значения полей слева направо.
   */
  async readLineValues(line: Locator): Promise<string[]> {
    const inputs = this.findLineValueInputs(line);
    return test.step(`Прочитать значения полей строки [локатор=${inputs}]`, async () =>
      inputs.evaluateAll((elements) =>
        elements.map((element) => (element as HTMLInputElement).value),
      ));
  }

  /**
   * Читает тексты ячеек названия строк модального окна сверху вниз.
   * @returns Названия строк.
   */
  async readEditLinesNames(): Promise<string[]> {
    const names = this.editLinesRows.locator('.line-number-cell');
    return test.step(`Прочитать названия строк [локатор=${names}]`, async () =>
      (await names.allTextContents()).map((text) => text.trim()));
  }

  /**
   * Читает заголовки столбцов редактора строк.
   * @returns Тексты заголовков слева направо.
   */
  async readEditLinesHeaders(): Promise<string[]> {
    return test.step(`Прочитать заголовки столбцов [локатор=${this.editLinesHeaderCells}]`, async () =>
      (await this.editLinesHeaderCells.allTextContents()).map((text) => text.trim()));
  }

  /**
   * Считает поля ввода в ячейке названия строки.
   * @param line Локатор строки.
   * @returns Число input/textarea/contenteditable в ячейке названия.
   */
  async countNameCellEditors(line: Locator): Promise<number> {
    const editors = this.findLineNameCell(line).locator(
      'input, textarea, select, [contenteditable="true"]',
    );
    return test.step(`Прочитать число полей ввода ячейки названия [локатор=${editors}]`, async () =>
      editors.count());
  }

  /**
   * Выполняет Preconditions: вход, копия "AA-900403 CAN" без CAN-команд, команда "AA-900403 cmd"
   * (пустой DESCRIPTION, Line 1 7E0/01, "+ Add line", Line 2 7E1/02, интервал "None", "Save"), страница команды.
   */
  async prepareCanEditCommandLinesCase(): Promise<void> {
    await this.logIn();
    this.preparationStage = 'поиск исходного профиля';
    const sourceId = await this.findSourceProfileId();
    this.preparationStage = 'копирование';
    this.editLinesProfileId = await this.copySourceAs(sourceId, data.profileName);
    this.preparationStage = 'открытие вкладки CAN на DRAFT';
    await this.openDraftProfileInfo(this.editLinesProfileId);
    await this.openCanCommandsTab();
    this.preparationStage = 'удаление перенесённых команд';
    await this.removeTransferredCommands();
    await this.checkElementCount(this.canCommandRows, 0);
    this.preparationStage = 'шаг "1. Add command"';
    await this.click(this.addCommandButton);
    await this.checkText(this.activeStepTitle, data.step1Title);
    await this.fill(this.nameInput, data.commandName);
    await this.checkValue(this.nameInput, data.commandName);
    await this.checkValue(this.descriptionInput, data.emptyValue);
    const firstNextAt = await this.clickNext();
    this.preparationStage = 'шаг "2. Add command": строки "Line 1" и "Line 2"';
    await this.checkText(this.activeStepTitle, data.step2Title);
    for (const [index, line] of data.lines.entries()) {
      if (index > 0) {
        await this.waitForButtonClickDelay(firstNextAt);
        await this.click(this.addLineButton);
        await this.checkElementCount(this.commandLines, index + 1);
      }
      await this.fillWizardLine(line);
    }
    const secondNextAt = await this.clickNext();
    this.preparationStage = 'шаг "3. Select repeat rate" и Save';
    await this.checkText(this.activeStepTitle, data.step3Title);
    await this.waitForButtonClickDelay(secondNextAt);
    const saved = this.startPrefixResponseWait(
      'POST',
      `${table.api.canCommands}${this.editLinesProfileId}`,
    );
    await this.click(this.getStepButton(data.saveButton));
    const response = await saved();
    await this.checkEqual(response.ok(), true, 'создание CAN-команды принято стендом');
    this.editLinesCommandId = ((await response.json()) as { id: number }).id;
    await this.checkElementCount(this.commandWizard, 0);
    await this.checkText(this.activeProfileTab, data.canTabText);
    this.preparationStage = 'страница команды "AA-900403 cmd", блок "COMMAND LINES"';
    await this.click(
      this.getCommandRow(data.commandName).locator('.main-column .text-cell').first(),
    );
    await this.checkUrl(
      this.page,
      new RegExp(
        `/profile/${this.editLinesProfileId}/can-commands/${this.editLinesCommandId}(\\?.*)?$`,
      ),
    );
    await this.checkElementCount(this.commandLineItems, data.lines.length);
    await this.checkVisibility(this.editLinesLink);
  }

  /**
   * Cleanup: закрывает модальное окно "EDIT COMMAND LINES" кнопкой "Cancel" без сохранения, если оно открыто.
   */
  async closeEditLinesModalIfOpen(): Promise<void> {
    if (!(await this.editLinesModal.count())) return;
    await this.click(
      this.editLinesModal.locator('app-button').filter({ hasText: data.cancelButton }),
    );
    await this.waitFor(this.editLinesModal, 'detached');
  }

  /**
   * Cleanup: удаляет команду "AA-900403 cmd" копии через 3dot → "Remove CAN command" → "Delete", если она есть.
   */
  async removeEditLinesCommand(): Promise<void> {
    if (this.editLinesProfileId === undefined || this.editLinesCommandId === undefined) return;
    await this.openDraftProfileInfo(this.editLinesProfileId);
    await this.openCanCommandsTab();
    await this.checkElementCount(this.canCommandRows, await this.readCanTabCount());
    const row = this.getCommandRow(data.commandName);
    if (!(await row.count())) return;
    await this.removeCommandRow(row);
    await this.waitFor(row, 'detached');
  }

  /**
   * Сценарий AA-900403-001: "Edit lines" открывает "EDIT COMMAND LINES" со всеми строками команды; столбцы —
   * пустой столбец названия, Arb id, byte 1–8, Comment; редактируемы все столбцы, кроме названия строки.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanEditCommandLines({
    canEditCommandLinesPage: page,
    expectedResult,
  }: CanEditCommandLinesFixtures): Promise<void> {
    // Шаг 1: нажать "Edit lines".
    await page.click(page.editLinesLink);

    // Проверка 1.1: открыто "EDIT COMMAND LINES" со всеми строками команды и их значениями.
    await page.checkVisibility(page.editLinesModal, data.expected.modalOpened);
    await page.checkText(page.editLinesModalTitle, data.modalTitle, data.expected.modalOpened);
    await page.checkElementCount(page.editLinesRows, data.lines.length, data.expected.modalOpened);
    await page.checkDeepEqual(
      await page.readEditLinesNames(),
      data.lines.map((line) => line.name),
      'названия строк в модальном окне',
      data.expected.modalOpened,
    );
    const emptyBytes = Array.from({ length: data.byteCount - 1 }, () => data.emptyByte);
    for (const [index, line] of data.lines.entries()) {
      await page.checkDeepEqual(
        await page.readLineValues(page.editLinesRows.nth(index)),
        [line.arbId, line.byte1, ...emptyBytes],
        `значения строки "${line.name}"`,
        data.expected.modalOpened,
      );
    }

    // Проверка 1.2: пустой столбец названия, Arb id, byte 1–8, Comment — в заголовке и в каждой строке.
    await page.checkDeepEqual(
      await page.readEditLinesHeaders(),
      data.columnHeaders,
      'заголовки столбцов редактора строк',
      data.expected.columns,
    );
    for (const index of data.lines.keys()) {
      const line = page.editLinesRows.nth(index);
      await page.checkElementCount(page.findLineNameCell(line), 1, data.expected.columns);
      await page.checkElementCount(
        page.findLineValueInputs(line),
        data.byteCount + 1,
        data.expected.columns,
      );
      await page.checkElementCount(
        page.findLineCommentCell(line).locator('app-textarea'),
        1,
        data.expected.columns,
      );
    }

    // Проверка 1.3: Arb id, byte 1–8 и Comment редактируемы, ячейка названия строки — нет.
    const nameCellEditors: number[] = [];
    for (const index of data.lines.keys()) {
      const line = page.editLinesRows.nth(index);
      const inputs = page.findLineValueInputs(line);
      for (let column = 0; column <= data.byteCount; column += 1) {
        await page.checkEditable(inputs.nth(column), {}, data.expected.editable);
      }
      const commentCell = page.findLineCommentCell(line);
      await page.click(commentCell.locator('.textarea__content'));
      await page.checkEditable(commentCell.locator('textarea'), {}, data.expected.editable);
      nameCellEditors.push(await page.countNameCellEditors(line));
    }
    await page.checkDeepEqual(
      nameCellEditors,
      data.lines.map(() => 0),
      'поля ввода в ячейках названия строк',
      expectedResult,
    );
  }
}
