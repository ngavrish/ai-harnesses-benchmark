import { expect, type Locator } from '@playwright/test';
import { ECU_PROFILE_CAN_ADD_COMMAND_STEP as step } from '../testdata/ecuProfileCanAddCommandStep.w8.js';
import { ECU_PROFILE_CAN_REPEAT_RATE_SELECT as data } from '../testdata/ecuProfileCanRepeatRateSelect.w8.js';
import { EcuProfileCanSingleLineNoDeletePage } from './EcuProfileCanSingleLineNoDeletePage.w8.js';

type CanRepeatRateSelectFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanRepeatRateSelectFixtures.w8.js').test>[2]
>[0];

/**
 * Выбор интервала на шаге "3. Select repeat rate" визарда CAN-команды (AA-900394-001): подготовка копии
 * "AA-900394 CAN" без команд, шаг "2. Add command" с заполненной строкой "Line 1", уборка.
 */
export class EcuProfileCanRepeatRateSelectPage extends EcuProfileCanSingleLineNoDeletePage {
  /** Id копии "AA-900394 CAN" этого прогона. */
  repeatRateProfileId: number | undefined;

  /**
   * Находит плашки временных интервалов активного шага.
   * @returns Локатор плашек интервалов.
   */
  get repeatRateBlocks(): Locator {
    return this.activeWizardStep.locator(data.rateBlockSelector);
  }

  /**
   * Находит плашку интервала "None".
   * @returns Локатор плашки "None".
   */
  get noneRateBlock(): Locator {
    return this.repeatRateBlocks.filter({
      has: this.page.locator(data.rateValueSelector, {
        hasText: new RegExp(`^\\s*${data.noneRate}\\s*$`),
      }),
    });
  }

  /**
   * Находит иконку галочки внутри плашки интервала.
   * @param block Локатор плашки.
   * @returns Локатор иконки галочки.
   */
  findRateCheckmark(block: Locator): Locator {
    return block.locator(data.checkmarkSelector);
  }

  /**
   * Читает подписи плашек интервалов сверху вниз.
   * @returns Подписи интервалов.
   */
  async readRateNames(): Promise<string[]> {
    const names = await this.repeatRateBlocks.locator(data.rateValueSelector).allTextContents();
    return names.map((name) => name.trim());
  }

  /**
   * Находит плашку, следующую в списке сразу за плашкой "None".
   * @returns Локатор плашки и её подпись.
   */
  async findNextRateAfterNone(): Promise<{ block: Locator; name: string }> {
    const names = await this.readRateNames();
    await this.checkContains(names, data.noneRate, 'плашка "None" есть в списке интервалов');
    const index = names.indexOf(data.noneRate) + 1;
    await this.checkMinimum(names.length, index + 1, 'за плашкой "None" есть следующая плашка');
    return { block: this.repeatRateBlocks.nth(index), name: names[index] ?? '' };
  }

  /**
   * Проверяет, что в плашке интервала не отображается иконка галочки.
   * @param block Локатор плашки.
   * @param rateName Подпись интервала для шага отчёта.
   * @param expectedResult Пункт Expected results.
   */
  async checkRateCheckmarkHidden(
    block: Locator,
    rateName: string,
    expectedResult: string,
  ): Promise<void> {
    const checkmark = this.findRateCheckmark(block);
    await this.verify(
      `Проверить отсутствие галочки в плашке [интервал=${rateName}]`,
      () => expect(checkmark).toBeHidden(),
      expectedResult,
    );
  }

  /**
   * Выполняет Preconditions: вход, копия "AA-900394 CAN" без CAN-команд, визард "+ Add command", NAME
   * "AA-900394 cmd", DESCRIPTION "AA-900394 description", "Next", Line 1: Arb id "7E0", byte 1 "01".
   */
  async prepareCanRepeatRateCase(): Promise<void> {
    await this.logIn();
    this.preparationStage = 'поиск исходного профиля';
    const sourceId = await this.findSourceProfileId();
    this.preparationStage = 'копирование';
    this.repeatRateProfileId = await this.copySourceAs(sourceId, data.profileName);
    this.preparationStage = 'открытие вкладки CAN на DRAFT';
    await this.openDraftProfileInfo(this.repeatRateProfileId);
    await this.openCanCommandsTab();
    this.preparationStage = 'удаление перенесённых команд';
    await this.removeTransferredCommands();
    await this.checkText(this.activeProfileTab, step.startCanTabText);
    await this.checkElementCount(this.canCommandRows, 0);
    this.preparationStage = 'шаг "1. Add command"';
    await this.click(this.addCommandButton);
    await this.checkText(this.activeStepTitle, data.step1Title);
    await this.fill(this.nameInput, data.commandName);
    await this.fill(this.descriptionInput, data.commandDescription);
    await this.checkValue(this.nameInput, data.commandName);
    await this.checkValue(this.descriptionInput, data.commandDescription);
    this.nextClickedAt = await this.clickNext();
    this.preparationStage = 'шаг "2. Add command" со строкой "Line 1"';
    await this.checkText(this.activeStepTitle, data.step2Title);
    const arbIdInput = await this.findValueInput(data.line.arbIdColumn);
    await this.fill(arbIdInput, data.line.arbId);
    await this.checkValue(arbIdInput, data.line.arbId);
    const byte1Input = await this.findValueInput(data.line.byte1Column);
    await this.fill(byte1Input, data.line.byte1);
    await this.checkValue(byte1Input, data.line.byte1);
    await this.waitForButtonClickDelay(this.nextClickedAt);
  }

  /**
   * Сценарий AA-900394-001: "Next" открывает шаг "3. Select repeat rate" с выбранным "None"; клик по плашке за
   * "None" переносит на неё иконку галочки.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanRepeatRateSelect({
    canRepeatRateSelectPage: page,
    expectedResult,
  }: CanRepeatRateSelectFixtures): Promise<void> {
    // Шаг 1: нажать "Next".
    await page.clickNext();

    // Проверка 1.1: открыт шаг "3. Select repeat rate" со списком плашек интервалов ("None" и как минимум ещё одна).
    await page.checkText(page.activeStepTitle, data.step3Title, data.expected.step3);
    await page.checkVisibility(page.repeatRateBlocks.first(), data.expected.step3);
    await page.checkMinimum(
      await page.repeatRateBlocks.count(),
      data.minRateCount,
      'число плашек интервалов',
      data.expected.step3,
    );

    // Проверка 1.2: "None" выбран по умолчанию — в его плашке иконка галочки.
    await page.checkElementCount(page.noneRateBlock, 1, data.expected.noneDefault);
    await page.checkVisibility(
      page.findRateCheckmark(page.noneRateBlock),
      data.expected.noneDefault,
    );

    // Шаг 2: нажать плашку, следующую в списке сразу за "None".
    const nextRate = await page.findNextRateAfterNone();
    await page.click(nextRate.block);

    // Проверка 2.1: в плашке выбранного интервала появляется иконка галочки.
    await page.checkVisibility(
      page.findRateCheckmark(nextRate.block),
      data.expected.selectedChecked,
    );

    // Проверка 2.2: в плашке "None" иконка галочки больше не отображается.
    await page.checkRateCheckmarkHidden(page.noneRateBlock, data.noneRate, expectedResult);
  }
}
