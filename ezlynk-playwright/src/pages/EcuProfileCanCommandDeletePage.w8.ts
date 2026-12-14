import type { Locator } from '@playwright/test';
import { ECU_PROFILE_CAN_COMMAND_DELETE as data } from '../testdata/ecuProfileCanCommandDelete.w8.js';
import { EcuProfileCanTabCounterPage } from './EcuProfileCanTabCounterPage.w8.js';

type CanCommandDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanCommandDeleteFixtures.w8.js').test>[2]
>[0];

/**
 * Удаление CAN-команды из таблицы вкладки "CAN COMMANDS (2)" draft-копии "AA-900382 CAN" (AA-900382-001):
 * подготовка копии с двумя командами, удаление "AA-900382 cmd 1" с подтверждением, уборка.
 */
export class EcuProfileCanCommandDeletePage extends EcuProfileCanTabCounterPage {
  /** Id draft-копии "AA-900382 CAN" этого прогона. */
  deleteCaseProfileId: number | undefined;

  /** Команды кейса начали создаваться. */
  private deleteCaseCommandsStarted = false;

  /**
   * Находит строку удаляемой CAN-команды "AA-900382 cmd 1".
   * @returns Локатор строки таблицы.
   */
  get removedCommandRow(): Locator {
    return this.getCommandRow(data.removedCommand.name);
  }

  /**
   * Находит строку остающейся CAN-команды "AA-900382 cmd 2".
   * @returns Локатор строки таблицы.
   */
  get keptCommandRow(): Locator {
    return this.getCommandRow(data.keptCommand.name);
  }

  /**
   * Находит кнопку 3dot в строке удаляемой команды.
   * @returns Локатор кнопки меню строки.
   */
  get removedRowMenuButton(): Locator {
    return this.removedCommandRow.locator('app-context-menu .dropdown-icon');
  }

  /**
   * Находит модальное окно "Confirm removal".
   * @returns Локатор окна.
   */
  get confirmRemovalModal(): Locator {
    return this.page.locator('app-delete-modal');
  }

  /**
   * Находит заголовок модального окна "Confirm removal".
   * @returns Локатор заголовка.
   */
  get confirmRemovalTitle(): Locator {
    return this.confirmRemovalModal.locator('app-modal-title .title');
  }

  /**
   * Копирует исходный профиль как "AA-900382 CAN"; повторяет, только если POST копии потерялся и копии нет.
   * @param sourceId Id профиля "AAT-REAL ECMTCM public".
   * @returns Id созданной копии.
   */
  async copyDeleteCaseProfile(sourceId: number): Promise<number> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await this.copySourceAs(sourceId, data.profileName);
      } catch (error) {
        const missing = error instanceof Error && error.message.startsWith(data.copyMissingPrefix);
        if (!missing || attempt >= data.copyAttempts) throw error;
      }
    }
  }

  /**
   * Выполняет Preconditions: вход, draft-копия "AA-900382 CAN" с двумя CAN-командами,
   * стартовая страница — вкладка "CAN COMMANDS (2)".
   */
  async prepareCanCommandDeleteCase(): Promise<void> {
    await this.logIn();
    this.preparationStage = 'поиск исходного профиля';
    const sourceId = await this.findSourceProfileId();
    this.preparationStage = 'копирование';
    this.deleteCaseProfileId = await this.copyDeleteCaseProfile(sourceId);
    this.preparationStage = 'открытие вкладки CAN на DRAFT';
    await this.openDraftProfileInfo(this.deleteCaseProfileId);
    await this.openCanCommandsTab();
    this.preparationStage = 'удаление перенесённых команд';
    await this.removeTransferredCommands();
    this.deleteCaseCommandsStarted = true;
    for (const command of [data.removedCommand, data.keptCommand]) {
      this.preparationStage = `создание команды ${command.name}`;
      await this.createCaseCommand(command);
    }
    this.preparationStage = 'стартовая вкладка CAN COMMANDS (2)';
    await this.checkText(this.activeProfileTab, data.startCanTabText);
    await this.checkElementCount(this.canCommandRows, 2);
  }

  /**
   * Cleanup: закрывает окно "Confirm removal", если оно осталось открытым, и удаляет оставшиеся команды кейса.
   */
  async removeRemainingCaseCommands(): Promise<void> {
    if (this.deleteCaseProfileId === undefined || !this.deleteCaseCommandsStarted) return;
    if (await this.confirmRemovalModal.count()) {
      await this.click(this.getModalButton('app-delete-modal', data.cancelButton));
      await this.waitFor(this.confirmRemovalModal, 'detached');
    }
    if (!/\/can-commands/.test(this.page.url())) {
      await this.openDraftProfileInfo(this.deleteCaseProfileId);
      await this.openCanCommandsTab();
    }
    await this.checkVisibility(this.addCommandButton);
    for (const row of [this.removedCommandRow, this.keptCommandRow]) {
      if (!(await row.count())) continue;
      await this.removeCommandRow(row);
      await this.waitFor(row, 'detached');
    }
  }

  /**
   * Сценарий AA-900382-001: удалить "AA-900382 cmd 1" через меню строки и окно "Confirm removal".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanCommandDelete({
    canCommandDeletePage: page,
    expectedResult,
  }: CanCommandDeleteFixtures): Promise<void> {
    // Шаг 1: навести курсор на строку "AA-900382 cmd 1".
    await page.hover(page.removedCommandRow);

    // Шаг 2: нажать кнопку с иконкой 3dot.
    await page.click(page.removedRowMenuButton);

    // Шаг 3: выбрать опцию "Remove CAN command".
    await page.click(page.getMenuItem(data.removeOption));

    // Проверка 3.1: открывается модальное окно "Confirm removal".
    await page.checkText(page.confirmRemovalTitle, data.confirmTitle, data.expected.confirm);

    // Шаг 4: нажать "Delete" в окне "Confirm removal".
    await page.click(page.getModalButton('app-delete-modal', data.deleteButton));

    // Проверка 4.1: модальное окно закрывается.
    await page.checkElementCount(page.confirmRemovalModal, 0, data.expected.closed);

    // Проверка 4.2: строки "AA-900382 cmd 1" нет, "AA-900382 cmd 2" остаётся.
    await page.checkElementCount(page.removedCommandRow, 0, data.expected.removedAbsent);
    await page.checkVisibility(page.keptCommandRow, data.expected.keptPresent);

    // Проверка 4.3: вкладка называется "CAN COMMANDS (1)".
    await page.checkText(page.activeProfileTab, data.resultCanTabText, expectedResult);
  }
}
