import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_CAN_COMMAND_PAGE_OPEN as data } from '../testdata/ecuProfileCanCommandPageOpen.w8.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE as table } from '../testdata/ecuProfileCanCommandsTable.w8-1.js';
import { EcuProfileCanCommandSavePage } from './EcuProfileCanCommandSavePage.w8.js';

type CanCommandPageOpenFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanCommandPageOpenFixtures.w8.js').test>[2]
>[0];

/**
 * Страница CAN-команды (AA-900397-001): подготовка копии "AA-900397 CAN" с единственной командой
 * "AA-900397 cmd", переход по названию команды и уборка команды и копии.
 */
export class EcuProfileCanCommandPageOpenPage extends EcuProfileCanCommandSavePage {
  /** Id копии "AA-900397 CAN" этого прогона. */
  pageOpenProfileId: number | undefined;

  /** Id команды "AA-900397 cmd" из ответа стенда на сохранение. */
  pageOpenCommandId: number | undefined;

  /**
   * Находит компонент страницы CAN-команды.
   * @returns Локатор страницы команды.
   */
  get commandPage(): Locator {
    return this.page.locator('app-can-command');
  }

  /**
   * Находит последний элемент хлебных крошек.
   * @returns Локатор последней крошки.
   */
  get lastCrumb(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item-last .item-title');
  }

  /**
   * Находит блоки первого (основного) блока страницы команды.
   * @returns Локатор панелей основного блока.
   */
  get mainBlockPanels(): Locator {
    return this.commandPage.locator('app-panel.main-block > app-panel');
  }

  /**
   * Находит панель основного блока по заголовку.
   * @param title Заголовок панели.
   * @returns Локатор панели.
   */
  findMainBlockPanel(title: RegExp): Locator {
    return this.mainBlockPanels.filter({
      has: this.page.locator('app-panel-header .title', { hasText: title }),
    });
  }

  /**
   * Находит заголовок панели.
   * @param panel Локатор панели.
   * @returns Локатор заголовка.
   */
  findPanelTitle(panel: Locator): Locator {
    return panel.locator('app-panel-header .title');
  }

  /**
   * Находит отображаемое значение текстового поля панели.
   * @param panel Локатор панели.
   * @returns Локатор текста значения.
   */
  findPanelTextValue(panel: Locator): Locator {
    return panel.locator('app-textarea p.textarea__content__field__field-item_text_preview');
  }

  /**
   * Находит значение "REPEAT RATE".
   * @returns Локатор значения интервала.
   */
  get repeatRateValue(): Locator {
    return this.findMainBlockPanel(data.blockTitles.repeatRate).locator('.repeat-rate');
  }

  /**
   * Находит второй блок "COMMAND LINES".
   * @returns Локатор панели строк команды.
   */
  get commandLinesPanel(): Locator {
    return this.commandPage.locator('app-panel.command-lines-panel');
  }

  /**
   * Находит строки списка блока "COMMAND LINES".
   * @returns Локатор строк.
   */
  get commandLineItems(): Locator {
    return this.commandLinesPanel.locator('app-list-item');
  }

  /**
   * Находит ссылку названия команды в столбце "Command Name".
   * @returns Локатор названия команды.
   */
  get commandNameCell(): Locator {
    return this.getCommandRow(data.commandName).locator('.main-column .text-cell');
  }

  /**
   * Выполняет Preconditions: вход, копия "AA-900397 CAN" без CAN-команд, команда "AA-900397 cmd"
   * (DESCRIPTION, Line 1: Arb id "7E0", byte 1 "01", интервал "None", "Save"), вкладка "CAN COMMANDS (1)".
   */
  async prepareCanCommandPageOpenCase(): Promise<void> {
    await this.logIn();
    this.preparationStage = 'поиск исходного профиля';
    const sourceId = await this.findSourceProfileId();
    this.preparationStage = 'копирование';
    this.pageOpenProfileId = await this.copySourceAs(sourceId, data.profileName);
    this.preparationStage = 'открытие вкладки CAN на DRAFT';
    await this.openDraftProfileInfo(this.pageOpenProfileId);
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
    const firstNextAt = await this.clickNext();
    this.preparationStage = 'шаг "2. Add command" со строкой "Line 1"';
    await this.checkText(this.activeStepTitle, data.step2Title);
    const arbIdInput = await this.findValueInput(data.line.arbIdColumn);
    await this.fill(arbIdInput, data.line.arbId);
    await this.checkValue(arbIdInput, data.line.arbId);
    const byte1Input = await this.findValueInput(data.line.byte1Column);
    await this.fill(byte1Input, data.line.byte1);
    await this.checkValue(byte1Input, data.line.byte1);
    await this.waitForButtonClickDelay(firstNextAt);
    const secondNextAt = await this.clickNext();
    this.preparationStage = 'шаг "3. Select repeat rate" и Save';
    await this.checkText(this.activeStepTitle, data.step3Title);
    await this.waitForButtonClickDelay(secondNextAt);
    const saved = this.startPrefixResponseWait(
      'POST',
      `${table.api.canCommands}${this.pageOpenProfileId}`,
    );
    await this.click(this.getStepButton(data.saveButton));
    const response = await saved();
    await this.checkEqual(response.ok(), true, 'создание CAN-команды принято стендом');
    this.pageOpenCommandId = ((await response.json()) as { id: number }).id;
    await this.checkElementCount(this.commandWizard, 0);
    this.preparationStage = 'стартовая вкладка "CAN COMMANDS (1)"';
    await this.checkText(this.activeProfileTab, data.canTabText);
    await this.checkElementCount(this.getCommandRow(data.commandName), 1);
  }

