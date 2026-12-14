import { expect, type Locator } from '@playwright/test';
import { ECU_PROFILE_CAN_ADD_COMMAND_STEP as step } from '../testdata/ecuProfileCanAddCommandStep.w8.js';
import { ECU_PROFILE_CAN_SINGLE_LINE_NO_DELETE as data } from '../testdata/ecuProfileCanSingleLineNoDelete.w8.js';
import { EcuProfileCanLineDeleteHoverPage } from './EcuProfileCanLineDeleteHoverPage.w8.js';

type CanSingleLineNoDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanSingleLineNoDeleteFixtures.w8.js').test>[2]
>[0];

/**
 * Единственная строка шага "2. Add command" визарда CAN-команды без кнопки удаления (AA-900393-001): подготовка
 * копии "AA-900393 CAN" без команд, шаг 2 только со строкой "Line 1", уборка.
 */
export class EcuProfileCanSingleLineNoDeletePage extends EcuProfileCanLineDeleteHoverPage {
  /** Id копии "AA-900393 CAN" этого прогона. */
  singleLineProfileId: number | undefined;

  /**
   * Проверяет, что указатель находится над строкой (строка в состоянии :hover).
   * @param line Локатор строки.
   * @param lineName Название строки для шага отчёта.
   */
  async checkLineHovered(line: Locator, lineName: string): Promise<void> {
    await this.verify(`Проверить наведение указателя на строку [строка=${lineName}]`, async () => {
      const hovered = await line.evaluate((element) => element.matches(':hover'));
      expect(hovered).toBe(true);
    });
  }

  /**
   * Проверяет, что кнопка с иконкой корзины строки не отображается.
   * @param line Локатор строки.
   * @param expectedResult Пункт Expected results.
   */
  async checkLineDeleteIconAbsent(line: Locator, expectedResult: string): Promise<void> {
    const icon = this.findLineDeleteIcon(line);
    await this.verify(
      `Проверить отсутствие иконки корзины у строки [локатор=${icon}]`,
      () => expect(icon).toBeHidden(),
      expectedResult,
    );
  }

  /**
   * Выполняет Preconditions: вход, копия "AA-900393 CAN" без CAN-команд, визард "+ Add command",
   * NAME "AA-900393 cmd", "Next" → шаг "2. Add command" только со строкой "Line 1".
   */
  async prepareCanSingleLineCase(): Promise<void> {
    await this.logIn();
    this.preparationStage = 'поиск исходного профиля';
    const sourceId = await this.findSourceProfileId();
    this.preparationStage = 'копирование';
    this.singleLineProfileId = await this.copySourceAs(sourceId, data.profileName);
    this.preparationStage = 'открытие вкладки CAN на DRAFT';
    await this.openDraftProfileInfo(this.singleLineProfileId);
    await this.openCanCommandsTab();
    this.preparationStage = 'удаление перенесённых команд';
    await this.removeTransferredCommands();
    await this.checkText(this.activeProfileTab, step.startCanTabText);
    await this.checkElementCount(this.canCommandRows, 0);
    this.preparationStage = 'открытие шага "2. Add command" со строкой "Line 1"';
    await this.click(this.addCommandButton);
    await this.checkText(this.activeStepTitle, data.step1Title);
    await this.fill(this.nameInput, data.commandName);
    await this.checkValue(this.nameInput, data.commandName);
    this.nextClickedAt = await this.clickNext();
    await this.checkText(this.activeStepTitle, data.step2Title);
    await this.checkElementCount(this.commandLines, data.lineNames.length);
    await this.checkDeepEqual(await this.readLineNames(), data.lineNames, 'названия строк');
  }

  /**
   * Сценарий AA-900393-001: наведение на единственную строку "Line 1" не показывает кнопку с иконкой корзины.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanSingleLineNoDelete({
    canSingleLineNoDeletePage: page,
    expectedResult,
  }: CanSingleLineNoDeleteFixtures): Promise<void> {
    const [lineName = ''] = data.lineNames;

    // Шаг 1: навести курсор на строку "Line 1" и убедиться, что она под курсором.
    await page.hover(page.firstLine);
    await page.checkLineHovered(page.firstLine, lineName);

    // Проверка 1.1: кнопка с иконкой корзины рядом со строкой "Line 1" не появляется.
    await page.checkLineDeleteIconAbsent(page.firstLine, expectedResult);
  }
}
