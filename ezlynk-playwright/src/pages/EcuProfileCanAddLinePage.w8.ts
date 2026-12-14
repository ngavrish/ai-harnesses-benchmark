import { type Locator } from '@playwright/test';
import { ECU_PROFILE_CAN_ADD_LINE as data } from '../testdata/ecuProfileCanAddLine.w8.js';
import { ECU_PROFILE_CAN_ADD_COMMAND_STEP as step } from '../testdata/ecuProfileCanAddCommandStep.w8.js';
import { EcuProfileCanFirstLineFieldsPage } from './EcuProfileCanFirstLineFieldsPage.w8.js';

type CanAddLineFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanAddLineFixtures.w8.js').test>[2]
>[0];

/** Поля данных строки CAN-команды: maxlength полей Arb id/byte 1–8 и число полей Comment. */
type LineFields = { valueMaxLengths: string[]; commentFields: number };

/**
 * Кнопка "+ Add line" шага "2. Add command" визарда CAN-команды (AA-900387-001): подготовка копии
 * "AA-900387 CAN" без команд, шаг 2 с одной строкой "Line 1", уборка.
 */
export class EcuProfileCanAddLinePage extends EcuProfileCanFirstLineFieldsPage {
  /** Id копии "AA-900387 CAN" этого прогона. */
  addLineProfileId: number | undefined;

  /** Момент последнего клика "Next" (performance.now()) для задержки app-button. */
  nextClickedAt = 0;

  /**
   * Находит кнопку "+ Add line" видимого шага.
   * @returns Локатор кнопки.
   */
  get addLineButton(): Locator {
    return this.activeWizardStep
      .locator('app-edit-command-lines .button-container app-button-icon')
      .filter({ hasText: data.addLineButton });
  }

  /**
   * Находит вторую строку команды (по порядку сверху вниз).
   * @returns Локатор строки.
   */
  get secondLine(): Locator {
    return this.commandLines.nth(1);
  }

  /**
   * Находит ячейку названия второй строки.
   * @returns Локатор ячейки названия.
   */
  get secondLineNameCell(): Locator {
    return this.secondLine.locator('.line-number-cell');
  }

  /**
   * Читает названия всех строк команды сверху вниз.
   * @returns Тексты ячеек названия строк.
   */
  async readLineNames(): Promise<string[]> {
    const names = await this.commandLines.locator('.line-number-cell').allTextContents();
    return names.map((name) => name.trim());
  }

  /**
   * Читает верхнюю координату строки на странице.
   * @param line Локатор строки.
   * @returns Координата Y верхней границы строки.
   */
  async readLineTop(line: Locator): Promise<number> {
    return line.evaluate((element) => element.getBoundingClientRect().top);
  }

  /**
   * Читает набор полей данных строки CAN-команды.
   * @param line Локатор строки.
   * @returns maxlength полей Arb id/byte 1–8 и число полей Comment.
   */
  async readLineFields(line: Locator): Promise<LineFields> {
    const valueMaxLengths = await line
      .locator('.line-value-cell app-hex-input input')
      .evaluateAll((inputs) => inputs.map((input) => input.getAttribute('maxlength') ?? ''));
    const commentFields = await line.locator('.line-comment-cell app-textarea').count();
    return { valueMaxLengths, commentFields };
  }

  /**
   * Выполняет Preconditions: вход, копия "AA-900387 CAN" без CAN-команд, визард "+ Add command",
   * NAME "AA-900387 cmd", "Next" → шаг "2. Add command" только со строкой "Line 1".
   */
  async prepareCanAddLineCase(): Promise<void> {
    await this.logIn();
    this.preparationStage = 'поиск исходного профиля';
    const sourceId = await this.findSourceProfileId();
    this.preparationStage = 'копирование';
    this.addLineProfileId = await this.copySourceAs(sourceId, data.profileName);
    this.preparationStage = 'открытие вкладки CAN на DRAFT';
    await this.openDraftProfileInfo(this.addLineProfileId);
    await this.openCanCommandsTab();
    this.preparationStage = 'удаление перенесённых команд';
    await this.removeTransferredCommands();
    await this.checkText(this.activeProfileTab, step.startCanTabText);
    await this.checkElementCount(this.canCommandRows, 0);
    this.preparationStage = 'открытие шага "2. Add command"';
    await this.click(this.addCommandButton);
    await this.checkText(this.activeStepTitle, data.step1Title);
    await this.fill(this.nameInput, data.commandName);
    await this.checkValue(this.nameInput, data.commandName);
    this.nextClickedAt = await this.clickNext();
    await this.checkText(this.activeStepTitle, data.step2Title);
    await this.checkElementCount(this.commandLines, 1);
    await this.checkText(this.firstLineNameCell, data.firstLineNumber);
  }

  /**
   * Сценарий AA-900387-001: "+ Add line" добавляет под "Line 1" строку "Line 2" с теми же полями данных.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanAddLine({
    canAddLinePage: page,
    expectedResult,
  }: CanAddLineFixtures): Promise<void> {
    await page.waitForButtonClickDelay(page.nextClickedAt);

    // Шаг 1: нажать "+ Add line".
    await page.click(page.addLineButton);

    // Проверка 1.1: под строкой "Line 1" появляется новая строка "Line 2".
    await page.checkElementCount(page.commandLines, data.lineNames.length, data.expected.newLine);
    await page.checkText(page.secondLineNameCell, data.secondLineNumber, data.expected.newLine);
    await page.checkDeepEqual(
      await page.readLineNames(),
      data.lineNames,
      'названия строк сверху вниз',
      data.expected.newLine,
    );
    await page.checkBelow(
      await page.readLineTop(page.firstLine),
      await page.readLineTop(page.secondLine),
      'верх строки "Line 1" выше верха строки "Line 2"',
      data.expected.newLine,
    );

    // Проверка 1.2: новая строка содержит те же поля данных CAN-команды, что и "Line 1".
    const firstLineFields = await page.readLineFields(page.firstLine);
    await page.checkDeepEqual(
      firstLineFields,
      data.lineFields,
      'поля строки "Line 1"',
      data.expected.sameFields,
    );
    await page.checkDeepEqual(
      await page.readLineFields(page.secondLine),
      firstLineFields,
      'поля строки "Line 2" совпадают с полями "Line 1"',
      expectedResult,
    );
  }
}
