import type { Locator } from '@playwright/test';
import { ECU_PROFILE_CAN_ADD_COMMAND_STEP as data } from '../testdata/ecuProfileCanAddCommandStep.w8.js';
import { EcuProfileCanTabCounterPage } from './EcuProfileCanTabCounterPage.w8.js';

type CanAddCommandStepFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanAddCommandStepFixtures.w8.js').test>[2]
>[0];

/**
 * Первый шаг визарда создания CAN-команды (AA-900384-001): подготовка draft-копии "AA-900384 CAN" без команд,
 * открытие визарда кнопкой "+ Add command", уборка.
 */
export class EcuProfileCanAddCommandStepPage extends EcuProfileCanTabCounterPage {
  /** Id draft-копии "AA-900384 CAN" этого прогона. */
  addStepProfileId: number | undefined;

  /**
   * Находит секцию поля видимого шага визарда по заголовку.
   * @param title Заголовок секции.
   * @returns Локатор секции поля.
   */
  getFieldSection(title: RegExp): Locator {
    return this.activeWizardStep.locator('app-modal-body-section').filter({
      has: this.page.locator('app-modal-body-title .title', { hasText: title }),
    });
  }

  /**
   * Находит заголовок поля "NAME".
   * @returns Локатор заголовка.
   */
  get nameTitle(): Locator {
    return this.getFieldSection(data.nameTitle).locator('app-modal-body-title .title');
  }

  /**
   * Находит поле ввода "NAME".
   * @returns Локатор поля.
   */
  get nameInput(): Locator {
    return this.getFieldSection(data.nameTitle).locator('input[name="name"]');
  }

  /**
   * Находит заголовок поля "DESCRIPTION".
   * @returns Локатор заголовка.
   */
  get descriptionTitle(): Locator {
    return this.getFieldSection(data.descriptionTitle).locator('app-modal-body-title .title');
  }

  /**
   * Находит поле ввода "DESCRIPTION".
   * @returns Локатор поля.
   */
  get descriptionInput(): Locator {
    return this.getFieldSection(data.descriptionTitle).locator('textarea[name="description"]');
  }

  /**
   * Выполняет Preconditions: вход, draft-копия "AA-900384 CAN" без CAN-команд,
   * стартовая страница — вкладка "CAN COMMANDS (0)".
   */
  async prepareCanAddCommandStepCase(): Promise<void> {
    await this.logIn();
    this.preparationStage = 'поиск исходного профиля';
    const sourceId = await this.findSourceProfileId();
    this.preparationStage = 'копирование';
    this.addStepProfileId = await this.copySourceAs(sourceId, data.profileName);
    this.preparationStage = 'открытие вкладки CAN на DRAFT';
    await this.openDraftProfileInfo(this.addStepProfileId);
    await this.openCanCommandsTab();
    this.preparationStage = 'удаление перенесённых команд';
    await this.removeTransferredCommands();
    this.preparationStage = 'стартовая вкладка CAN COMMANDS (0)';
    await this.checkText(this.activeProfileTab, data.startCanTabText);
    await this.checkElementCount(this.canCommandRows, 0);
    await this.checkVisibility(this.addCommandButton);
  }

  /**
   * Сценарий AA-900384-001: "+ Add command" открывает шаг "1. Add command" с полями NAME, DESCRIPTION и "Next".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanAddCommandStep({
    canAddCommandStepPage: page,
    expectedResult,
  }: CanAddCommandStepFixtures): Promise<void> {
    // Шаг 1: нажать кнопку "+ Add command".
    await page.click(page.addCommandButton);

    // Проверка 1.1: открывается визард на шаге "1. Add command".
    await page.checkElementCount(page.activeWizardStep, 1, data.expected.step);
    await page.checkText(page.activeStepTitle, data.stepTitle, data.expected.step);

    // Проверка 1.2: обязательное поле "NAME".
    await page.checkText(page.nameTitle, data.nameTitle, data.expected.name);
    await page.checkVisibility(page.nameInput, data.expected.name);
    await page.checkAttribute(page.nameInput, 'required', '', {}, data.expected.name);

    // Проверка 1.2: опциональное поле "DESCRIPTION".
    await page.checkText(page.descriptionTitle, data.descriptionTitle, data.expected.description);
    await page.checkVisibility(page.descriptionInput, data.expected.description);
    await page.checkAttribute(
      page.descriptionInput,
      'required',
      /.*/,
      { not: true },
      data.expected.description,
    );

    // Проверка 1.2: кнопка "Next".
    await page.checkVisibility(page.getStepButton(data.nextButton), expectedResult);
  }
}
