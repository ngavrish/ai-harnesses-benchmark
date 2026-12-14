import type { Locator } from '@playwright/test';
import { ECU_PROFILE_CAN_REMOVE_MENU as data } from '../testdata/ecuProfileCanRemoveMenu.w8.js';
import { EcuProfileCanTabCounterPage } from './EcuProfileCanTabCounterPage.w8.js';

type CanRemoveMenuFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanRemoveMenuFixtures.w8.js').test>[2]
>[0];

/**
 * Меню строки CAN-команды на вкладке "CAN COMMANDS (1)" draft-копии "AA-900381 CAN" (AA-900381-001):
 * подготовка копии с одной командой, проверка 3dot → "Remove CAN command" → "Confirm removal", уборка.
 */
export class EcuProfileCanRemoveMenuPage extends EcuProfileCanTabCounterPage {
  /** Id draft-копии "AA-900381 CAN" этого прогона. */
  removeMenuProfileId: number | undefined;

  /** CAN-команда кейса создана. */
  private removeMenuCommandCreated = false;

  /**
   * Находит строку CAN-команды кейса.
   * @returns Локатор строки таблицы.
   */
  get caseCommandRow(): Locator {
    return this.getCommandRow(data.command.name);
  }

  /**
   * Находит кнопку 3dot в строке CAN-команды кейса.
   * @returns Локатор кнопки меню строки.
   */
  get caseRowMenuButton(): Locator {
    return this.caseCommandRow.locator('app-context-menu .dropdown-icon');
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
   * Копирует исходный профиль как "AA-900381 CAN" через UI. Если шлюз оборвал запрос и копии этого
   * прогона нет в DRAFT, копирование повторяется: дубля не будет, своей копии ещё нет.
   * @param sourceId Id исходного профиля "AAT-REAL ECMTCM public".
   * @returns Id созданной копии.
   */
  async copyRemoveMenuProfile(sourceId: number): Promise<number> {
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
   * Выполняет Preconditions: вход, draft-копия "AA-900381 CAN" с одной CAN-командой,
   * стартовая страница — вкладка "CAN COMMANDS (1)".
   */
  async prepareCanRemoveMenuCase(): Promise<void> {
    await this.logIn();
    this.preparationStage = 'поиск исходного профиля';
    const sourceId = await this.findSourceProfileId();
    this.preparationStage = 'копирование';
    this.removeMenuProfileId = await this.copyRemoveMenuProfile(sourceId);
    this.preparationStage = 'открытие вкладки CAN на DRAFT';
    await this.openDraftProfileInfo(this.removeMenuProfileId);
    await this.openCanCommandsTab();
    this.preparationStage = 'удаление перенесённых команд';
    await this.removeTransferredCommands();
    this.preparationStage = `создание команды ${data.command.name}`;
    await this.createCaseCommand(data.command);
    this.removeMenuCommandCreated = true;
    this.preparationStage = 'стартовая вкладка CAN COMMANDS (1)';
    await this.checkText(this.activeProfileTab, data.caseCanTabText);
    await this.checkElementCount(this.canCommandRows, 1);
  }

  /**
   * Cleanup: закрывает окно "Confirm removal" кнопкой "Cancel" без удаления, затем удаляет команду кейса.
   */
  async removeCaseCommandAfterMenu(): Promise<void> {
    if (this.removeMenuProfileId === undefined || !this.removeMenuCommandCreated) return;
    if (await this.confirmRemovalModal.count()) {
      await this.click(this.getModalButton('app-delete-modal', data.cancelButton));
      await this.waitFor(this.confirmRemovalModal, 'detached');
    }
    if (!/\/can-commands/.test(this.page.url())) {
      await this.openDraftProfileInfo(this.removeMenuProfileId);
      await this.openCanCommandsTab();
    }
    await this.checkVisibility(this.caseCommandRow);
    await this.removeCommandRow(this.caseCommandRow);
    await this.waitFor(this.caseCommandRow, 'detached');
  }

  /**
   * Сценарий AA-900381-001: навести курсор на строку команды, открыть меню 3dot и выбрать "Remove CAN command".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanRemoveMenu({
    canRemoveMenuPage: page,
    expectedResult,
  }: CanRemoveMenuFixtures): Promise<void> {
    // Шаг 1: навести курсор на строку "AA-900381 cmd".
    await page.hover(page.caseCommandRow);

    // Проверка 1.1: в строке команды появляется кнопка с иконкой 3dot.
    await page.checkVisibility(page.caseRowMenuButton, data.expected.threeDot);

    // Шаг 2: нажать кнопку 3dot.
    await page.click(page.caseRowMenuButton);

    // Проверка 2.1: открывается дропдаун с опцией "Remove CAN command".
    await page.checkVisibility(page.getMenuItem(data.removeOption), data.expected.dropdown);

    // Шаг 3: выбрать "Remove CAN command".
    await page.click(page.getMenuItem(data.removeOption));

    // Проверка 3.1: открывается окно "Confirm removal" с кнопкой "Delete".
    await page.checkText(page.confirmRemovalTitle, data.confirmTitle, data.expected.confirm);
    await page.checkVisibility(
      page.getModalButton('app-delete-modal', data.deleteButton),
      expectedResult,
    );
  }
}
