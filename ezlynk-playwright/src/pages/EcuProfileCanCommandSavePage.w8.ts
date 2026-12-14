import { test } from '@playwright/test';
import { ECU_PROFILE_CAN_COMMAND_SAVE as data } from '../testdata/ecuProfileCanCommandSave.w8.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE as table } from '../testdata/ecuProfileCanCommandsTable.w8-1.js';
import { EcuProfileCanRepeatRateSelectPage } from './EcuProfileCanRepeatRateSelectPage.w8.js';

type CanCommandSaveFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanCommandSaveFixtures.w8.js').test>[2]
>[0];

/**
 * Сохранение CAN-команды кнопкой "Save" на шаге "3. Select repeat rate" (AA-900396-001): подготовка копии
 * "AA-900396 CAN" без команд, шаг "2. Add command" с заполненной строкой "Line 1", уборка команды и копии.
 */
export class EcuProfileCanCommandSavePage extends EcuProfileCanRepeatRateSelectPage {
  /** Id копии "AA-900396 CAN" этого прогона. */
  saveProfileId: number | undefined;

  /**
   * Выполняет Preconditions: вход, копия "AA-900396 CAN" без CAN-команд, визард "+ Add command", NAME
   * "AA-900396 cmd", DESCRIPTION "AA-900396 description", "Next", Line 1: Arb id "7E0", byte 1 "01".
   */
  async prepareCanCommandSaveCase(): Promise<void> {
    await this.logIn();
    this.preparationStage = 'поиск исходного профиля';
    const sourceId = await this.findSourceProfileId();
    this.preparationStage = 'копирование';
    this.saveProfileId = await this.copySourceAs(sourceId, data.profileName);
    this.preparationStage = 'открытие вкладки CAN на DRAFT';
    await this.openDraftProfileInfo(this.saveProfileId);
    await this.openCanCommandsTab();
    this.preparationStage = 'удаление перенесённых команд';
    await this.removeTransferredCommands();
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
   * Cleanup: удаляет команду "AA-900396 cmd" копии через 3dot → "Remove CAN command" → "Delete", если она есть.
   */
  async removeSavedCommand(): Promise<void> {
    if (this.saveProfileId === undefined) return;
    if (!/\/can-commands(\?.*)?$/.test(this.page.url())) {
      await this.openDraftProfileInfo(this.saveProfileId);
      await this.openCanCommandsTab();
    }
    await this.checkElementCount(this.canCommandRows, await this.readCanTabCount());
    const row = this.getCommandRow(data.commandName);
    if (!(await row.count())) return;
    await this.removeCommandRow(row);
    await this.waitFor(row, 'detached');
  }

  /**
   * Читает имя и описание строки команды.
   * @returns Тексты первых двух ячеек строки "AA-900396 cmd".
   */
  async readSavedRowCells(): Promise<string[]> {
    const cells = this.getCommandRow(data.commandName).locator('.text-cell');
    return test.step(`Прочитать ячейки строки [локатор=${cells}]`, async () =>
      (await cells.allTextContents()).slice(0, 2).map((text) => text.trim()));
  }

  /**
   * Сценарий AA-900396-001: "Next" открывает шаг "3. Select repeat rate"; "Save" закрывает визард, открывает
   * вкладку "CAN COMMANDS (1)" копии и добавляет строку "AA-900396 cmd" с описанием.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanCommandSaveButton({
    canCommandSavePage: page,
    expectedResult,
  }: CanCommandSaveFixtures): Promise<void> {
    // Шаг 1: нажать "Next".
    const nextClickedAt = await page.clickNext();

    // Проверка 1.1: открыт шаг "3. Select repeat rate".
    await page.checkText(page.activeStepTitle, data.step3Title, data.expected.step3);

    // Шаг 2: нажать "Save" на шаге "3. Select repeat rate".
    await page.waitForButtonClickDelay(nextClickedAt);
    const saved = page.startPrefixResponseWait(
      'POST',
      `${table.api.canCommands}${page.saveProfileId}`,
    );
    await page.click(page.getStepButton(data.saveButton));
    const response = await saved();
    await page.checkEqual(response.ok(), true, 'создание CAN-команды принято стендом');

    // Проверка 2.1: визард создания CAN-команды закрыт.
    await page.checkElementCount(page.commandWizard, 0, data.expected.wizardClosed);

    // Проверка 2.2: открыта вкладка "CAN COMMANDS (1)" этой копии.
    await page.checkUrl(
      page.page,
      new RegExp(`/profile/${page.saveProfileId}/can-commands(\\?.*)?$`),
      {},
      data.expected.canTabOpened,
    );
    await page.checkText(page.activeProfileTab, data.savedCanTabText, data.expected.canTabOpened);

    // Проверка 2.3: в таблице строка "AA-900396 cmd" с введённым описанием.
    await page.checkElementCount(page.getCommandRow(data.commandName), 1, data.expected.rowAdded);
    const cells = await page.readSavedRowCells();
    await page.checkDeepEqual(
      cells,
      [data.commandName, data.commandDescription],
      'имя и описание новой команды',
      expectedResult,
    );
  }
}
