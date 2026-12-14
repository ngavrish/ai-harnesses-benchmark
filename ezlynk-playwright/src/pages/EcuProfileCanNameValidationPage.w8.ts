import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_CAN_ADD_COMMAND_STEP as step } from '../testdata/ecuProfileCanAddCommandStep.w8.js';
import { ECU_PROFILE_CAN_NAME_VALIDATION as data } from '../testdata/ecuProfileCanNameValidation.w8.js';
import { EcuProfileCanAddCommandStepPage } from './EcuProfileCanAddCommandStepPage.w8.js';

type CanNameValidationFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanNameValidationFixtures.w8.js').test>[2]
>[0];

/**
 * Проверка поля "NAME" шага "1. Add command" визарда CAN-команды (AA-900385-001): подготовка draft-копии
 * "AA-900385 CAN" без команд, открытие визарда, уборка.
 */
export class EcuProfileCanNameValidationPage extends EcuProfileCanAddCommandStepPage {
  /** Id draft-копии "AA-900385 CAN" этого прогона. */
  nameValidationProfileId: number | undefined;

  /**
   * Находит обработчик ошибок поля "NAME" видимого шага.
   * @returns Локатор блока ошибки поля.
   */
  get nameErrorHandler(): Locator {
    return this.getFieldSection(step.nameTitle).locator('app-field-error-handler');
  }

  /**
   * Находит круглую иконку (!) в поле "NAME".
   * @returns Локатор иконки.
   */
  get nameErrorIcon(): Locator {
    return this.nameErrorHandler.locator('app-tip-icon');
  }

  /**
   * Находит тултип иконки (!) поля "NAME".
   * @returns Локатор содержимого тултипа.
   */
  get nameErrorTooltip(): Locator {
    return this.nameErrorHandler.locator('app-tip-content');
  }

  /**
   * Находит строки команды (без строки заголовков) на шаге "2. Add command".
   * @returns Локатор строк.
   */
  get commandLines(): Locator {
    return this.activeWizardStep.locator('app-edit-command-lines .line:not(.header-line)');
  }

  /**
   * Нажимает "Next" видимого шага и возвращает момент клика: app-button стенда игнорирует повторный клик
   * раньше задержки кнопки.
   * @returns Значение performance.now() страницы после клика.
   */
  async clickNext(): Promise<number> {
    await this.click(this.getStepButton(data.nextButton));
    return this.page.evaluate(() => performance.now());
  }

  /**
   * Дожидается, пока с прошлого клика по кнопке пройдёт её задержка.
   * @param since Момент прошлого клика (performance.now()).
   */
  async waitForButtonClickDelay(since: number): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction(({ from, ms }) => performance.now() - from >= ms, {
        from: since,
        ms: data.buttonClickDelayMs,
      });
    });
  }

  /**
   * Выполняет Preconditions: вход, draft-копия "AA-900385 CAN" без CAN-команд, визард "+ Add command"
   * на шаге "1. Add command" с пустыми "NAME" и "DESCRIPTION".
   */
  async prepareCanNameValidationCase(): Promise<void> {
    await this.logIn();
    this.preparationStage = 'поиск исходного профиля';
    const sourceId = await this.findSourceProfileId();
    this.preparationStage = 'копирование';
    this.nameValidationProfileId = await this.copySourceAs(sourceId, data.profileName);
    this.preparationStage = 'открытие вкладки CAN на DRAFT';
    await this.openDraftProfileInfo(this.nameValidationProfileId);
    await this.openCanCommandsTab();
    this.preparationStage = 'удаление перенесённых команд';
    await this.removeTransferredCommands();
    await this.checkText(this.activeProfileTab, step.startCanTabText);
    await this.checkElementCount(this.canCommandRows, 0);
    this.preparationStage = 'открытие шага "1. Add command"';
    await this.click(this.addCommandButton);
    await this.checkText(this.activeStepTitle, data.step1Title);
    await this.checkValue(this.nameInput, data.emptyValue);
    await this.checkValue(this.descriptionInput, data.emptyValue);
  }

  /**
   * Сценарий AA-900385-001: пустое "NAME" показывает (!) с тултипом, имя из 100 символов при пустом
   * "DESCRIPTION" открывает шаг "2. Add command" с одной строкой "Line 1".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanNameValidation({
    canNameValidationPage: page,
    expectedResult,
  }: CanNameValidationFixtures): Promise<void> {
    // Шаг 1: нажать "Next", не заполняя "NAME".
    const firstNextAt = await page.clickNext();

    // Проверка 1.1: в поле "NAME" появляется иконка (!), шаг визарда не меняется.
    await page.checkVisibility(page.nameErrorIcon, data.expected.icon);
    await page.checkElementCount(page.activeWizardStep, 1, data.expected.icon);
    await page.checkText(page.activeStepTitle, data.step1Title, data.expected.icon);

    // Шаг 2: нажать иконку (!) в поле "NAME".
    await page.click(page.nameErrorIcon);

    // Проверка 2.1: отображается тултип "Enter command name".
    await page.checkVisibility(page.nameErrorTooltip, data.expected.tooltip);
    await page.checkText(page.nameErrorTooltip, data.tooltipText, data.expected.tooltip);

    // Шаг 3: ввести имя из 100 символов.
    await page.fill(page.nameInput, data.commandName);
    await page.checkValue(page.nameInput, data.commandName);
    await page.checkEqual(data.commandName.length, data.commandNameLength, 'длина имени команды');

    // Шаг 4: нажать "Next" (поле "DESCRIPTION" пустое).
    await page.checkValue(page.descriptionInput, data.emptyValue, data.expected.description);
    await page.waitForButtonClickDelay(firstNextAt);
    await page.clickNext();

    // Проверка 4.1: открыт шаг "2. Add command" с одной строкой "Line 1".
    await page.checkText(page.activeStepTitle, data.step2Title, data.expected.step2);
    await page.checkElementCount(page.commandLines, 1, data.expected.step2);
    await page.checkText(
      page.commandLines.locator('.line-number-cell'),
      data.lineNumber,
      data.expected.step2,
    );

    // Проверка 4.2: пустое "DESCRIPTION" не помешало переходу на шаг "2. Add command".
    await page.checkText(page.activeStepTitle, data.step2Title, expectedResult);
  }
}
