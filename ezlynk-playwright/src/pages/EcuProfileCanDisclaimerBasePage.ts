import { expect, test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_CAN_COMMAND as command } from '../testdata/ecuProfileCanCommand.w5.js';
import { ECU_PROFILE_CAN_COMMANDS_TABLE as data } from '../testdata/ecuProfileCanCommandsTable.w5-2.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w5-1.js';

/** Прокрутка колёсиком над последней строкой ленивого списка. */
const LAZY_WHEEL_PX = 2000;
/** Сколько порций списка догружать прокруткой в поисках строки. */
const MAX_LIST_PORTIONS = 10;
/** Сколько ждать новой порции строк после прокрутки. */
const LIST_PORTION_TIMEOUT_MS = 12000;
/** Сколько раз прокручивать список, если следующая порция не пришла. */
const LIST_SCROLL_ATTEMPTS = 3;
/** Сколько раз открывать папку заново, если строка не догрузилась. */
const FOLDER_OPEN_ATTEMPTS = 2;
/** Сколько ждать загрузки приложения и его ответов. */
const APP_LOAD_TIMEOUT_MS = 120000;
/** Начало test-id строки профиля в списке папки. */
const PROFILE_ROW_TEST_ID_PREFIX = 'ecu_profile_id_';

type CaseCommand = { name: string; description: string };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Общая часть кейсов окна "Disclaimer" вкладки CAN-команд (AA-900373…377): локаторы профиля и
 * визарда CAN-команды, копия исходного профиля, команды кейса и уборка своего профиля по id.
 * Работает только через UI: строка исходного профиля ищется прокруткой списка с догрузкой порций.
 */
export class EcuProfileCanDisclaimerBasePage extends EcuProfileBinaryDownloadPage {
  /** Текущий этап Preconditions: попадает в текст ошибки, если подготовка не удалась. */
  preparationStage = 'вход';

