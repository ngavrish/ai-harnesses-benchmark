import { test, type Locator, type Page, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { CUSTOM_CONFIG_MAPS as data } from '../testdata/customConfigMaps.js';
import type { ConfigModule } from '../testdata/switchCustomConfig.js';
import { SwitchCustomConfigPage } from './SwitchCustomConfigPage.js';

type CustomConfigMapsFixtures = Parameters<
  Parameters<typeof import('../testdata/customConfigMapsFixtures.js').test>[2]
>[0];

/** Профиль из списка корня папки Cal ID. */
type ListedProfile = { id: number; name: string };

/** Наибольшее число подгрузок списка DRAFT при поиске строки профиля кейса. */
const MAX_LIST_SCROLLS = 10;

/**
 * Список "ECU Profiles" (DRAFT, Cal ID F_SUPERDUTY_1112_67LCA) техника A: меню 3dot строки профиля кейса,
 * окно "Switch configuration" и ECU Editor кейса AA-900708-001. Профиль кейса — черновая копия
 * "AAT-REAL AA-900675 copy" с меткой прогона, custom ECM-конфигурация — своя, с меткой прогона; Cleanup
 * возвращает конфигурации копии, удаляет копию и конфигурацию.
 */
export class CustomConfigMapsPage extends SwitchCustomConfigPage {
  /** Идентификатор профиля кейса. */
  private caseProfileId: number | undefined;
  /** Вкладка ECU Editor, открытая на шаге 5. */
  private caseEditorPage: Page | undefined;
  /** Конфигурации, выбранные в окне "Switch configuration" перед шагом 1 (для Cleanup). */
  private recordedConfigs: Record<ConfigModule, string> | undefined;
  /** Признак входа техником A: без него Cleanup не выполняется. */
  private sessionReady = false;

  /**
   * Возвращает имя профиля кейса — черновой копии исходного профиля (переопределяется в наследниках).
   * @returns Имя копии с меткой прогона.
   */
  get caseProfileName(): string {
    return data.profileName;
  }

  /**
   * Возвращает имя custom ECM-конфигурации кейса (переопределяется в наследниках).
   * @returns Имя конфигурации с меткой прогона.
   */
  get caseConfigName(): string {
    return data.customEcmName;
  }

  /**
   * Возвращает идентификатор профиля кейса.
   * @returns Идентификатор черновой копии.
   */
  get caseId(): number {
    if (this.caseProfileId === undefined)
      throw new Error(`Профиль "${this.caseProfileName}" не создан`);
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
    return this.page.locator(`app-table-body-row[test-id="ecu_profile_id_${this.caseId}"]`);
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
   * Читает профили корня DRAFT папки Cal ID через API (большая страница списка).
   * @returns Профили корня DRAFT.
   */
  async readDraftProfiles(): Promise<ListedProfile[]> {
    const path = `${data.api.draftList}?${data.api.listQuery}`;
    return test.step(`Прочитать список папки [путь=${path}]`, async () => {
      const response = await this.page.request.get(
        new URL(path, data.readEnv('WEB_BASE_URL')).href,
        {
          timeout: data.slowResponseTimeoutMs,
        },
      );
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      return ((await response.json()) as { profiles?: ListedProfile[] }).profiles ?? [];
    });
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
    const source = (await this.readDraftProfiles()).find(
      (item) => item.name === data.sourceProfileName,
    );
    if (!source) throw new Error(`Нет профиля "${data.sourceProfileName}" в DRAFT ${data.calId}`);
    await this.openDraftInfo(source.id);
    const copyName = this.startSlowApiWait('PUT', data.api.copyName);
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.menu.copy));
    await copyName();
    await this.fill(this.copyNameInput, this.caseProfileName);
    await this.checkValue(this.copyNameInput, this.caseProfileName);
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
   * Нажимает "Confirm" окна "Switch configuration" и дожидается закрытия окна.
   */
  async confirmSwitch(): Promise<void> {
    const response = await this.submitSwitch(this.caseId);
    await this.checkEqual(response.ok(), true, 'переключение конфигураций принято стендом');
    await this.waitFor(this.switchModalSteps.first(), 'detached');
  }

  /**
   * Читает имя и тип конфигурации модуля из API профиля кейса.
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
   * Preconditions: записывает конфигурации, выбранные в списках "ECM CONFIGURATION" и "TCM CONFIGURATION"
   * окна "Switch configuration", и закрывает окно без изменений ("Cancel").
   */
  async recordSelectedConfigs(): Promise<void> {
    await this.openRowSwitchModal();
    const names = {} as Record<ConfigModule, string>;
    for (const module of data.modules) {
      await this.checkElementCount(this.getCheckedRows(module), 1);
      const name = this.getCheckedRows(module).locator('.list-item__config-name');
      names[module] =
        await test.step(`Запомнить выбранную конфигурацию [модуль=${module}]`, async () =>
          (await name.innerText()).trim());
    }
    this.recordedConfigs = names;
    await this.click(this.switchCancelButton);
    await this.waitFor(this.switchModalSteps.first(), 'detached');
  }

  /**
   * Выполняет Preconditions техника A: вход, своя custom ECM-конфигурация (замена "AAT-REAL Custom ECM"),
   * черновая копия "AAT-REAL AA-900675 copy", запись выбранных
   * конфигураций и стартовая страница — корень DRAFT папки Cal ID.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    this.sessionReady = true;
    await this.createCustomConfig('ECM', 'custom', this.caseConfigName);
    await this.copyCaseProfile();
    await this.openCaseFolder();
    await this.recordSelectedConfigs();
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
   * Cleanup: если конфигурации профиля кейса отличаются от записанных, возвращает их через 3dot строки →
   * "Switch configuration" → "Confirm".
   */
  async restoreRecordedConfigs(): Promise<void> {
    const recorded = this.recordedConfigs;
    if (!recorded || this.caseProfileId === undefined) return;
    let isChanged = false;
    for (const module of data.modules)
      if ((await this.readCaseConfig(module)).name !== recorded[module]) isChanged = true;
    if (!isChanged) return;
    await this.openCaseFolder();
    await this.openRowSwitchModal();
    for (const module of data.modules) await this.selectConfig(module, recorded[module]);
    await this.confirmSwitch();
    for (const module of data.modules)
      await this.checkEqual(
        (await this.readCaseConfig(module)).name,
        recorded[module],
        `возвращённая конфигурация ${module} профиля кейса`,
      );
  }

  /**
   * Cleanup: удаляет профили кейса этого прогона (по точному имени с меткой прогона) через вкладку "INFO":
   * 3dot → "Delete" → "Delete".
   */
  async deleteCustomCaseProfiles(): Promise<void> {
    const leftovers = (await this.readDraftProfiles()).filter(
      (item) => item.name === this.caseProfileName,
    );
    for (const profile of leftovers) {
      await this.openDraftInfo(profile.id);
      await this.click(this.profileMenuButton);
      await this.click(this.getMenuItem(data.menu.delete));
      const deleted = this.startSlowApiWait('DELETE', data.api.deleteItems);
      await this.click(this.getModalButton('app-delete-ecu-item-modal', data.buttons.delete));
      const response: Response = await deleted();
      await this.checkEqual(response.ok(), true, `профиль кейса ${profile.id} удалён`);
    }
    this.caseProfileId = undefined;
  }

  /**
   * Cleanup: удаляет custom ECM-конфигурацию кейса этого прогона (по точному имени с меткой прогона).
   */
  async deleteCustomCaseConfig(): Promise<void> {
    const leftovers = (await this.readConfigs()).filter(
      (item) => item.name === this.caseConfigName,
    );
    for (const config of leftovers) await this.deleteConfig(config.id);
  }

  /**
   * Cleanup кейса: закрыть ECU Editor, вернуть записанные конфигурации, удалить профиль и конфигурацию кейса.
   */
  async cleanUpCase(): Promise<void> {
    if (!this.sessionReady) return;
    await cleanUpAll([
      () => this.closeCaseEditor(),
      () => this.restoreRecordedConfigs(),
      () => this.deleteCustomCaseProfiles(),
      () => this.deleteCustomCaseConfig(),
    ]);
    this.recordedConfigs = undefined;
  }

  /**
   * Сценарий AA-900708-001: 3dot строки профиля → "Switch configuration" → custom-конфигурация ECM →
   * "Confirm"; ECU Editor профиля показывает для ECM только custom-мапы ("CUSTOM ECM MAPS" без "ECM MAPS").
   * @param fixtures Стартовая страница профиля кейса и текст пункта 5.1.
   */
  static async checkCustomConfigMaps({
    customConfigMapsPage: page,
    expectedResult,
  }: CustomConfigMapsFixtures): Promise<void> {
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

    // Шаг 3: custom-конфигурация кейса в списке "ECM CONFIGURATION".
    const customEcm = page.getConfigRow('ECM', data.customEcmName);
    await page.waitFor(customEcm);
    await page.checkClass(customEcm, data.uncheckedClass);
    await page.click(customEcm);
    await page.checkClass(customEcm, data.checkedClass, expected.checked);
    await page.checkCss(
      page.getRowTick(customEcm),
      'opacity',
      data.tickOpacity.shown,
      expected.checked,
    );
    await page.checkElementCount(page.getCheckedRows('ECM'), 1, expected.checked);

    // Шаг 4: кнопка "Confirm".
    const response = await page.submitSwitch(page.caseId);
    await page.checkEqual(response.ok(), true, 'переключение принято стендом', expected.closed);
    await page.checkElementCount(page.switchModalSteps, 0, expected.closed);

    // Шаг 5: профиль в ECU Editor, дерево мап.
    await page.checkDeepEqual(
      await page.readCaseConfig('ECM'),
      { name: data.customEcmName, type: data.customType },
      'ECM-конфигурация профиля кейса',
      expected.maps,
    );
    await page.openCaseEditor();
    const headers = data.editorHeaders;
    await page.checkVisibility(page.getCaseEditorHeader(headers.customEcm), expected.maps);
    await page.checkElementCount(page.getCaseEditorHeader(headers.ecm), 0, expectedResult);
  }
}
