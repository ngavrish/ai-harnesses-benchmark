import { test, type Locator, type Page, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { DEFAULT_CONFIG_MAPS as data } from '../testdata/defaultConfigMaps.js';
import type { ConfigModule } from '../testdata/switchCustomConfig.js';
import { SwitchCustomConfigPage } from './SwitchCustomConfigPage.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

/** Ожидание глобального спиннера после переключения конфигураций до повторного открытия папки. */
const SPINNER_SETTLE_TIMEOUT_MS = 30000;

type DefaultConfigMapsFixtures = Parameters<
  Parameters<typeof import('../testdata/defaultConfigMapsFixtures.js').test>[2]
>[0];

/** Наибольшее число подгрузок списка DRAFT при поиске строки профиля кейса. */
const MAX_LIST_SCROLLS = 10;

/**
 * Список "ECU Profiles" (DRAFT, Cal ID F_SUPERDUTY_1112_67LCA) техника A: меню 3dot строки профиля кейса,
 * окно "Switch configuration" и ECU Editor кейса AA-900706-001. Профиль кейса — черновая копия
 * "AAT-REAL AA-900675 copy" с меткой прогона; Cleanup удаляет её.
 */
export class DefaultConfigMapsPage extends SwitchCustomConfigPage {
  /** Идентификатор профиля кейса. */
  private caseProfileId: number | undefined;
  /** Вкладка ECU Editor, открытая на шаге 5. */
  private caseEditorPage: Page | undefined;
  /** Признак входа техником A: без него Cleanup не выполняется. */
  private sessionReady = false;

  /**
   * Возвращает идентификатор профиля кейса.
   * @returns Идентификатор черновой копии.
   */
  get caseId(): number {
    if (this.caseProfileId === undefined)
      throw new Error(`Профиль "${data.profileName}" не создан`);
    return this.caseProfileId;
  }

  /**
   * Возвращает вкладку ECU Editor профиля кейса.
   * @returns Страница ECU Editor.
   */
  get caseEditor(): Page {
    if (!this.caseEditorPage) throw new Error('ECU Editor не открыт');
    return this.caseEditorPage;
  }

  /**
   * Находит строку профиля кейса в списке папки Cal ID.
   * @returns Локатор строки.
   */
  get caseRow(): Locator {
    return this.page.locator(`app-table-body-row[test-id="ecu_profile_id_${this.caseId}"]`).first();
  }

  /**
   * Находит кнопку с иконкой 3dot в строке профиля кейса.
   * @returns Локатор кнопки меню.
   */
  get caseRowMenuButton(): Locator {
    return this.caseRow.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Находит пункт дропдауна 3dot строки профиля кейса по точному тексту.
   * @param text Текст пункта.
   * @returns Локатор пункта.
   */
  getCaseRowMenuItem(text: string): Locator {
    return this.caseRow
      .locator('app-ecu-profile-context-menu .dropdown-container app-context-menu-item')
      .filter({ hasText: data.buildExactPattern(text) });
  }

  /**
   * Находит кнопку "Cancel" окна "Switch configuration".
   * @returns Локатор кнопки.
   */
  get switchCancelButton(): Locator {
    return this.switchModal.locator('app-modal-footer app-button[test-id$="_back"]');
  }

  /**
   * Находит строку default-конфигурации в списке модуля окна "Switch configuration".
   * @param module ECM или TCM.
   * @returns Локатор строки.
   */
  getDefaultRow(module: ConfigModule): Locator {
    return this.getConfigList(module).locator(`.list-item[test-id$="${data.defaultTestIdSuffix}"]`);
  }

  /**
   * Находит заголовки деревьев карт ECU Editor профиля кейса.
   * @returns Локатор заголовков.
   */
  get caseEditorHeaders(): Locator {
    return this.caseEditor.locator('.nav-menu-header');
  }

  /**
   * Находит заголовок дерева карт ECU Editor профиля кейса по точному тексту.
   * @param text Точный текст заголовка.
   * @returns Локатор заголовка.
   */
  getCaseEditorHeader(text: RegExp): Locator {
    return this.caseEditorHeaders.filter({ hasText: text });
  }

  /**
   * Открывает вкладку "INFO" draft-профиля и дожидается кнопки 3dot профиля.
   * @param id Идентификатор профиля.
   */
  async openDraftInfo(id: number): Promise<void> {
    const loaded = this.startSlowApiWait('GET', data.api.buildProfile(id));
    await this.openRoute(data.routes.buildDraftInfo(id));
    await loaded();
    await this.waitFor(this.profileMenuButton);
    await this.waitFor(this.globalSpinner, 'hidden');
  }

  /**
   * Создаёт профиль кейса: вкладка "INFO" исходного профиля → 3dot → "Copy" с именем кейса без
   * открытия редактора → "Create" → "OK".
   */
  async copyCaseProfile(): Promise<void> {
    const source = findSeededProfile(data.sourceProfileName);
    if (!source) throw new Error(`Нет профиля "${data.sourceProfileName}" в DRAFT ${data.calId}`);
    await this.openDraftInfo(source.id);
    const copyName = this.startSlowApiWait('PUT', data.api.copyName);
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.menu.copy));
    await copyName();
    await this.fill(this.copyNameInput, data.profileName);
    await this.checkValue(this.copyNameInput, data.profileName);
    const checkedIcon = this.openInEditorCheckbox.locator('.icon.checked');
    await this.waitFor(this.openInEditorCheckbox.locator('.icon'));
    if (await checkedIcon.count()) await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(checkedIcon, 0);
    const created = this.startSlowApiWait('POST', data.api.copyProfile);
    await this.click(this.getModalButton('app-modal-footer', data.buttons.create));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'копирование профиля принято стендом');
    this.caseProfileId = ((await response.json()) as { id: number }).id;
    await this.click(this.getModalButton('app-info-modal', data.buttons.ok));
    await this.waitFor(this.infoModalContent, 'detached');
  }

  /**
   * Открывает корень DRAFT папки Cal ID и дожидается строки профиля кейса, подгружая список прокруткой.
   */
  async openCaseFolder(): Promise<void> {
    await this.openFolder('draft');
    await this.waitFor(this.globalSpinner, 'hidden');
    const rows = this.page.locator('app-table-body-row');
    for (let attempt = 0; attempt < MAX_LIST_SCROLLS && !(await this.caseRow.count()); attempt++) {
      const more = this.startSlowApiWait('GET', data.api.draftList);
      await test.step(`Прокрутить список профилей [попытка=${attempt + 1}]`, () =>
        rows.last().scrollIntoViewIfNeeded());
      await more();
    }
    await this.waitFor(this.caseRow);
  }

  /**
   * Открывает окно "Switch configuration" из меню 3dot строки профиля кейса и дожидается начального выбора.
   */
  async openRowSwitchModal(): Promise<void> {
    await this.hover(this.caseRow);
    await this.click(this.caseRowMenuButton);
    await this.click(this.getCaseRowMenuItem(data.menu.switchConfiguration));
    await this.waitForSwitchSelection();
  }

  /**
   * Дожидается загрузки окна "Switch configuration": по одной выбранной строке в каждом модуле.
   */
  async waitForSwitchSelection(): Promise<void> {
    for (const module of data.modules) await this.waitFor(this.getCheckedRows(module));
  }

  /**
   * Выбирает конфигурацию модуля по имени в открытом окне "Switch configuration".
   * @param module ECM или TCM.
   * @param name Имя конфигурации.
   */
  async selectConfig(module: ConfigModule, name: string): Promise<void> {
    const row = this.getConfigRow(module, name);
    await this.waitFor(row);
    await this.click(row);
    await this.checkClass(row, data.checkedClass);
  }

  /**
   * Дожидается обновления списка после переключения конфигураций. Под нагрузкой запрос списка
   * обрывается, и глобальный спиннер остаётся навсегда, перекрывая строки: тогда папка открывается заново.
   */
  async waitForListAfterSwitch(): Promise<void> {
    const settled =
      await test.step(`Дождаться обновления списка [тайм-аут=${SPINNER_SETTLE_TIMEOUT_MS}]`, () =>
        this.globalSpinner.waitFor({ state: 'hidden', timeout: SPINNER_SETTLE_TIMEOUT_MS }).then(
          () => true,
          () => false,
        ));
    if (!settled) await this.openCaseFolder();
  }

  /**
   * Нажимает "Confirm" окна "Switch configuration" и дожидается закрытия окна.
   */
  async confirmSwitch(): Promise<void> {
    const response = await this.submitSwitch(this.caseId);
    await this.checkEqual(response.ok(), true, 'переключение конфигураций принято стендом');
    await this.waitFor(this.switchModalSteps.first(), 'detached');
    await this.waitForListAfterSwitch();
  }

  /**
   * Читает имя конфигурации модуля из API профиля кейса.
   * @param module ECM или TCM.
   * @returns Имя и тип конфигурации или пустые строки.
   */
  async readCaseConfig(module: ConfigModule): Promise<{ name: string; type: string }> {
    const configs = await this.readProfileConfigs(this.caseId);
    const config = (module === 'ECM' ? configs.ecmConfigFile : configs.tcmConfigFile) as {
      name?: string;
      type?: string;
    } | null;
    return { name: config?.name ?? '', type: config?.type ?? '' };
  }

  /**
   * Preconditions: переводит ECM профиля кейса на "AAT-REAL Extended ECM", чтобы выбор default на шаге 3
   * менял конфигурацию.
   */
  async prepareExtendedEcm(): Promise<void> {
    await this.openRowSwitchModal();
    await this.selectConfig('ECM', data.configs.extendedEcm);
    await this.confirmSwitch();
    await this.checkEqual(
      (await this.readCaseConfig('ECM')).name,
      data.configs.extendedEcm,
      'ECM профиля кейса до шагов',
    );
  }

  /**
   * Выполняет Preconditions техника A: вход, черновая копия "AAT-REAL AA-900675 copy", её ECM на Extended,
   * запись выбранных конфигураций и стартовая страница — корень DRAFT папки Cal ID.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    this.sessionReady = true;
    await this.copyCaseProfile();
    await this.openCaseFolder();
    await this.prepareExtendedEcm();
    await this.openCaseFolder();
  }

  /**
   * Шаг 5: открывает профиль кейса в ECU Editor (3dot строки → "Open in Editor", новая вкладка) и
   * дожидается деревьев карт.
   */
  async openCaseEditor(): Promise<void> {
    await this.hover(this.caseRow);
    await this.click(this.caseRowMenuButton);
    const opened = this.page
      .context()
      .waitForEvent('page', { timeout: data.slowResponseTimeoutMs });
    opened.catch(() => undefined);
    await this.click(this.getCaseRowMenuItem(data.menu.openInEditor));
    this.caseEditorPage =
      await test.step(`Дождаться вкладки ECU Editor [профиль=${this.caseId}]`, () => opened);
    await this.checkUrl(this.caseEditor, new RegExp(`${data.routes.buildEditor(this.caseId)}$`));
    const header = this.caseEditorHeaders.first();
    await test.step(`Дождаться дерева карт ECU Editor [тайм-аут=${data.editorLoadTimeoutMs}]`, () =>
      header.waitFor({ timeout: data.editorLoadTimeoutMs }));
    const editor = this.caseEditor;
    await test.step(`Дождаться загрузки ECU Editor [состояние=${'networkidle'}]`, () =>
      editor.waitForLoadState('networkidle', { timeout: data.editorLoadTimeoutMs }));
  }

  /**
   * Cleanup: закрывает ECU Editor кнопкой "Exit" (или закрывает вкладку, если кнопки нет).
   */
  async closeCaseEditor(): Promise<void> {
    const editor = this.caseEditorPage;
    this.caseEditorPage = undefined;
    if (!editor || editor.isClosed()) return;
    const exit = editor.locator('.ecu-editor-exit-menu__button');
    if (await exit.isVisible()) {
      const closed = editor.waitForEvent('close', { timeout: data.slowResponseTimeoutMs });
      closed.catch(() => undefined);
      await this.click(exit);
      const isClosed = await test.step(`Дождаться закрытия ECU Editor [кнопка=${'Exit'}]`, () =>
        closed.then(
          () => true,
          () => false,
        ));
      if (isClosed) return;
    }
    if (!editor.isClosed()) await editor.close();
  }

  /**
   * Cleanup: удаляет профиль кейса, созданный этим тестом (по id из ответа копирования), через вкладку "INFO":
   * 3dot → "Delete" → "Delete".
   */
  async deleteCaseProfiles(): Promise<void> {
    const id = this.caseProfileId;
    if (id === undefined) return;
    await this.openDraftInfo(id);
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.menu.delete));
    const deleted = this.startSlowApiWait('DELETE', data.api.deleteItems);
    await this.click(this.getModalButton('app-delete-ecu-item-modal', data.buttons.delete));
    const response: Response = await deleted();
    await this.checkEqual(response.ok(), true, `профиль кейса ${id} удалён`);
    this.caseProfileId = undefined;
  }

  /**
   * Cleanup кейса: закрыть ECU Editor, удалить профиль кейса.
   */
  async cleanUpCase(): Promise<void> {
    if (!this.sessionReady) return;
    await cleanUpAll([() => this.closeCaseEditor(), () => this.deleteCaseProfiles()]);
  }

  /**
   * Сценарий AA-900706-001: 3dot строки профиля → "Switch configuration" → default-конфигурация ECM →
   * "Confirm"; ECU Editor профиля показывает только default-мапы ("ECM MAPS" и "TCM MAPS").
   * @param fixtures Стартовая страница профиля кейса и текст пункта 5.1.
   */
  static async checkDefaultConfigMaps({
    defaultConfigMapsPage: page,
    expectedResult,
  }: DefaultConfigMapsFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: кнопка с иконкой 3dot в строке профиля.
    await page.hover(page.caseRow);
    await page.click(page.caseRowMenuButton);
    await page.checkVisibility(
      page.getCaseRowMenuItem(data.menu.switchConfiguration),
      expected.menu,
    );

    // Шаг 2: опция "Switch configuration".
    await page.click(page.getCaseRowMenuItem(data.menu.switchConfiguration));
    await page.checkVisibility(page.switchModal, expected.modal);
    await page.checkText(page.switchModalTitle, data.switchModalTitle, expected.modal);
    await page.waitForSwitchSelection();

    // Шаг 3: default-конфигурация в списке "ECM CONFIGURATION".
    const defaultEcm = page.getDefaultRow('ECM');
    await page.checkText(
      defaultEcm.locator('.list-item__config-name'),
      data.buildExactPattern(data.configs.defaultEcm),
    );
    await page.checkClass(defaultEcm, data.uncheckedClass);
    await page.click(defaultEcm);
    await page.checkClass(defaultEcm, data.checkedClass, expected.checked);
    await page.checkCss(
      page.getRowTick(defaultEcm),
      'opacity',
      data.tickOpacity.shown,
      expected.checked,
    );
    await page.checkElementCount(page.getCheckedRows('ECM'), 1, expected.checked);

    // Шаг 4: кнопка "Confirm".
    const response = await page.submitSwitch(page.caseId);
    await page.checkEqual(response.ok(), true, 'переключение принято стендом', expected.closed);
    await page.checkElementCount(page.switchModalSteps, 0, expected.closed);
    await page.waitForListAfterSwitch();

    // Шаг 5: профиль в ECU Editor, дерево мап.
    await page.checkDeepEqual(
      await page.readCaseConfig('ECM'),
      { name: data.configs.defaultEcm, type: data.configs.defaultType },
      'ECM-конфигурация профиля кейса',
      expected.maps,
    );
    await page.checkEqual(
      (await page.readCaseConfig('TCM')).type,
      data.configs.defaultType,
      'тип TCM-конфигурации профиля кейса',
      expected.maps,
    );
    await page.openCaseEditor();
    const headers = data.editorHeaders;
    await page.checkVisibility(page.getCaseEditorHeader(headers.ecm), expected.maps);
    await page.checkVisibility(page.getCaseEditorHeader(headers.tcm), expected.maps);
    await page.checkElementCount(page.getCaseEditorHeader(headers.customEcm), 0, expected.maps);
    await page.checkElementCount(page.getCaseEditorHeader(headers.customTcm), 0, expected.maps);
    await page.checkElementCount(page.caseEditorHeaders, data.defaultTreeCount, expectedResult);
  }
}
