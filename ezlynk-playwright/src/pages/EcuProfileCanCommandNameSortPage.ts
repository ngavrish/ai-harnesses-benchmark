import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_CAN_COMMAND_NAME_SORT as data } from '../testdata/ecuProfileCanCommandNameSort.js';
import { ECU_PROFILE_CAN_EDIT_LINES_SAVE as copyData } from '../testdata/ecuProfileCanEditLinesSave.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileCanEditLinesSavePage } from './EcuProfileCanEditLinesSavePage.js';

type CommandNameSortFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanCommandNameSortFixtures.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @param flags Флаги регулярного выражения.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactPattern(text: string, flags = ''): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, flags);
}

/**
 * Сортировка CAN-команд по столбцу "Command Name" (AA-900380-001): подготовка копии "AA-900380 CAN" с тремя
 * командами, клики по заголовку и Cleanup команд и копии.
 */
export class EcuProfileCanCommandNameSortPage extends EcuProfileCanEditLinesSavePage {
  private sortProfileId: number | undefined;

  private readonly sortCommandsCreated: string[] = [];

  /**
   * Находит заголовок столбца "Command Name" таблицы CAN-команд.
   * @returns Локатор заголовка.
   */
  get commandNameHeader(): Locator {
    return this.page
      .locator('app-table-header-cell')
      .filter({ hasText: formatExactPattern(data.commandNameHeader, 'i') })
      .locator('.cell.cursor-pointer');
  }

  /**
   * Находит ячейки имён CAN-команд в строках таблицы.
   * @returns Локатор ячеек имён.
   */
  get commandNameCells(): Locator {
    return this.page.locator('app-table-body-row .main-column .text-cell');
  }

