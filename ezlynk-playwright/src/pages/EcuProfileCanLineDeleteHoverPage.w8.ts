import { expect, type Locator } from '@playwright/test';
import { ECU_PROFILE_CAN_ADD_COMMAND_STEP as step } from '../testdata/ecuProfileCanAddCommandStep.w8.js';
import { ECU_PROFILE_CAN_LINE_DELETE_HOVER as data } from '../testdata/ecuProfileCanLineDeleteHover.w8.js';
import { EcuProfileCanAddLinePage } from './EcuProfileCanAddLinePage.w8.js';

type CanLineDeleteHoverFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanLineDeleteHoverFixtures.w8.js').test>[2]
>[0];

/**
 * Кнопка удаления у каждой строки шага "2. Add command" визарда CAN-команды (AA-900392-001): подготовка копии
 * "AA-900392 CAN" без команд, шаг 2 со строками "Line 1" и "Line 2", уборка.
 */
export class EcuProfileCanLineDeleteHoverPage extends EcuProfileCanAddLinePage {
  /** Id копии "AA-900392 CAN" этого прогона. */
  lineDeleteProfileId: number | undefined;

  /**
   * Находит кнопку с иконкой корзины внутри строки команды.
   * @param line Локатор строки.
   * @returns Локатор иконки корзины строки.
   */
  findLineDeleteIcon(line: Locator): Locator {
    return line.locator(data.deleteIconSelector);
  }

  /**
   * Уводит указатель с области строк на заголовок активного шага визарда.
   */
  async hoverAwayFromLines(): Promise<void> {
    await this.hover(this.activeStepTitle);
  }

  /**
   * Проверяет, что иконка корзины строки скрыта, пока указатель не наведён на строку.
   * @param line Локатор строки.
   * @param lineName Название строки для шага отчёта.
   */
  async checkLineDeleteIconHidden(line: Locator, lineName: string): Promise<void> {
    const icon = this.findLineDeleteIcon(line);
    await this.verify(`Проверить скрытие иконки корзины без наведения [строка=${lineName}]`, () =>
      expect(icon).toBeHidden(),
    );
  }

  /**
   * Выполняет Preconditions: вход, копия "AA-900392 CAN" без CAN-команд, визард "+ Add command",
   * NAME "AA-900392 cmd", "Next", "+ Add line" → шаг "2. Add command" со строками "Line 1" и "Line 2".
   */
  async prepareCanLineDeleteHoverCase(): Promise<void> {
    await this.logIn();
    this.preparationStage = 'поиск исходного профиля';
    const sourceId = await this.findSourceProfileId();
    this.preparationStage = 'копирование';
    this.lineDeleteProfileId = await this.copySourceAs(sourceId, data.profileName);
    this.preparationStage = 'открытие вкладки CAN на DRAFT';
    await this.openDraftProfileInfo(this.lineDeleteProfileId);
    await this.openCanCommandsTab();
    this.preparationStage = 'удаление перенесённых команд';
    await this.removeTransferredCommands();
    await this.checkText(this.activeProfileTab, step.startCanTabText);
    await this.checkElementCount(this.canCommandRows, 0);
    this.preparationStage = 'открытие шага "2. Add command" со строками "Line 1" и "Line 2"';
    await this.click(this.addCommandButton);
    await this.checkText(this.activeStepTitle, data.step1Title);
    await this.fill(this.nameInput, data.commandName);
    await this.checkValue(this.nameInput, data.commandName);
    this.nextClickedAt = await this.clickNext();
    await this.checkText(this.activeStepTitle, data.step2Title);
    await this.checkElementCount(this.commandLines, 1);
    await this.waitForButtonClickDelay(this.nextClickedAt);
    await this.click(this.addLineButton);
    await this.checkElementCount(this.commandLines, data.lineNames.length);
    await this.checkDeepEqual(await this.readLineNames(), data.lineNames, 'названия строк');
  }

  /**
   * Сценарий AA-900392-001: наведение на "Line 1" и на "Line 2" показывает кнопку с иконкой корзины у каждой
   * из строк.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanLineDeleteHover({
    canLineDeleteHoverPage: page,
    expectedResult,
  }: CanLineDeleteHoverFixtures): Promise<void> {
    const [firstName = '', secondName = ''] = data.lineNames;

    // Шаг 1: навести курсор на строку "Line 1" (до наведения иконка скрыта).
    await page.hoverAwayFromLines();
    await page.checkLineDeleteIconHidden(page.firstLine, firstName);
    await page.hover(page.firstLine);

    // Проверка 1.1: рядом со строкой "Line 1" появляется кнопка с иконкой корзины.
    await page.checkVisibility(
      page.findLineDeleteIcon(page.firstLine),
      data.expected.firstLineDelete,
    );

    // Шаг 2: навести курсор на строку "Line 2" (до наведения иконка скрыта).
    await page.hoverAwayFromLines();
    await page.checkLineDeleteIconHidden(page.secondLine, secondName);
    await page.hover(page.secondLine);

    // Проверка 2.1: рядом со строкой "Line 2" появляется кнопка с иконкой корзины.
    await page.checkVisibility(page.findLineDeleteIcon(page.secondLine), expectedResult);
  }
}
