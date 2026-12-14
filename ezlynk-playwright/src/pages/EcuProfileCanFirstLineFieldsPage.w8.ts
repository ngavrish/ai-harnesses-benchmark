import { type Locator } from '@playwright/test';
import { ECU_PROFILE_CAN_FIRST_LINE_FIELDS as data } from '../testdata/ecuProfileCanFirstLineFields.w8.js';
import { ECU_PROFILE_CAN_ADD_COMMAND_STEP as step } from '../testdata/ecuProfileCanAddCommandStep.w8.js';
import { EcuProfileCanNameValidationPage } from './EcuProfileCanNameValidationPage.w8.js';

type CanFirstLineFieldsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanFirstLineFieldsFixtures.w8.js').test>[2]
>[0];

/**
 * Поля первой строки CAN-команды на шаге "2. Add command" (AA-900386-001): подготовка draft-копии
 * "AA-900386 CAN" без команд, шаг "1. Add command" с введённым NAME, уборка.
 */
export class EcuProfileCanFirstLineFieldsPage extends EcuProfileCanNameValidationPage {
  /** Id draft-копии "AA-900386 CAN" этого прогона. */
  firstLineProfileId: number | undefined;

  /**
   * Находит ячейки строки заголовков без служебной ячейки удаления строки.
   * @returns Локатор ячеек заголовков.
   */
  get headerCells(): Locator {
    return this.activeWizardStep.locator(
      'app-edit-command-lines .header-line > .cell:not(.line-delete-cell)',
    );
  }

  /**
   * Находит заголовки столбцов значений (Arb id, byte 1–8).
   * @returns Локатор заголовков значений.
   */
  get valueHeaderCells(): Locator {
    return this.activeWizardStep.locator('app-edit-command-lines .header-line .line-value-cell');
  }

  /**
   * Находит строку "Line 1" на шаге "2. Add command".
   * @returns Локатор строки.
   */
  get firstLine(): Locator {
    return this.commandLines.filter({
      has: this.page.locator('.line-number-cell', { hasText: data.lineNumber }),
    });
  }

  /**
   * Находит ячейку названия строки "Line 1".
   * @returns Локатор ячейки названия.
   */
  get firstLineNameCell(): Locator {
    return this.firstLine.locator('.line-number-cell');
  }

  /**
   * Находит поля значений (Arb id, byte 1–8) строки "Line 1".
   * @returns Локатор полей ввода.
   */
  get firstLineValueInputs(): Locator {
    return this.firstLine.locator('.line-value-cell app-hex-input input');
  }

  /**
   * Находит ячейку "Comment" строки "Line 1".
   * @returns Локатор ячейки комментария.
   */
  get firstLineCommentCell(): Locator {
    return this.firstLine.locator('.line-comment-cell');
  }

  /**
   * Находит поле ввода комментария строки "Line 1" (видно после клика по ячейке).
   * @returns Локатор textarea комментария.
   */
  get firstLineCommentInput(): Locator {
    return this.firstLineCommentCell.locator('textarea');
  }

  /**
   * Находит отображаемый текст комментария строки "Line 1".
   * @returns Локатор превью комментария.
   */
  get firstLineCommentPreview(): Locator {
    return this.firstLineCommentCell.locator('p');
  }

  /**
   * Находит поле значения строки "Line 1" по заголовку столбца.
   * @param column Заголовок столбца ("Arb id", "byte 1"…).
   * @returns Локатор поля ввода.
   */
  async findValueInput(column: string): Promise<Locator> {
    const headers = (await this.valueHeaderCells.allTextContents()).map((text) => text.trim());
    await this.checkContains(headers, column, `столбец "${column}" есть в заголовке строки`);
    return this.firstLineValueInputs.nth(headers.indexOf(column));
  }

  /**
   * Вводит комментарий в ячейку "Comment" строки "Line 1" и снимает фокус кликом по названию строки.
   * @param comment Текст комментария.
   */
  async fillFirstLineComment(comment: string): Promise<void> {
    await this.click(this.firstLineCommentCell.locator('.textarea__content'));
    await this.fill(this.firstLineCommentInput, comment);
    await this.click(this.firstLineNameCell);
  }

