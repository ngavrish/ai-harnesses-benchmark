import { test } from '@playwright/test';
import { ECU_PROFILE_CAN_COMMANDS_TABLE as table } from '../testdata/ecuProfileCanCommandsTable.w8-1.js';
import { ECU_PROFILE_CAN_TAB_COUNTER as data } from '../testdata/ecuProfileCanTabCounter.w8.js';
import { EcuProfileCanCommandsTablePage } from './EcuProfileCanCommandsTablePage.w8-1.js';

type CanTabCounterFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanTabCounterFixtures.w8.js').test>[2]
>[0];

type CaseCommand = (typeof data.commands)[number];

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Счётчик вкладки "CAN COMMANDS (Y)" (AA-900372-001): собственные копии "CAN-EMPTY-372" без команд
 * и "CAN-TWO-372" с двумя командами, их подготовка и удаление.
 */
export class EcuProfileCanTabCounterPage extends EcuProfileCanCommandsTablePage {
  /** Id копии "CAN-EMPTY-372" этого прогона. */
  emptyProfileId: number | undefined;

  /** Id копии "CAN-TWO-372" этого прогона. */
  twoProfileId: number | undefined;

  /**
   * Копирует "AAT-REAL ECMTCM public" с вкладки INFO без открытия редактора.
   * @param sourceId Id исходного профиля.
   * @param name Имя копии с меткой прогона.
   * @returns Id созданной копии.
   */
  async copySourceAs(sourceId: number, name: string): Promise<number> {
    await this.openRoute(`${table.routes.publicFolder}/profile/${sourceId}/info`);
    await this.checkText(this.activeProfileTab, table.infoTabText);
    await this.click(this.infoMenuButton);
    await this.click(this.getMenuItem(table.copyOption));
    await this.fill(this.copyNameInput, name);
    await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const created = this.startRequestOutcomeWait('POST', table.api.copyProfile);
    await this.click(this.getModalButton('app-modal-footer', 'Create'));
    const response = await created();
    if (response?.ok()) {
      const { id } = (await response.json()) as { id: number };
      await this.checkTextContains(this.infoModalContent, table.profileCreatedTitle);
      await this.click(this.getModalButton('app-info-modal', 'OK'));
      await this.waitFor(this.infoModalContent, 'detached');
      return id;
    }
    // Шлюз оборвал запрос: приложение показывает "REQUEST NOT COMPLETED", копия создаётся в DRAFT.
    await this.checkTextContains(this.infoModalContent, table.requestNotCompletedTitle);
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitFor(this.infoModalContent, 'detached');
    const cancel = this.getModalButton('app-modal-footer', 'Cancel');
    if (await cancel.isVisible()) await this.click(cancel);
    return this.findOwnCopyInDraft(name);
  }

  /**
   * Находит копию этого прогона в корне Cal ID на DRAFT по имени с меткой прогона: открывает папку
   * у своей строки (сортировка по имени по убыванию, догрузка порций прокруткой).
   * @param name Имя копии с меткой прогона.
   * @returns Id копии.
   */
  async findOwnCopyInDraft(name: string): Promise<number> {
    const row = this.getProfileRow(name);
    for (let attempt = 1; attempt <= table.copyLookupAttempts; attempt += 1) {
      await this.openFolderAtRow('draft', row);
      if ((await row.count()) > 0) return this.readRowProfileId(row.first());
    }
    throw new Error(`Нет копии ${name} в DRAFT ${table.calId} после обрыва копирования`);
  }

  /**
   * Открывает вкладку INFO собственной копии; на стенде копия лежит в корне Cal ID на DRAFT.
   * @param profileId Id копии.
   */
  async openDraftProfileInfo(profileId: number): Promise<void> {
    await this.openRoute(`${data.routes.draftFolder}/profile/${profileId}/info`);
    await this.checkUrl(this.page, new RegExp(`/profile/${profileId}/info(\\?.*)?$`));
    await this.checkText(this.activeProfileTab, table.infoTabText);
  }

  /**
   * Открывает вкладку CAN-команд и принимает "Disclaimer", если он появился.
   */
  async openCanCommandsTab(): Promise<void> {
    await this.click(this.canCommandsTab);
    await this.confirmDisclaimerIfShown();
  }

  /**
   * Создаёт CAN-команду через "+ Add command": имя и описание, Line 1 (Arb id, byte 1), интервал None, "Save".
   * @param command Имя и описание команды кейса.
   */
  async createCaseCommand(command: CaseCommand): Promise<void> {
    await this.click(this.addCommandButton);
    await this.checkText(this.activeStepTitle, formatExactText(table.addStep1Title));
    await this.fill(this.activeWizardStep.locator('input[name="name"]'), command.name);
    await this.fill(
      this.activeWizardStep.locator('textarea[name="description"]'),
      command.description,
    );
    await this.click(this.getStepButton('Next'));
    await this.checkText(this.activeStepTitle, formatExactText(table.addStep2Title));
    const columns = (
      await this.activeWizardStep.locator('.header-line .line-value-cell').allTextContents()
    ).map((text) => text.trim());
    await this.fill(this.getLineInput(columns.indexOf(table.line.arbIdColumn)), table.line.arbId);
    await this.fill(this.getLineInput(columns.indexOf(table.line.byte1Column)), table.line.byte1);
    await this.click(this.getStepButton('Next'));
    await this.checkText(this.activeStepTitle, formatExactText(table.addStep3Title));
    const saved = this.startPrefixResponseWait('POST', table.api.canCommands);
    await this.click(this.getStepButton('Save'));
    const response = await saved();
    await this.checkEqual(response.ok(), true, 'создание CAN-команды принято стендом');
    await this.waitFor(this.commandWizard, 'detached');
    await this.checkVisibility(this.getCommandRow(command.name));
  }

