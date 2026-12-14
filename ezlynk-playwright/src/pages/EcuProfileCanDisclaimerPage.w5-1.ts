import type { Locator } from '@playwright/test';
import { ECU_PROFILE_CAN_COMMANDS_TABLE as table } from '../testdata/ecuProfileCanCommandsTable.w5-2.js';
import { ECU_PROFILE_CAN_DISCLAIMER as data } from '../testdata/ecuProfileCanDisclaimer.w5.js';
import { EcuProfileCanDisclaimerBasePage } from './EcuProfileCanDisclaimerBasePage.js';

type CanDisclaimerFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanDisclaimerFixtures.w5-1.js').test>[2]
>[0];

/**
 * Модальное окно "Disclaimer" при первом открытии вкладки CAN-команд (AA-900373-001): собственная
 * копия "AA-900373 CAN" с одной CAN-командой, её подготовка и удаление.
 */
export class EcuProfileCanDisclaimerPage extends EcuProfileCanDisclaimerBasePage {
  /** Id копии "AA-900373 CAN" этого прогона. */
  caseProfileCopyId: number | undefined;

  /** Создана ли CAN-команда кейса (Cleanup удаляет только её). */
  private caseCommandCreated = false;

  /**
   * Находит заголовок модального окна "Disclaimer" (хост окна на стенде нулевого размера).
   * @returns Локатор заголовка окна.
   */
  get disclaimerTitle(): Locator {
    return this.page.locator('app-disclaimer-modal app-modal-title .title');
  }

  /**
   * Находит подпись чекбокса "Don't show this again" окна "Disclaimer".
   * @returns Локатор подписи чекбокса.
   */
  get dontShowLabel(): Locator {
    return this.page.locator('app-disclaimer-modal .dontShow app-check-box .text');
  }

  /**
   * Находит поле чекбокса "Don't show this again" окна "Disclaimer".
   * @returns Локатор input[type=checkbox].
   */
  get dontShowInput(): Locator {
    return this.page.locator('app-disclaimer-modal .dontShow app-check-box input[type="checkbox"]');
  }

  /**
   * Находит кнопку "Cancel" окна "Disclaimer".
   * @returns Локатор кнопки.
   */
  get disclaimerCancelButton(): Locator {
    return this.getModalButton('app-disclaimer-modal', data.cancelButton);
  }

  /**
   * Находит кнопку "Accept" окна "Disclaimer" (точное совпадение текста).
   * @returns Локатор кнопки.
   */
  get disclaimerConfirmButton(): Locator {
    return this.getModalButton('app-disclaimer-modal', data.acceptButton);
  }

  /**
   * Выполняет Preconditions: вход, копия "AA-900373 CAN" без перенесённых CAN-команд, команда
   * "AA-900373 cmd" с пустым описанием, стартовая страница — вкладка INFO копии.
   */
  async prepareCanDisclaimerCase(): Promise<void> {
    await this.logIn();
    this.preparationStage = 'поиск исходного профиля';
    const sourceId = await this.findSourceProfileId();
    this.preparationStage = 'копия AA-900373 CAN';
    this.caseProfileCopyId = await this.copySourceAs(sourceId, data.profileName);
    this.preparationStage = 'команда AA-900373 cmd';
    await this.openDraftProfileInfo(this.caseProfileCopyId);
    await this.openCanCommandsTab();
    await this.removeTransferredCommands();
    await this.createCaseCommand(data.command);
    this.caseCommandCreated = true;
    await this.checkText(this.activeProfileTab, data.canTabText);
    this.preparationStage = 'стартовая вкладка INFO';
    await this.openDraftProfileInfo(this.caseProfileCopyId);
    await this.checkText(this.canCommandsTab, data.canTabText);
  }

  /**
   * Cleanup: закрывает "Disclaimer" кнопкой "Cancel", открывает вкладку CAN-команд с "Accept"
   * (чекбокс не устанавливается) и удаляет CAN-команду кейса.
   */
  async removeCaseCommandAfterDisclaimer(): Promise<void> {
    if (await this.disclaimerCancelButton.isVisible()) {
      await this.click(this.disclaimerCancelButton);
      await this.waitFor(this.disclaimerTitle, 'detached');
    }
    if (!this.caseCommandCreated || this.caseProfileCopyId === undefined) return;
    await this.openDraftProfileInfo(this.caseProfileCopyId);
    await this.click(this.canCommandsTab);
    await this.click(this.disclaimerConfirmButton);
    await this.waitFor(this.addCommandButton);
    await this.removeCommandRow(this.getCommandRow(data.command.name));
    await this.checkElementCount(this.getCommandRow(data.command.name), 0);
    this.caseCommandCreated = false;
  }

  /**
   * Сценарий AA-900373-001: открыть вкладку "CAN COMMANDS (1)" и увидеть окно "Disclaimer".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanDisclaimerFirstOpen({
    canDisclaimerPage: page,
    expectedResult,
  }: CanDisclaimerFixtures): Promise<void> {
    // Шаг 1: открыть вкладку "CAN COMMANDS (1)".
    await page.click(page.canCommandsTab);

    // Проверка 1.1: открывается модальное окно "Disclaimer".
    await page.checkVisibility(page.disclaimerTitle, data.expected.opened);
    await page.checkText(page.disclaimerTitle, data.disclaimerTitle, data.expected.opened);

    // Проверка 1.2: выключенный чекбокс "Don't show this again", кнопки "Cancel" и "Accept".
    await page.checkText(page.dontShowLabel, data.dontShowText, data.expected.controls);
    await page.checkCheckbox(page.dontShowInput, { not: true }, data.expected.controls);
    await page.checkVisibility(
      [page.disclaimerCancelButton, page.disclaimerConfirmButton],
      data.expected.controls,
    );

    // Проверка 1.3: вкладка "CAN COMMANDS (1)" не открывается — активна INFO, адрес /info.
    await page.checkText(page.activeProfileTab, table.infoTabText, data.expected.tabNotOpened);
    await page.checkElementCount(page.addCommandButton, 0, data.expected.tabNotOpened);
    await page.checkUrl(
      page.page,
      new RegExp(`/profile/${page.caseProfileCopyId}/info(\\?.*)?$`),
      {},
      expectedResult,
    );
  }
}
