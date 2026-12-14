import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_CAN_COMMANDS_TABLE as data } from '../testdata/ecuProfileCanCommandsTable.w5-1.js';
import { EcuProfilePublishFoldersPage } from './EcuProfilePublishFoldersPage.w5.js';

type CanCommandsTableFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanCommandsTableFixtures.w5.js').test>[2]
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
 * Вкладка "CAN COMMANDS (Y)" публичной копии ECU-профиля и её подготовка (AA-900370-001):
 * копия, публикация из корня DRAFT, две CAN-команды, возврат на вкладку INFO.
 */
export class EcuProfileCanCommandsTablePage extends EcuProfilePublishFoldersPage {
  private caseProfileId: number | undefined;

  private casePublished = false;

  /** Текущий этап Preconditions: попадает в текст ошибки, если подготовка не удалась. */
  preparationStage = 'вход';

  /**
   * Находит строки CAN-команд в таблице вкладки.
   * @returns Локатор строк таблицы.
   */
  get canCommandRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит заголовки столбцов таблицы вкладки.
   * @returns Локатор ячеек заголовка.
   */
  get canTableHeaderCells(): Locator {
    return this.page.locator('app-table-header-cell');
  }

  /**
   * Находит вкладку "INFO" профиля.
   * @returns Локатор ссылки вкладки.
   */
  get infoTab(): Locator {
    return this.page.locator('a.tab[href$="/info"]');
  }