  /**
   * Выполняет Preconditions: вход, копии "CAN-EMPTY-372" (без команд) и "CAN-TWO-372" (две команды),
   * стартовая страница — вкладка INFO профиля "CAN-EMPTY-372".
   */
  async prepareCanTabCounterCase(): Promise<void> {
    await this.logIn();
    this.preparationStage = 'поиск исходного профиля';
    const sourceId = await this.findSourceProfileId();
    this.preparationStage = 'копия CAN-EMPTY-372';
    this.emptyProfileId = await this.copySourceAs(sourceId, data.emptyProfileName);
    this.preparationStage = 'копия CAN-TWO-372';
    this.twoProfileId = await this.copySourceAs(sourceId, data.twoProfileName);
    this.preparationStage = 'команды CAN-TWO-372';
    await this.openDraftProfileInfo(this.twoProfileId);
    await this.openCanCommandsTab();
    await this.removeTransferredCommands();
    for (const command of data.commands) await this.createCaseCommand(command);
    this.preparationStage = 'команды CAN-EMPTY-372';
    await this.openDraftProfileInfo(this.emptyProfileId);
    await this.openCanCommandsTab();
    await this.removeTransferredCommands();
    this.preparationStage = 'стартовая вкладка INFO CAN-EMPTY-372';
    await this.click(this.infoTab);
    await this.checkText(this.activeProfileTab, table.infoTabText);
  }

  /**
   * Cleanup: удаляет копию, созданную этим прогоном, по её id через вкладку INFO
   * (3dot → "Delete" → "Delete").
   * @param profileId Id копии; если копия не создана, ничего не делает.
   */
  async deleteOwnCopy(profileId: number | undefined): Promise<void> {
    if (profileId === undefined || this.page.isClosed()) return;
    await this.deleteOwnProfileById(profileId);
  }

  /**
   * Сравнивает число в названии активной вкладки CAN-команд с количеством строк таблицы.
   * @param tabText Ожидаемый текст вкладки.
   * @param count Ожидаемое количество команд.
   * @param expectedResult Пункт Expected results.
   */
  async checkCounterMatchesRows(
    tabText: RegExp,
    count: number,
    expectedResult: string,
  ): Promise<void> {
    await this.checkText(this.activeProfileTab, tabText, expectedResult);
    await this.checkElementCount(this.canCommandRows, count, expectedResult);
    const tabCount = await this.readCanTabCount();
    const rowCount =
      await test.step(`Прочитать количество строк [локатор=${this.canCommandRows}]`, () =>
        this.canCommandRows.count());
    await this.checkEqual(rowCount, tabCount, 'число во вкладке и строки таблицы', expectedResult);
  }

  /**
   * Сценарий AA-900372-001: счётчик вкладки CAN-команд профилей "CAN-EMPTY-372" и "CAN-TWO-372".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanTabCounter({
    canTabCounterPage: page,
    expectedResult,
  }: CanTabCounterFixtures): Promise<void> {
    // Шаг 1: открыть вкладку "CAN COMMANDS (0)" профиля "CAN-EMPTY-372".
    await page.openCanCommandsTab();
    await page.checkUrl(page.page, new RegExp(`/profile/${page.emptyProfileId}/can-commands`));

    // Проверка 1.1: счётчик 0 равен количеству CAN-команд профиля.
    await page.checkCounterMatchesRows(data.emptyTabText, data.emptyCount, data.expected.empty);

    // Шаг 2: открыть вкладку INFO профиля "CAN-TWO-372".
    await page.openDraftProfileInfo(page.twoProfileId ?? 0);

    // Шаг 3: открыть вкладку "CAN COMMANDS (2)".
    await page.openCanCommandsTab();
    await page.checkUrl(page.page, new RegExp(`/profile/${page.twoProfileId}/can-commands`));

    // Проверка 3.1: счётчик 2 равен количеству строк CAN-команд.
    await page.checkText(page.activeProfileTab, data.twoTabText, data.expected.two);
    await page.checkElementCount(page.canCommandRows, data.twoCount, data.expected.two);
    for (const command of data.commands) {
      await page.checkVisibility(page.getCommandRow(command.name), data.expected.two);
    }
    const tabCount = await page.readCanTabCount();
    const rowCount =
      await test.step(`Прочитать количество строк [локатор=${page.canCommandRows}]`, () =>
        page.canCommandRows.count());
    await page.checkEqual(rowCount, tabCount, 'число во вкладке и строки таблицы', expectedResult);
  }
}