  /**
   * Находит строку CAN-команды по имени.
   * @param name Имя команды.
   * @returns Локатор строки таблицы.
   */
  findCommandRow(name: string): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.main-column .text-cell', { hasText: formatExactPattern(name) }),
    });
  }

  /**
   * Копирует "AAT-REAL ECMTCM public" из PUBLIC папки Cal ID под именем с меткой прогона без открытия редактора.
   */
  async copySortProfile(): Promise<void> {
    await this.openFolder('public');
    const sourceRow = this.getProfileRow(copyData.sourceProfileName);
    await this.scrollToListRow(sourceRow);
    await this.hover(sourceRow);
    await this.click(sourceRow.locator('app-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(copyData.copyOption));
    await this.fill(this.copyNameInput, data.profileName);
    await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const created = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === copyData.api.copyProfile &&
        response.ok(),
    );
    await this.click(this.getModalButton('app-modal-footer', 'Create'));
    this.sortProfileId = ((await (await created).json()) as { id: number }).id;
    await this.checkTextContains(this.infoModalContent, copyData.profileCreatedTitle);
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitFor(this.infoModalContent, 'detached');
  }

  /**
   * Открывает вкладку "CAN COMMANDS" копии; копия на стенде попадает в DRAFT, поэтому путь — из DRAFT.
   */
  async openSortCanCommands(): Promise<void> {
    await this.openRoute(`${data.routes.draftFolder}/profile/${this.sortProfileId}/can-commands`);
    await this.confirmDisclaimerIfShown();
  }

  /**
   * Создаёт CAN-команду визардом: пустой DESCRIPTION, Line 1: 7E0 / 01, интервал "None", "Save".
   * @param name Имя команды с меткой прогона.
   */
  async createSortCommand(name: string): Promise<void> {
    await this.click(this.addCommandButton);
    await this.checkText(this.activeStepTitle, formatExactPattern(data.step1Title));
    await this.fill(this.activeWizardStep.locator('input[name="name"]'), name);
    await this.fill(
      this.activeWizardStep.locator('textarea[name="description"]'),
      data.commandDescription,
    );
    await this.click(this.getStepButton('Next'));
    const clickedAt = await this.page.evaluate(() => performance.now());
    await this.checkText(this.activeStepTitle, formatExactPattern(data.step2Title));
    const columns = (
      await this.activeWizardStep.locator('.header-line .line-value-cell').allTextContents()
    ).map((text) => text.trim());
    await this.fill(this.getLineInput(columns.indexOf(data.arbIdColumn)), data.line.arbId);
    await this.fill(this.getLineInput(columns.indexOf(data.byte1Column)), data.line.byte1);
    await this.waitForButtonClickDelay(clickedAt);
    await this.click(this.getStepButton('Next'));
    await this.checkText(this.activeStepTitle, formatExactPattern(data.step3Title));
    const saved = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === `${data.api.canCommands}${this.sortProfileId}` &&
        response.ok(),
    );
    await this.click(this.getStepButton('Save'));
    await saved;
    this.sortCommandsCreated.push(name);
    await this.waitFor(this.commandWizard, 'detached');
    await this.waitFor(this.findCommandRow(name));
  }

  /**
   * Выполняет Preconditions: вход техником A, копия профиля без CAN-команд и три CAN-команды кейса.
   */
  async prepareCommandNameSortCase(): Promise<void> {
    await this.logIn();
    await this.copySortProfile();
    await this.openSortCanCommands();
    await this.checkText(this.activeProfileTab, /^\s*can commands \(0\)\s*$/i);
    for (const name of data.commandNames) await this.createSortCommand(name);
    await this.checkText(this.activeProfileTab, /^\s*can commands \(3\)\s*$/i);
    await this.checkElementCount(this.commandNameCells, data.commandNames.length);
  }

  /**
   * Дожидается, пока имена в таблице выстроятся в заданном порядке; по истечении срока порядок проверяет assert.
   * @param names Ожидаемые имена в порядке строк.
   */
  async waitForCommandOrder(names: string[]): Promise<void> {
    await test.step(`Дождаться порядка строк [первая=${names[0]}]`, async () => {
      await this.page
        .waitForFunction(
          (expected) =>
            JSON.stringify(
              [...document.querySelectorAll('app-table-body-row .main-column .text-cell')].map(
                (cell) => cell.textContent?.trim(),
              ),
            ) === JSON.stringify(expected),
          names,
          { timeout: data.orderTimeoutMs },
        )
        .catch(() => undefined);
    });
  }

  /**
   * Читает имена CAN-команд в порядке строк таблицы.
   * @returns Имена команд.
   */
  async readCommandNames(): Promise<string[]> {
    return test.step(`Прочитать имена CAN-команд [столбец=${data.commandNameHeader}]`, async () =>
      (await this.commandNameCells.allTextContents()).map((text) => text.trim()));
  }

  /**
   * Cleanup: удаляет созданные CAN-команды через 3dot → "Remove CAN command" → "Delete".
   */
  async removeSortCommands(): Promise<void> {
    if (this.sortProfileId === undefined || !this.sortCommandsCreated.length) return;
    await this.openSortCanCommands();
    for (const name of [...this.sortCommandsCreated]) {
      if (!isRunName(name)) throw new Error('Имя CAN-команды без метки прогона');
      const row = this.findCommandRow(name);
      await this.hover(row);
      await this.click(row.locator('app-context-menu .dropdown-icon'));
      await this.click(this.getMenuItem(data.removeCommandOption));
      const removed = this.waitForResponse(
        this.page,
        (response) =>
          response.request().method() === 'DELETE' &&
          new URL(response.url()).pathname.startsWith(data.api.canCommands) &&
          response.ok(),
      );
      await this.click(this.getModalButton('app-delete-modal', 'Delete'));
      await removed;
      await this.waitFor(row, 'detached');
      this.sortCommandsCreated.splice(this.sortCommandsCreated.indexOf(name), 1);
    }
  }

  /**
   * Cleanup: удаляет копию профиля этого прогона из DRAFT папки Cal ID (чекбокс, корзина, "Delete").
   */
  async deleteSortProfile(): Promise<void> {
    if (this.sortProfileId === undefined) return;
    if (!isRunName(data.profileName)) throw new Error('Имя профиля без метки прогона');
    await this.openFolder('draft');
    const row = this.getProfileRow(data.profileName);
    await this.scrollToListRow(row);
    await this.click(row.locator('app-check-box'));
    await this.click(this.page.locator('.delete-action'));
    const deleted = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems &&
        response.ok(),
    );
    await this.click(this.getModalButton('app-delete-ecu-item-modal', 'Delete'));
    await deleted;
    await this.checkElementCount(row, 0);
    this.sortProfileId = undefined;
  }

  /**
   * Сценарий AA-900380-001: первое нажатие "Command Name" — прямой алфавитный порядок, повторное — обратный.
   * @param fixtures Подготовленная вкладка "CAN COMMANDS (3)" и текст ожидаемого результата.
   */
  static async checkCommandNameSort({
    canCommandNameSortPage: page,
    expectedResult,
  }: CommandNameSortFixtures): Promise<void> {
    const ascending = data.commandNames;
    const descending = [...ascending].reverse();

    // Шаг 1: нажать заголовок столбца "Command Name".
    await page.click(page.commandNameHeader);
    await page.waitForCommandOrder(ascending);
    await page.checkDeepEqual(
      await page.readCommandNames(),
      ascending,
      'порядок CAN-команд после первого нажатия',
      data.expected.ascending,
    );

    // Шаг 2: повторно нажать заголовок столбца "Command Name".
    await page.click(page.commandNameHeader);
    await page.waitForCommandOrder(descending);
    await page.checkDeepEqual(
      await page.readCommandNames(),
      descending,
      'порядок CAN-команд после повторного нажатия',
      expectedResult,
    );
  }
}