  /**
   * Находит строку CAN-команды по точному имени.
   * @param name Имя CAN-команды.
   * @returns Локатор строки таблицы.
   */
  getCommandRow(name: string): Locator {
    return this.canCommandRows.filter({
      has: this.page.locator('.text-cell', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Начинает ждать ответ стенда на запрос с путём, начинающимся с префикса.
   * @param method HTTP-метод запроса.
   * @param prefix Начало пути запроса API.
   * @returns Функция, дожидающаяся ответа в отдельном шаге отчёта.
   */
  startPrefixResponseWait(method: string, prefix: string): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method &&
        new URL(response.url()).pathname.startsWith(prefix),
      { timeout: data.slowResponseTimeoutMs },
    );
    pending.catch(() => undefined);
    return () =>
      test.step(`Дождаться HTTP-ответа [метод=${method}, путь=${prefix}]`, () => pending);
  }

  /**
   * Читает число из названия активной вкладки "CAN COMMANDS (Y)".
   * @returns Число Y.
   */
  async readCanTabCount(): Promise<number> {
    await this.checkText(this.activeProfileTab, data.canTabText);
    return test.step(`Прочитать число вкладки [локатор=${this.activeProfileTab}]`, async () => {
      const text = await this.activeProfileTab.innerText();
      return Number(data.canTabText.exec(text)?.[1]);
    });
  }

  /**
   * Находит id профиля "AAT-REAL ECMTCM public" в корне Cal ID на PUBLIC по полному списку API.
   * @returns Id исходного профиля.
   */
  async findSourceProfileId(): Promise<number> {
    const profiles = await this.readFullProfileList('public');
    const source = profiles.find((profile) => profile.name === data.sourceProfileName);
    if (!source) {
      throw new Error(`Нет профиля ${data.sourceProfileName} среди ${profiles.length} профилей`);
    }
    return source.id;
  }

  /**
   * Читает полный список профилей корня Cal ID: таблица на стенде подгружает строки порциями.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @returns Профили корня Cal ID (id и имя).
   */
  async readFullProfileList(
    folder: 'public' | 'draft',
  ): Promise<Array<{ id: number; name: string }>> {
    const list = folder === 'public' ? data.api.publicList : data.api.draftList;
    const path = `${list}?${data.api.fullListQuery}`;
    return test.step(`Прочитать полный список профилей [путь=${path}]`, async () => {
      const response = await this.page.request.get(new URL(path, this.page.url()).href, {
        timeout: data.slowResponseTimeoutMs,
      });
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      const { profiles = [] } = (await response.json()) as {
        profiles?: Array<{ id: number; name: string }>;
      };
      return profiles;
    });
  }

  /**
   * Открывает вкладку INFO профиля в корне Cal ID и меню 3dot этой вкладки.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param profileId Id профиля.
   */
  async openInfoMenu(folder: 'public' | 'draft', profileId: number): Promise<void> {
    const root = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    await this.openRoute(`${root}/profile/${profileId}/info`);
    await this.checkText(this.activeProfileTab, data.infoTabText);
    await this.click(this.infoMenuButton);
  }

  /**
   * Копирует "AAT-REAL ECMTCM public" без открытия редактора и запоминает id копии.
   */
  async copyCaseProfile(): Promise<void> {
    // Корень Cal ID подгружает профили порциями: источник ищется по имени в полном списке API.
    const sourceId = await this.findSourceProfileId();
    this.preparationStage = 'копирование: INFO источника';
    await this.openRoute(`${data.routes.publicFolder}/profile/${sourceId}/info`);
    await this.checkText(this.activeProfileTab, data.infoTabText);
    this.preparationStage = 'копирование: меню 3dot';
    await this.click(this.infoMenuButton);
    await this.click(this.getMenuItem(data.copyOption));
    this.preparationStage = 'копирование: окно Copy';
    await this.fill(this.copyNameInput, data.profileName);
    await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    this.preparationStage = 'копирование: Create';
    const created = this.startStandResponseWait('POST', data.api.copyProfile);
    await this.click(this.getModalButton('app-modal-footer', 'Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'копирование профиля принято стендом');
    this.caseProfileId = ((await response.json()) as { id: number }).id;
    this.preparationStage = 'копирование: окно PROFILE CREATED';
    await this.checkTextContains(this.infoModalContent, data.profileCreatedTitle);
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitFor(this.infoModalContent, 'detached');
  }

  /**
   * Публикует копию из корневой папки Cal ID на вкладке DRAFT: 3dot → "Publish" → "Next" → "Publish".
   * Корень DRAFT забит папками и подгружает строки порциями, поэтому меню 3dot открывается на вкладке
   * INFO копии в корне DRAFT — у него те же опции, что у меню строки.
   */
  async publishCaseProfile(): Promise<void> {
    await this.openInfoMenu('draft', this.caseProfileId as number);
    await this.click(this.getMenuItem(data.publishOption));
    const stepTitle = this.publishStep.locator('app-modal-title .title');
    this.preparationStage = 'публикация: шаг 1';
    await this.checkText(stepTitle, data.publishStep1Title);
    await this.click(this.publishStep.locator('app-button').filter({ hasText: /^\s*Next\s*$/ }));
    this.preparationStage = 'публикация: шаг 2';
    await this.checkText(stepTitle, data.publishStep2Title);
    const publishPath = `/api/ECUProfile/${this.caseProfileId}/Publish`;
    const published = this.startStandResponseWait('POST', publishPath);
    await this.click(this.publishStep.locator('app-button').filter({ hasText: /^\s*Publish\s*$/ }));
    const response = await published();
    await this.checkEqual(response.ok(), true, 'публикация профиля принята стендом');
    this.casePublished = true;
    this.preparationStage = 'публикация: закрытие визарда';
    await this.waitFor(this.publishWizard, 'detached');
  }

  /**
   * Открывает вкладку INFO опубликованной копии в корневой папке Cal ID на вкладке PUBLIC.
   */
  async openPublicProfileInfo(): Promise<void> {
    await this.openRoute(`${data.routes.publicFolder}/profile/${this.caseProfileId}/info`);
    await this.checkUrl(
      this.page,
      new RegExp(`${data.routes.publicFolder}/profile/${this.caseProfileId}/info(\\?.*)?$`),
    );
    await this.checkText(this.activeProfileTab, data.infoTabText);
  }

  /**
   * Удаляет строку CAN-команды: 3dot → "Remove CAN command" → "Delete" в "Confirm removal".
   * @param row Строка команды.
   */
  async removeCommandRow(row: Locator): Promise<void> {
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.removeCommandOption));
    const removed = this.startPrefixResponseWait('DELETE', data.api.canCommands);
    await this.click(this.getModalButton('app-delete-modal', 'Delete'));
    const response = await removed();
    await this.checkEqual(response.ok(), true, 'удаление CAN-команды принято стендом');
  }

  /**
   * Удаляет CAN-команды, перенесённые в копию из исходного профиля.
   */
  async removeTransferredCommands(): Promise<void> {
    let count = await this.readCanTabCount();
    await this.checkElementCount(this.canCommandRows, count);
    while (count > 0) {
      await this.removeCommandRow(this.canCommandRows.first());
      count -= 1;
      await this.checkElementCount(this.canCommandRows, count);
    }
  }

  /**
   * Создаёт CAN-команду через "+ Add command": имя и описание, Line 1 (Arb id, byte 1), интервал None, "Save".
   * @param command Имя и описание команды кейса.
   */
  async createCommand(command: CaseCommand): Promise<void> {
    await this.click(this.addCommandButton);
    await this.checkText(this.activeStepTitle, formatExactText(data.addStep1Title));
    await this.fill(this.activeWizardStep.locator('input[name="name"]'), command.name);
    await this.fill(
      this.activeWizardStep.locator('textarea[name="description"]'),
      command.description,
    );
    await this.click(this.getStepButton('Next'));
    await this.checkText(this.activeStepTitle, formatExactText(data.addStep2Title));
    const columns = (
      await this.activeWizardStep.locator('.header-line .line-value-cell').allTextContents()
    ).map((text) => text.trim());
    await this.fill(this.getLineInput(columns.indexOf(data.line.arbIdColumn)), data.line.arbId);
    await this.fill(this.getLineInput(columns.indexOf(data.line.byte1Column)), data.line.byte1);
    await this.click(this.getStepButton('Next'));
    await this.checkText(this.activeStepTitle, formatExactText(data.addStep3Title));
    const savePath = `${data.api.canCommands}${this.caseProfileId}`;
    const saved = this.startStandResponseWait('POST', savePath);
    await this.click(this.getStepButton('Save'));
    const response = await saved();
    await this.checkEqual(response.ok(), true, 'создание CAN-команды принято стендом');
    await this.waitFor(this.commandWizard, 'detached');
    await this.checkVisibility(this.getCommandRow(command.name));
  }

  /**
   * Выполняет Preconditions: вход, своя публичная копия с двумя CAN-командами, стартовая вкладка INFO.
   */
  async prepareCanCommandsTableCase(): Promise<void> {
    await this.logIn();
    this.preparationStage = 'удаление старых копий';
    await this.deleteOwnProfiles('public');
    await this.deleteOwnProfiles('draft');
    this.preparationStage = 'копирование';
    await this.copyCaseProfile();
    this.preparationStage = 'публикация';
    await this.publishCaseProfile();
    this.preparationStage = 'открытие профиля на PUBLIC';
    await this.openPublicProfileInfo();
    this.preparationStage = 'открытие вкладки CAN';
    await this.click(this.canCommandsTab);
    await this.confirmDisclaimerIfShown();
    this.preparationStage = 'удаление перенесённых команд';
    await this.removeTransferredCommands();
    for (const command of data.commands) {
      this.preparationStage = `создание команды ${command.name}`;
      await this.createCommand(command);
    }
    this.preparationStage = 'возврат на INFO';
    await this.click(this.infoTab);
    await this.checkText(this.activeProfileTab, data.infoTabText);
  }

  /**
   * Cleanup: удаляет CAN-команды кейса на вкладке CAN-команд копии.
   */
  async removeCaseCommands(): Promise<void> {
    if (this.caseProfileId === undefined) return;
    const folder = this.casePublished ? 'public' : 'draft';
    const route = `/wp/ecuProfile/list/${folder}/${data.calId}/profile/${this.caseProfileId}/can-commands`;
    if (!this.page.url().endsWith(route)) {
      await this.openRoute(route);
      await this.confirmDisclaimerIfShown();
    }
    await this.checkElementCount(this.canCommandRows, await this.readCanTabCount());
    for (const command of data.commands) {
      const row = this.getCommandRow(command.name);
      if (!(await row.count())) continue;
      await this.removeCommandRow(row);
      await this.waitFor(row, 'detached');
    }
  }

  /**
   * Удаляет копии кейса этого прогона из корня Cal ID: меню 3dot вкладки INFO → "Delete" → "Delete".
   * Корень Cal ID подгружает строки порциями, поэтому копии ищутся по имени в полном списке API.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   */
  async deleteOwnProfiles(folder: 'public' | 'draft'): Promise<void> {
    const profiles = await this.readFullProfileList(folder);
    const own = profiles.filter((profile) => profile.name === data.profileName);
    for (const profile of own) {
      await this.openInfoMenu(folder, profile.id);
      await this.click(this.getMenuItem(data.deleteOption));
      const deleted = this.startPrefixResponseWait('DELETE', data.api.root);
      await this.click(this.getModalButton('app-delete-ecu-item-modal', 'Delete'));
      const response = await deleted();
      await this.checkEqual(response.ok(), true, 'удаление копии профиля принято стендом');
      // После удаления с INFO приложение уходит из профиля в корень Cal ID.
      await this.checkUrl(this.page, new RegExp(`/list/(public|draft)/${data.calId}(\\?.*)?$`));
    }
    const left = await this.readFullProfileList(folder);
    const leftCount = left.filter((profile) => profile.name === data.profileName).length;
    await this.checkEqual(leftCount, 0, 'копий кейса в корне Cal ID после удаления');
  }

  /**
   * Сценарий AA-900370-001: открыть вкладку "CAN COMMANDS (2)" со вкладки INFO и проверить таблицу.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCanCommandsTable({
    canCommandsTablePage: page,
    expectedResult,
  }: CanCommandsTableFixtures): Promise<void> {
    // Шаг 1: открыть вкладку "CAN COMMANDS (2)".
    await page.click(page.canCommandsTab);
    await page.confirmDisclaimerIfShown();

    // Проверка 1.1: открыта вкладка CAN-команд выбранного профиля.
    await page.checkText(page.activeProfileTab, data.caseCanTabText, data.expected.tabOpened);
    await page.checkUrl(
      page.page,
      new RegExp(`/profile/${page.caseProfileId}/can-commands(\\?.*)?$`),
      {},
      data.expected.tabOpened,
    );

    // Проверка 1.2: таблица из двух команд со столбцами "Command Name" и "Description".
    await page.checkElementCount(page.canCommandRows, data.commands.length, data.expected.table);
    const columns =
      await test.step(`Прочитать заголовки столбцов [локатор=${page.canTableHeaderCells}]`, async () =>
        (await page.canTableHeaderCells.allTextContents())
          .map((text) => text.trim().toLowerCase())
          .filter(Boolean));
    await page.checkDeepEqual(columns, data.columns, 'столбцы таблицы', data.expected.table);
    for (const command of data.commands) {
      const cells = page.getCommandRow(command.name).locator('.text-cell');
      await page.checkText(cells.nth(0), formatExactText(command.name), data.expected.table);
      await page.checkText(cells.nth(1), formatExactText(command.description), data.expected.table);
    }

    // Проверка 1.3: число в названии вкладки равно количеству строк таблицы.
    const tabCount = await page.readCanTabCount();
    const rowCount =
      await test.step(`Прочитать количество строк [локатор=${page.canCommandRows}]`, () =>
        page.canCommandRows.count());
    await page.checkEqual(rowCount, tabCount, 'число во вкладке и строки таблицы', expectedResult);
  }
}
