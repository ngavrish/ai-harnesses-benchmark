import { ECU_PROFILE_CAN_DISCLAIMER_REPEAT as data } from '../testdata/ecuProfileCanDisclaimerRepeat.w5.js';
import { EcuProfileCanDisclaimerCancelPage } from './EcuProfileCanDisclaimerCancelPage.w5-1.js';

type CanDisclaimerRepeatFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanDisclaimerRepeatFixtures.w5.js').test>[2]
>[0];

/**
 * "Accept" окна "Disclaimer" без "Don't show this again" (AA-900375-001): собственная копия
 * "AA-900375 CAN" с одной CAN-командой, открытый "Disclaimer" поверх вкладки INFO, флаг компании = 0.
 */
export class EcuProfileCanDisclaimerRepeatPage extends EcuProfileCanDisclaimerCancelPage {
  /** Создана ли CAN-команда кейса (Cleanup удаляет только её). */
  private repeatCommandCreated = false;

  /**
   * Выполняет Preconditions: вход, копия "AA-900375 CAN" без перенесённых CAN-команд, команда
   * "AA-900375 cmd" с пустым описанием, флаг компании = 0, вкладка INFO с открытым "Disclaimer".
   */
  async prepareCanDisclaimerRepeatCase(): Promise<void> {
    await this.logIn();
    this.preparationStage = 'поиск исходного профиля';
    const sourceId = await this.findSourceProfileId();
    this.preparationStage = 'копия AA-900375 CAN';
    this.caseProfileCopyId = await this.copySourceAs(sourceId, data.profileName);
    this.preparationStage = 'команда AA-900375 cmd';
    await this.openDraftProfileInfo(this.caseProfileCopyId);
    await this.openCanCommandsTab();
    await this.removeTransferredCommands();
    await this.createCaseCommand(data.command);
    this.repeatCommandCreated = true;
    await this.checkText(this.activeProfileTab, data.canTabText);
    this.preparationStage = 'флаг CanCommandDisclaimerAccepted = 0';
    await this.checkEqual(
      await this.readDisclaimerAcceptedFlag(),
      data.flagNotAccepted,
      'CanCommandDisclaimerAccepted компании до шага',
    );
    this.preparationStage = 'окно Disclaimer поверх INFO';
    await this.openDraftProfileInfo(this.caseProfileCopyId);
    await this.checkText(this.canCommandsTab, data.canTabText);
    await this.click(this.canCommandsTab);
    await this.checkText(this.disclaimerTitle, data.disclaimerTitle);
    await this.checkCheckbox(this.dontShowInput, { not: true });
  }

  /**
   * Cleanup: "Accept" в открытом "Disclaimer" без чекбокса, удаление CAN-команды кейса на вкладке
   * "CAN COMMANDS (1)".
   */
  async removeRepeatCaseCommand(): Promise<void> {
    if (await this.disclaimerConfirmButton.isVisible()) {
      await this.click(this.disclaimerConfirmButton);
      await this.waitFor(this.disclaimerTitle, 'detached');
    }
    if (!this.repeatCommandCreated || this.caseProfileCopyId === undefined) return;
    // Прямой переход по адресу /can-commands иногда оставляет вкладку INFO: вкладка открывается кликом.
    await this.openDraftProfileInfo(this.caseProfileCopyId);
    await this.openCanCommandsTab();
    const row = this.getCommandRow(data.command.name);
    await this.waitFor(row);
    await this.removeCommandRow(row);
    await this.checkElementCount(row, 0);
    this.repeatCommandCreated = false;
  }

  /**
   * Сценарий AA-900375-001: "Accept" без чекбокса, затем INFO и снова "CAN COMMANDS (1)".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanDisclaimerRepeat({
    canDisclaimerRepeatPage: page,
    expectedResult,
  }: CanDisclaimerRepeatFixtures): Promise<void> {
    // Шаг 1: нажать кнопку "Accept".
    await page.click(page.disclaimerConfirmButton);

    // Проверка 1.1: окно "Disclaimer" закрывается, открывается вкладка "CAN COMMANDS (1)".
    await page.checkElementCount(page.disclaimerTitle, 0, data.expected.tabOpened);
    await page.checkText(page.activeProfileTab, data.canTabText, data.expected.tabOpened);
    await page.checkUrl(
      page.page,
      new RegExp(`/profile/${page.caseProfileCopyId}/can-commands(\\?.*)?$`),
      {},
      data.expected.tabOpened,
    );
    await page.checkVisibility(page.getCommandRow(data.command.name), data.expected.tabOpened);

    // Проверка 1.2: CanCommandDisclaimerAccepted компании остаётся равным 0.
    await page.checkEqual(
      await page.readDisclaimerAcceptedFlag(),
      data.flagNotAccepted,
      'CanCommandDisclaimerAccepted компании после Accept',
      data.expected.flagUnchanged,
    );

    // Шаг 2: открыть вкладку "INFO".
    await page.click(page.infoTab);
    await page.checkUrl(page.page, new RegExp(`/profile/${page.caseProfileCopyId}/info(\\?.*)?$`));

    // Шаг 3: открыть вкладку "CAN COMMANDS (1)".
    await page.click(page.canCommandsTab);

    // Проверка 3.1: снова открывается "Disclaimer" с выключенным чекбоксом "Don't show this again".
    await page.checkVisibility(page.disclaimerTitle, data.expected.reopened);
    await page.checkText(page.disclaimerTitle, data.disclaimerTitle, data.expected.reopened);
    await page.checkCheckbox(page.dontShowInput, { not: true }, expectedResult);
  }
}
