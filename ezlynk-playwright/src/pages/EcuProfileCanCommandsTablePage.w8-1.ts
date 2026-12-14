import { test, type Locator, type Request, type Response } from '@playwright/test';
import { ECU_PROFILE_CAN_COMMANDS_TABLE as data } from '../testdata/ecuProfileCanCommandsTable.w8-1.js';
import { EcuProfileCanCommandBasePage } from './EcuProfileCanCommandBasePage.js';

type CanCommandsTableFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCanCommandsTableFixtures.w8-1.js').test>[2]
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
export class EcuProfileCanCommandsTablePage extends EcuProfileCanCommandBasePage {
  private caseProfileId: number | undefined;

  private casePublished = false;

  /** Текущий этап Preconditions: попадает в текст ошибки, если подготовка не удалась. */
  preparationStage = 'вход';

  /**
   * Находит кнопку 3dot панели действий вкладки INFO профиля.
   * @returns Локатор кнопки меню.
   */
  get infoMenuButton(): Locator {
    return this.page.locator(
      'app-panel-action-bar-item app-ecu-profile-context-menu .dropdown-icon',
    );
  }

  /**
   * Находит визард публикации.
   * @returns Локатор компонента визарда.
   */
  get publishWizard(): Locator {
    return this.page.locator('app-move-to-public-modal');
  }

