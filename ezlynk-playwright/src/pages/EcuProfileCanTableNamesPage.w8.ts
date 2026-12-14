import { test } from '@playwright/test';
import { ECU_PROFILE_CAN_COMMANDS_TABLE as table } from '../testdata/ecuProfileCanCommandsTable.w8-1.js';
import { ECU_PROFILE_CAN_TABLE_NAMES as data } from '../testdata/ecuProfileCanTableNames.w8.js';
import { EcuProfileCanTabCounterPage } from './EcuProfileCanTabCounterPage.w8.js';

type CanTableNamesFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanTableNamesFixtures.w8.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Таблица вкладки "CAN COMMANDS (3)" draft-копии "AA-900379 CAN" (AA-900379-001): подготовка копии
 * с тремя CAN-командами, проверка счётчика, столбцов, названий и описаний, уборка.
 */
export class EcuProfileCanTableNamesPage extends EcuProfileCanTabCounterPage {
  /** Id draft-копии "AA-900379 CAN" этого прогона. */
  namesProfileId: number | undefined;

  /** Хотя бы одна CAN-команда кейса создана. */
  private namesCommandCreated = false;

  /**
   * Выполняет Preconditions: вход, draft-копия "AA-900379 CAN" с тремя CAN-командами,
   * стартовая страница — её вкладка INFO.
   */
  async prepareCanTableNamesCase(): Promise<void> {
    await this.logIn();
    this.preparationStage = 'поиск исходного профиля';
    const sourceId = await this.findSourceProfileId();
    this.preparationStage = 'копирование';
    this.namesProfileId = await this.copySourceAs(sourceId, data.profileName);
    this.preparationStage = 'открытие вкладки CAN на DRAFT';
    await this.openDraftProfileInfo(this.namesProfileId);
    await this.openCanCommandsTab();
    this.preparationStage = 'удаление перенесённых команд';
    await this.removeTransferredCommands();
    for (const command of data.commands) {
      this.preparationStage = `создание команды ${command.name}`;
      await this.createCaseCommand(command);
      this.namesCommandCreated = true;
    }
    this.preparationStage = 'стартовая вкладка INFO';
    await this.click(this.infoTab);
    await this.checkText(this.activeProfileTab, table.infoTabText);
  }

  /**
   * Cleanup: удаляет CAN-команды кейса на вкладке CAN-команд копии.
   */
  async removeTableNamesCommands(): Promise<void> {
    if (this.namesProfileId === undefined || !this.namesCommandCreated) return;
    await this.openDraftProfileInfo(this.namesProfileId);
    await this.openCanCommandsTab();
    await this.checkElementCount(this.canCommandRows, await this.readCanTabCount());
    for (const command of data.commands) {
      const row = this.getCommandRow(command.name);
      if (!(await row.count())) continue;
      await this.removeCommandRow(row);
      await this.waitFor(row, 'detached');
    }
  }

  /**
   * Сценарий AA-900379-001: открыть вкладку "CAN COMMANDS (3)" и проверить таблицу команд.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanTableNames({
    canTableNamesPage: page,
    expectedResult,
  }: CanTableNamesFixtures): Promise<void> {
    // Шаг 1: открыть вкладку "CAN COMMANDS (3)".
    await page.openCanCommandsTab();

    // Проверка 1.1: открыта вкладка "CAN COMMANDS (3)".
    await page.checkText(page.activeProfileTab, data.caseCanTabText, data.expected.tabOpened);
    await page.checkUrl(
      page.page,
      new RegExp(`/profile/${page.namesProfileId}/can-commands(\\?.*)?$`),
      {},
      data.expected.tabOpened,
    );

    // Проверка 1.2: столбцы "Command Name" и "Description".
    await page.checkVisibility(page.canTableHeaderCells.first(), data.expected.columns);
    const columns =
      await test.step(`Прочитать заголовки столбцов [локатор=${page.canTableHeaderCells}]`, async () =>
        (await page.canTableHeaderCells.allTextContents())
          .map((text) => text.trim().toLowerCase())
          .filter(Boolean));
    await page.checkDeepEqual(columns, data.columns, 'столбцы таблицы', data.expected.columns);

    // Проверка 1.3: три команды с названиями и описаниями.
    await page.checkElementCount(page.canCommandRows, data.commands.length, data.expected.commands);
    for (const command of data.commands) {
      const cells = page.getCommandRow(command.name).locator('.text-cell');
      await page.checkText(cells.nth(0), formatExactText(command.name), data.expected.commands);
      await page.checkText(
        cells.nth(1),
        formatExactText(command.description),
        data.expected.commands,
      );
    }
    const rows =
      await test.step(`Прочитать строки таблицы [локатор=${page.canCommandRows}]`, async () =>
        page.canCommandRows.evaluateAll((items) =>
          items.map((item) =>
            [...item.querySelectorAll('.text-cell')]
              .slice(0, 2)
              .map((cell) => cell.textContent?.trim() ?? ''),
          ),
        ));
    const expectedRows = data.commands.map((command) => [command.name, command.description]);
    await page.checkDeepEqual(rows, expectedRows, 'названия и описания команд', expectedResult);
  }
}