  /**
   * Выполняет Preconditions: вход, draft-копия "AA-900386 CAN" без CAN-команд, визард "+ Add command"
   * на шаге "1. Add command" с NAME "AA-900386 cmd" и пустым "DESCRIPTION".
   */
  async prepareCanFirstLineFieldsCase(): Promise<void> {
    await this.logIn();
    this.preparationStage = 'поиск исходного профиля';
    const sourceId = await this.findSourceProfileId();
    this.preparationStage = 'копирование';
    this.firstLineProfileId = await this.copySourceAs(sourceId, data.profileName);
    this.preparationStage = 'открытие вкладки CAN на DRAFT';
    await this.openDraftProfileInfo(this.firstLineProfileId);
    await this.openCanCommandsTab();
    this.preparationStage = 'удаление перенесённых команд';
    await this.removeTransferredCommands();
    await this.checkText(this.activeProfileTab, step.startCanTabText);
    await this.checkElementCount(this.canCommandRows, 0);
    this.preparationStage = 'открытие шага "1. Add command"';
    await this.click(this.addCommandButton);
    await this.checkText(this.activeStepTitle, data.step1Title);
    await this.fill(this.nameInput, data.commandName);
    await this.checkValue(this.nameInput, data.commandName);
    await this.checkValue(this.descriptionInput, data.emptyValue);
  }

  /**
   * Сценарий AA-900386-001: "Next" открывает шаг "2. Add command" со строкой "Line 1"; поля Arb id,
   * byte 1–8 и Comment отображают введённые значения, название строки нередактируемо.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanFirstLineFields({
    canFirstLineFieldsPage: page,
    expectedResult,
  }: CanFirstLineFieldsFixtures): Promise<void> {
    // Шаг 1: нажать "Next".
    await page.clickNext();

    // Проверка 1.1: открыт шаг "2. Add command" с одной строкой "Line 1".
    await page.checkText(page.activeStepTitle, data.step2Title, data.expected.step2);
    await page.checkElementCount(page.commandLines, 1, data.expected.step2);
    await page.checkText(page.firstLineNameCell, data.lineNumber, data.expected.step2);

    // Проверка 1.2: столбцы строки — пустой столбец названия, Arb id, byte 1–8, Comment.
    await page.checkElementCount(page.headerCells, data.columns.length, data.expected.columns);
    const headers = (await page.headerCells.allTextContents()).map((text) => text.trim());
    await page.checkDeepEqual(headers, data.columns, 'столбцы строки', data.expected.columns);
    await page.checkElementCount(
      page.firstLineValueInputs,
      data.valueFieldCount,
      data.expected.columns,
    );
    await page.checkVisibility(page.firstLineCommentCell, data.expected.columns);

    // Шаг 2: ввести "7E0" в "Arb id" строки "Line 1".
    const arbIdInput = await page.findValueInput(data.arbIdColumn);
    await page.fill(arbIdInput, data.arbId);

    // Проверка 2.1: поле "Arb id" отображает введённое значение.
    await page.checkValue(arbIdInput, data.arbId, data.expected.arbId);

    // Шаг 3: ввести "01"–"08" в "byte 1"–"byte 8".
    for (const byte of data.bytes) {
      await page.fill(await page.findValueInput(byte.column), byte.value);
    }

    // Проверка 3.1: поля "byte 1"–"byte 8" отображают "01"–"08".
    for (const byte of data.bytes) {
      await page.checkValue(
        await page.findValueInput(byte.column),
        byte.value,
        data.expected.bytes,
      );
    }

    // Шаг 4: ввести "AA-900386 line" в "Comment" строки "Line 1".
    await page.fillFirstLineComment(data.comment);

    // Проверка 4.1: "Comment" отображает комментарий; название "Line 1" нередактируемо.
    await page.checkValue(page.firstLineCommentInput, data.comment, data.expected.comment);
    await page.checkText(page.firstLineCommentPreview, data.commentText, data.expected.comment);
    await page.checkElementCount(
      page.firstLineNameCell.locator(data.editableSelector),
      0,
      data.expected.comment,
    );
    await page.checkText(page.firstLineNameCell, data.lineNumber, expectedResult);
  }
}