  /**
   * Cleanup: удаляет команду "AA-900397 cmd" копии через 3dot → "Remove CAN command" → "Delete", если она есть.
   */
  async removePageOpenCommand(): Promise<void> {
    if (this.pageOpenProfileId === undefined) return;
    if (!/\/can-commands(\?.*)?$/.test(this.page.url())) {
      await this.openDraftProfileInfo(this.pageOpenProfileId);
      await this.openCanCommandsTab();
    }
    await this.checkElementCount(this.canCommandRows, await this.readCanTabCount());
    const row = this.getCommandRow(data.commandName);
    if (!(await row.count())) return;
    await this.removeCommandRow(row);
    await this.waitFor(row, 'detached');
  }

  /**
   * Читает коды строк блока "COMMAND LINES".
   * @returns Коды строк сверху вниз.
   */
  async readCommandLineCodes(): Promise<string[]> {
    const codes = this.commandLineItems.locator('app-pair-content.code');
    return test.step(`Прочитать коды строк команды [локатор=${codes}]`, async () =>
      (await codes.allTextContents()).map((text) => text.trim()));
  }

  /**
   * Сценарий AA-900397-001: клик по названию "AA-900397 cmd" открывает страницу команды с блоком
   * COMMAND NAME / REPEAT RATE / DESCRIPTION и блоком COMMAND LINES со строкой команды.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanCommandPageOpen({
    canCommandPageOpenPage: page,
    expectedResult,
  }: CanCommandPageOpenFixtures): Promise<void> {
    // Шаг 1: нажать "AA-900397 cmd" в столбце "Command Name".
    await page.click(page.commandNameCell);

    // Проверка 1.1: открыта страница CAN-команды "AA-900397 cmd".
    await page.checkUrl(
      page.page,
      new RegExp(
        `/profile/${page.pageOpenProfileId}/can-commands/${page.pageOpenCommandId}(\\?.*)?$`,
      ),
      {},
      data.expected.pageOpened,
    );
    await page.checkVisibility(page.commandPage, data.expected.pageOpened);
    await page.checkText(
      page.lastCrumb,
      new RegExp(`^\\s*${data.commandName}\\s*$`),
      data.expected.pageOpened,
    );

    // Проверка 1.2: первый блок — COMMAND NAME, REPEAT RATE, DESCRIPTION с данными команды.
    const namePanel = page.findMainBlockPanel(data.blockTitles.commandName);
    const ratePanel = page.findMainBlockPanel(data.blockTitles.repeatRate);
    const descriptionPanel = page.findMainBlockPanel(data.blockTitles.description);
    await page.checkVisibility(
      [namePanel, ratePanel, descriptionPanel].map((panel) => page.findPanelTitle(panel)),
      data.expected.mainBlock,
    );
    await page.checkText(
      page.findPanelTextValue(namePanel),
      new RegExp(`^\\s*${data.commandName}\\s*$`),
      data.expected.mainBlock,
    );
    await page.checkText(
      page.repeatRateValue,
      new RegExp(`^\\s*${data.repeatRate}\\s*$`),
      data.expected.mainBlock,
    );
    await page.checkText(
      page.findPanelTextValue(descriptionPanel),
      new RegExp(`^\\s*${data.commandDescription}\\s*$`),
      data.expected.mainBlock,
    );

    // Проверка 1.3: второй блок "COMMAND LINES" со списком строк команды.
    await page.checkText(
      page.findPanelTitle(page.commandLinesPanel),
      data.blockTitles.commandLines,
      data.expected.commandLines,
    );
    await page.checkElementCount(page.commandLineItems, 1, data.expected.commandLines);
    const codes = await page.readCommandLineCodes();
    await page.checkDeepEqual(codes, [data.lineCode], 'строки команды', expectedResult);
  }
}