  /**
   * Находит строку профиля в списке папки Cal ID по точному имени.
   * @param name Имя ECU-профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRow(name: string): Locator {
    return this.page.locator('app-table-body-row').filter({
      has: this.page.locator('.profile-name-link', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит пункт открытого контекстного меню по тексту.
   * @param text Текст пункта меню.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит поле "ECU Profile name" окна Copy.
   * @returns Локатор поля.
   */
  get copyNameInput(): Locator {
    return this.page.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит чекбокс "Open in editor" окна копирования.
   * @returns Локатор чекбокса.
   */
  get openInEditorCheckbox(): Locator {
    return this.page.locator('app-check-box.open-in-editor');
  }

  /**
   * Находит кнопку модального окна по точному тексту.
   * @param host Селектор компонента модального окна.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getModalButton(host: string, text: string): Locator {
    return this.page.locator(`${host} app-button`).filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит содержимое окна "PROFILE CREATED".
   * @returns Локатор содержимого информационного окна.
   */
  get infoModalContent(): Locator {
    return this.page.locator('app-info-modal .app-modal__content');
  }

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
   * Находит активную вкладку профиля.
   * @returns Локатор активной вкладки.
   */
  get activeProfileTab(): Locator {
    return this.page.locator('a.tab.active');
  }

  /**
   * Находит вкладку "INFO" профиля.
   * @returns Локатор ссылки вкладки.
   */
  get infoTab(): Locator {
    return this.page.locator('a.tab[href$="/info"]');
  }

  /**
   * Находит вкладку "CAN COMMANDS" профиля.
   * @returns Локатор ссылки вкладки.
   */
  get canCommandsTab(): Locator {
    return this.page.locator('a.tab[href$="/can-commands"]');
  }

  /**
   * Находит кнопку "Accept" окна "Disclaimer" вкладки CAN-команд.
   * @returns Локатор кнопки Accept.
   */
  get disclaimerAcceptButton(): Locator {
    return this.getModalButton('app-disclaimer-modal', 'Accept');
  }

  /**
   * Находит кнопку "+ Add command".
   * @returns Локатор кнопки добавления CAN-команды.
   */
  get addCommandButton(): Locator {
    return this.page.locator('app-button-icon.add-command-button');
  }

  /**
   * Находит визард создания CAN-команды.
   * @returns Локатор компонента визарда.
   */
  get commandWizard(): Locator {
    return this.page.locator('app-add-command-modal');
  }

  /**
   * Находит видимый шаг визарда.
   * @returns Локатор активного шага.
   */
  get activeWizardStep(): Locator {
    return this.commandWizard.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок видимого шага визарда.
   * @returns Локатор заголовка шага.
   */
  get activeStepTitle(): Locator {
    return this.activeWizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку видимого шага визарда по тексту.
   * @param text Текст кнопки ("Next", "Save").
   * @returns Локатор кнопки шага.
   */
  getStepButton(text: string): Locator {
    return this.activeWizardStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит поле ячейки строки "Line 1" на шаге "2. Add command".
   * @param column Порядковый номер колонки значения (0 — Arb id).
   * @returns Локатор поля ввода ячейки.
   */
  getLineInput(column: number): Locator {
    return this.activeWizardStep
      .locator('.line')
      .filter({
        has: this.page.locator('.line-number-cell', {
          hasText: formatExactText(command.command.lineNumber),
        }),
      })
      .locator('.line-value-cell app-hex-input input')
      .nth(column);
  }

  /**
   * Находит строки CAN-команд в таблице вкладки.
   * @returns Локатор строк таблицы.
   */
  get canCommandRows(): Locator {
    return this.page.locator('app-table-body-row');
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
   * Начинает ждать ответ стенда на запрос приложения до действия: копирование и удаление бывают дольше
   * тайм-аута метода.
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
   * Начинает ждать ответ стенда на запрос приложения с путём, начинающимся с префикса.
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
   * Догружает порции списка папки прокруткой колёсиком над последней строкой, как пользователь,
   * пока строка не появится: записи других прогонов могут вытеснить её из первой порции.
   * @param locator Строка списка или элемент внутри неё.
   */
  async scrollToListRow(locator: Locator): Promise<void> {
    const rows = this.page.locator('app-table-body-row');
    const rendered = rows.first().waitFor({ timeout: APP_LOAD_TIMEOUT_MS });
    const settled = rendered.catch(() => undefined);
    await test.step(`Дождаться строк списка [тайм-аут=${APP_LOAD_TIMEOUT_MS}]`, () => settled);
    for (let portion = 0; portion < MAX_LIST_PORTIONS; portion += 1) {
      if ((await locator.count()) > 0) return;
      const shown = await rows.count();
      if (shown === 0) return;
      let grown = false;
      for (let attempt = 1; attempt <= LIST_SCROLL_ATTEMPTS && !grown; attempt += 1) {
        await this.hover(rows.last());
        await test.step(`Прокрутить список [строк=${shown}, попытка=${attempt}]`, () =>
          this.page.mouse.wheel(0, LAZY_WHEEL_PX));
        const grew = expect(rows).not.toHaveCount(shown, { timeout: LIST_PORTION_TIMEOUT_MS });
        grown = await grew.then(() => true).catch(() => false);
      }
      if (!grown) return;
    }
  }

  /**
   * Открывает папку Cal ID с сортировкой по имени по убыванию и догружает порции до строки профиля:
   * засеянные "AAT-REAL …" по убыванию стоят сразу за папками. Если строка не догрузилась, папка
   * открывается заново.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param row Строка профиля.
   */
  async openFolderAtRow(folder: 'public' | 'draft', row: Locator): Promise<void> {
    const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    for (let attempt = 1; attempt <= FOLDER_OPEN_ATTEMPTS; attempt += 1) {
      await this.openRoute(`${route}?sortBy=name&sortDir=desc`);
      await this.scrollToListRow(row);
      if ((await row.count()) > 0) return;
    }
  }

  /**
   * Находит строку "AAT-REAL ECMTCM public" в корне Cal ID на PUBLIC и читает id из test-id строки.
   * @returns Id исходного профиля.
   */
  async findSourceProfileId(): Promise<number> {
    const row = this.getProfileRow(data.sourceProfileName);
    await this.openFolderAtRow('public', row);
    if ((await row.count()) === 0) {
      throw new Error(`Нет профиля ${data.sourceProfileName} в PUBLIC ${data.calId}`);
    }
    const testId = await this.getAttribute(row.first(), 'test-id', { required: true });
    const id = Number(testId.replace(PROFILE_ROW_TEST_ID_PREFIX, ''));
    if (!Number.isInteger(id) || id <= 0) throw new Error(`Неожиданный test-id: ${testId}`);
    return id;
  }

  /**
   * Копирует "AAT-REAL ECMTCM public" с вкладки INFO без открытия редактора.
   * @param sourceId Id исходного профиля.
   * @param name Имя копии с меткой прогона.
   * @returns Id созданной копии из ответа стенда на "Create".
   */
  async copySourceAs(sourceId: number, name: string): Promise<number> {
    await this.openRoute(`${data.routes.publicFolder}/profile/${sourceId}/info`);
    await this.checkText(this.activeProfileTab, data.infoTabText);
    await this.click(this.infoMenuButton);
    await this.click(this.getMenuItem(data.copyOption));
    await this.fill(this.copyNameInput, name);
    await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const created = this.startStandResponseWait('POST', data.api.copyProfile);
    await this.click(this.getModalButton('app-modal-footer', 'Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'копирование профиля принято стендом');
    const { id } = (await response.json()) as { id: number };
    await this.checkTextContains(this.infoModalContent, data.profileCreatedTitle);
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitFor(this.infoModalContent, 'detached');
    return id;
  }

  /**
   * Открывает вкладку INFO собственного профиля; на стенде копия лежит в корне Cal ID на DRAFT.
   * @param profileId Id профиля.
   */
  async openDraftProfileInfo(profileId: number): Promise<void> {
    await this.openRoute(`${data.routes.draftFolder}/profile/${profileId}/info`);
    await this.checkUrl(this.page, new RegExp(`/profile/${profileId}/info(\\?.*)?$`));
    await this.checkText(this.activeProfileTab, data.infoTabText);
  }

  /**
   * Принимает окно "Disclaimer", если оно появилось перед вкладкой CAN-команд.
   */
  async confirmDisclaimerIfShown(): Promise<void> {
    await this.waitFor(this.disclaimerAcceptButton.or(this.addCommandButton));
    if (await this.disclaimerAcceptButton.isVisible()) {
      await this.click(this.disclaimerAcceptButton);
      await this.waitFor(this.addCommandButton);
    }
    await this.checkUrl(this.page, /\/can-commands/);
  }

  /**
   * Открывает вкладку CAN-команд и принимает "Disclaimer", если он появился.
   */
  async openCanCommandsTab(): Promise<void> {
    await this.click(this.canCommandsTab);
    await this.confirmDisclaimerIfShown();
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
   * Удаляет CAN-команды, перенесённые в свою копию из исходного профиля.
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
   * @param caseCommand Имя и описание команды кейса.
   */
  async createCaseCommand(caseCommand: CaseCommand): Promise<void> {
    await this.click(this.addCommandButton);
    await this.checkText(this.activeStepTitle, formatExactText(data.addStep1Title));
    await this.fill(this.activeWizardStep.locator('input[name="name"]'), caseCommand.name);
    await this.fill(
      this.activeWizardStep.locator('textarea[name="description"]'),
      caseCommand.description,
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
    const saved = this.startPrefixResponseWait('POST', data.api.canCommands);
    await this.click(this.getStepButton('Save'));
    const response = await saved();
    await this.checkEqual(response.ok(), true, 'создание CAN-команды принято стендом');
    await this.waitFor(this.commandWizard, 'detached');
    await this.checkVisibility(this.getCommandRow(caseCommand.name));
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete". Профиль ищется на
   * вкладках PUBLIC и DRAFT папки Cal ID; если его нет ни там, ни там, ничего не делает.
   * @param id Идентификатор профиля, созданного этим прогоном.
   */
  async deleteOwnProfileById(id: number): Promise<void> {
    const menuButton = this.infoMenuButton.first();
    for (const route of [data.routes.publicFolder, data.routes.draftFolder]) {
      const path = `${route}/profile/${id}/info`;
      await this.openRoute(path);
      const timeout = APP_LOAD_TIMEOUT_MS;
      const shown = menuButton.waitFor({ timeout }).then(() => true);
      const missing = this.page.waitForURL(/\/wp\/notFound/, { timeout }).then(() => false);
      shown.catch(() => undefined);
      missing.catch(() => undefined);
      const found = Promise.race([shown, missing]).catch(() => false);
      const isFound = await test.step(`Дождаться INFO профиля [путь=${path}]`, () => found);
      if (!isFound) continue;
      await this.click(menuButton);
      await this.click(this.getMenuItem(data.deleteOption));
      const deleted = this.startStandResponseWait('DELETE', data.api.deleteItems);
      await this.click(this.getModalButton('app-delete-ecu-item-modal', 'Delete'));
      const response = await deleted();
      await this.checkEqual(response.ok(), true, `удаление профиля ${id} принято стендом`);
      return;
    }
  }

  /**
   * Cleanup: удаляет свою копию кейса по id; если копия не создана, ничего не делает.
   * @param profileId Id копии этого прогона.
   */
  async deleteCaseProfile(profileId: number | undefined): Promise<void> {
    if (profileId === undefined) return;
    await this.deleteOwnProfileById(profileId);
  }
}