  /**
   * Находит видимый шаг визарда публикации.
   * @returns Локатор активного шага.
   */
  get publishStep(): Locator {
    return this.publishWizard.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Начинает ждать ответ стенда на запрос, который отправит приложение; копирование, публикация и
   * удаление бывают дольше тайм-аута метода.
   * @param method HTTP-метод запроса.
   * @param path Путь запроса API.
   * @returns Функция, дожидающаяся ответа в отдельном шаге отчёта.
   */
  startStandResponseWait(method: string, path: string): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        response.request().method() === method && new URL(response.url()).pathname === path,
      { timeout: data.slowResponseTimeoutMs },
    );
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа [метод=${method}, путь=${path}]`, () => pending);
  }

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
   * Открывает корень Cal ID на PUBLIC у строки "AAT-REAL ECMTCM public" (сортировка по имени по
   * убыванию, догрузка порций прокруткой) и возвращает её локатор.
   * @returns Локатор строки исходного профиля.
   */
  async openSourceProfileRow(): Promise<Locator> {
    const row = this.getProfileRow(data.sourceProfileName);
    await this.openFolderAtRow('public', row);
    if ((await row.count()) === 0) {
      throw new Error(`Нет профиля ${data.sourceProfileName} в PUBLIC ${data.calId}`);
    }
    return row.first();
  }

  /**
   * Находит id профиля "AAT-REAL ECMTCM public" в корне Cal ID на PUBLIC по test-id его строки.
   * @returns Id исходного профиля.
   */
  async findSourceProfileId(): Promise<number> {
    return this.readRowProfileId(await this.openSourceProfileRow());
  }

  /**
   * Читает id профиля из test-id его строки в списке папки.
   * @param row Строка профиля.
   * @returns Id профиля.
   */
  async readRowProfileId(row: Locator): Promise<number> {
    const testId = await this.getAttribute(row, 'test-id', { required: true });
    const id = Number(testId.replace(data.profileRowTestIdPrefix, ''));
    if (!Number.isInteger(id) || id <= 0) throw new Error(`Неожиданный test-id: ${testId}`);
    return id;
  }

  /**
   * Сразу подключает ожидание исхода запроса, который отправит приложение: ответа стенда или обрыва
   * соединения. Под нагрузкой шлюз стенда рвёт запрос без ответа, а операция на стенде доходит до конца.
   * @param method HTTP-метод запроса.
   * @param path Путь запроса.
   * @returns Функция ожидания: ответ стенда или undefined, если соединение оборвалось без ответа.
   */
  startRequestOutcomeWait(method: string, path: string): () => Promise<Response | undefined> {
    /**
     * Проверяет, что запрос — ожидаемый запрос по методу и пути.
     * @param request Запрос страницы.
     * @returns true для ожидаемого запроса.
     */
    const isExpectedRequest = (request: Request) =>
      request.method() === method && new URL(request.url()).pathname === path;
    /**
     * Проверяет, что ответ пришёл на ожидаемый запрос.
     * @param response Ответ страницы.
     * @returns true для ответа на ожидаемый запрос.
     */
    const isExpectedResponse = (response: Response) => isExpectedRequest(response.request());
    const timeout = data.slowResponseTimeoutMs;
    const answered = this.page.waitForResponse(isExpectedResponse, { timeout });
    const dropped = this.page
      .waitForEvent('requestfailed', { predicate: isExpectedRequest, timeout })
      .then(() => undefined);
    answered.catch(() => undefined);
    dropped.catch(() => undefined);
    const outcome = Promise.race([answered, dropped]);
    outcome.catch(() => undefined);
    return () =>
      test.step(`Дождаться исхода запроса [метод=${method}, путь=${path}]`, () => outcome);
  }

  /**
   * Находит копию кейса этого прогона в корне Cal ID на DRAFT по имени с меткой прогона: нужно,
   * когда шлюз оборвал запрос копирования, а копия на стенде всё же создана.
   * @returns Id копии.
   */
  async findCaseCopyInDraft(): Promise<number> {
    const row = this.getProfileRow(data.profileName);
    for (let attempt = 1; attempt <= data.copyLookupAttempts; attempt += 1) {
      await this.openFolderAtRow('draft', row);
      if ((await row.count()) > 0) return this.readRowProfileId(row.first());
    }
    throw new Error(`Нет копии ${data.profileName} в DRAFT ${data.calId} после обрыва копирования`);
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
    // Корень Cal ID подгружает профили порциями: строка источника догружается прокруткой.
    this.preparationStage = 'копирование: строка источника на PUBLIC';
    const sourceRow = await this.openSourceProfileRow();
    this.preparationStage = 'копирование: меню 3dot';
    await this.hover(sourceRow);
    await this.click(sourceRow.locator('app-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.copyOption));
    this.preparationStage = 'копирование: окно Copy';
    await this.fill(this.copyNameInput, data.profileName);
    await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    this.preparationStage = 'копирование: Create';
    const created = this.startRequestOutcomeWait('POST', data.api.copyProfile);
    await this.click(this.getModalButton('app-modal-footer', 'Create'));
    const response = await created();
    if (response?.ok()) {
      this.caseProfileId = ((await response.json()) as { id: number }).id;
      this.preparationStage = 'копирование: окно PROFILE CREATED';
      await this.checkTextContains(this.infoModalContent, data.profileCreatedTitle);
      await this.click(this.getModalButton('app-info-modal', 'OK'));
      await this.waitFor(this.infoModalContent, 'detached');
      return;
    }
    // Шлюз оборвал запрос: приложение показывает "REQUEST NOT COMPLETED", копия создаётся в DRAFT.
    this.preparationStage = 'копирование: окно REQUEST NOT COMPLETED';
    await this.checkTextContains(this.infoModalContent, data.requestNotCompletedTitle);
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitFor(this.infoModalContent, 'detached');
    const cancel = this.getModalButton('app-modal-footer', 'Cancel');
    if (await cancel.isVisible()) await this.click(cancel);
    this.preparationStage = 'копирование: поиск копии на DRAFT';
    this.caseProfileId = await this.findCaseCopyInDraft();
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
   * Cleanup: удаляет копию кейса, созданную этим прогоном, по её id через вкладку INFO
   * (3dot → "Delete" → "Delete"); копия ищется на PUBLIC и DRAFT.
   */
  async deleteCaseProfile(): Promise<void> {
    if (this.caseProfileId === undefined || this.page.isClosed()) return;
    await this.deleteOwnProfileById(this.caseProfileId);
    this.caseProfileId = undefined;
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
