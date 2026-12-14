import { test, type Locator } from '@playwright/test';
import { expect } from '../uiFixtures.js';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_CREATION as creationData } from '../testdata/ecuProfileCreation.js';
import { ECU_PROFILE_OPEN_IN_EDITOR_OPTION as data } from '../testdata/ecuProfileOpenInEditorOption.js';
import { EcuProfileOemNotEditablePage } from './EcuProfileOemNotEditablePage.w3.js';

type OpenInEditorOptionFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileOpenInEditorOptionFixtures.js').test>[2]
>[0];

type ProfileFolder = keyof typeof data.api.folderLists;

type FolderProfile = { id: number; name: string };

/**
 * Раздел "ECU Profiles": опция "Open in Editor" в меню 3dot строк папки Cal ID F_SUPERDUTY_1112_67LCA
 * вкладки PUBLIC и подготовка кейса AA-900307-001 (OEM-профиль из ECM-файла через "Add ECU Profile").
 */
export class EcuProfileOpenInEditorOptionPage extends EcuProfileOemNotEditablePage {
  /** Вход выполнен: без него уборка на стенде невозможна. */
  private caseSessionReady = false;

  private editableProfileId: number | undefined;

  /**
   * Возвращает имя OEM-профиля кейса AA-900307-001 с меткой прогона.
   * @returns Имя создаваемого OEM-профиля.
   */
  protected override get oemProfileName(): string {
    return data.oemProfileName;
  }

  /**
   * Находит строку редактируемого профиля "AAT-REAL ECMTCM 1".
   * @returns Локатор строки таблицы.
   */
  get editableRow(): Locator {
    if (this.editableProfileId === undefined)
      throw new Error(`Профиль ${data.editableProfileName} не найден в списке PUBLIC`);
    return this.getProfileRowById(this.editableProfileId);
  }

  /**
   * Находит открытые дропдауны меню 3dot профилей в строках таблицы папки.
   * @returns Локатор контейнеров дропдаунов.
   */
  get openDropdowns(): Locator {
    return this.page.locator('app-table-body-row app-ecu-profile-context-menu .dropdown-container');
  }

  /**
   * Находит заголовок портала в шапке: клик по нему закрывает дропдаун.
   * @returns Локатор заголовка портала.
   */
  get portalTitle(): Locator {
    return this.page.locator('app-portal-title');
  }

  /**
   * Находит кнопку с иконкой 3dot в строке профиля.
   * @param row Строка профиля.
   * @returns Локатор кнопки меню.
   */
  getMenuButton(row: Locator): Locator {
    return row.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Находит пункт дропдауна меню 3dot строки профиля.
   * @param row Строка профиля.
   * @param text Текст пункта.
   * @returns Локатор пункта меню.
   */
  getRowMenuItem(row: Locator, text: RegExp): Locator {
    return row
      .locator('app-ecu-profile-context-menu .dropdown-container app-context-menu-item')
      .filter({ hasText: text });
  }

  /**
   * Прокручивает подгружаемую порциями таблицу папки, пока строка профиля не появится в DOM:
   * папки и профили других прогонов идут первыми и вытесняют строку с первой порции.
   * @param row Строка профиля.
   */
  async scrollToProfileRow(row: Locator): Promise<void> {
    const rows = this.page.locator('app-table-body-row');
    await test.step(`Прокрутить таблицу до строки профиля [строка=${row}]`, () =>
      expect(async () => {
        if ((await row.count()) === 0) await rows.last().scrollIntoViewIfNeeded();
        await row.waitFor({ state: 'attached', timeout: data.rowPortionTimeoutMs });
      }).toPass({ timeout: data.rowScrollTimeoutMs }));
    await this.waitFor(row);
  }

  /**
   * Читает полный список профилей корня папки Cal ID через API стенда в сессии техника.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @returns Id и имена профилей корня папки.
   */
  async readFolderProfiles(folder: ProfileFolder): Promise<FolderProfile[]> {
    const path = data.api.folderLists[folder];
    const body = await test.step(`Прочитать профили корня Cal ID [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Список профилей: HTTP ${response.status}`);
        return (await response.json()) as { profiles?: FolderProfile[] };
      }, path));
    return body.profiles ?? [];
  }

  /**
   * Скачивает ECM-файл F1112C67E.bin со вкладки "BINARIES & CONFIGURATIONS" профиля "AAT-REAL ECMTCM 1"
   * (замена файла "AAT-PREP SD OEM ECM.bin" из заявки PREP-FILE-1).
   */
  override async saveEcmFile(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    await this.openFolder('public');
    const source = (await this.readFolderProfiles('public')).find(
      (profile) => profile.name === data.editableProfileName,
    );
    if (!source) throw new Error(`Нет профиля ${data.editableProfileName} в PUBLIC ${data.calId}`);
    await this.openRoute(`${data.routes.publicFolder}/profile/${source.id}/files`);
    const block = this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', {
        hasText: creationData.ecmCalibrationBlock,
      }),
    });
    await this.click(block.locator('.download-link'));
    await this.fill(this.modalPasswordInput, creationData.testPassword, { sensitive: true });
    this.ecmDownload = await this.confirmDownload(
      creationData.api.passwordSecret,
      data.fileTransferTimeoutMs,
    );
    await this.checkPattern(
      this.ecmDownload.suggestedFilename(),
      new RegExp(`${creationData.ecmFileName.replace(/\./g, '\\.')}$`),
      'имя скачанного ECM-файла',
    );
  }

  /**
   * Удаляет OEM-профили кейса этого прогона из PUBLIC и DRAFT папки Cal ID через 3dot → "Delete".
   */
  override async deleteOemProfiles(): Promise<void> {
    if (!this.caseSessionReady) return;
    for (const folder of ['public', 'draft'] as const) {
      await this.openFolder(folder);
      for (const profile of await this.readFolderProfiles(folder)) {
        if (profile.name !== this.oemProfileName) continue;
        const row = this.getProfileRowById(profile.id);
        await this.scrollToProfileRow(row);
        await this.deleteProfileRow(row);
      }
    }
    const remaining: FolderProfile[] = [];
    for (const folder of ['public', 'draft'] as const)
      remaining.push(...(await this.readFolderProfiles(folder)));
    await this.checkEqual(
      remaining.filter((profile) => profile.name === this.oemProfileName).length,
      0,
      'OEM-профилей кейса после удаления',
    );
  }

  /**
   * Создаёт OEM-профиль "AA-900307 OEM" из ECM-файла через "Add ECU Profile" строки Cal ID таблицы PUBLIC
   * и запоминает его id. Если на шаге "Add details" стенд сразу показывает "Create", шага "Create as" нет.
   */
  override async createOemProfile(): Promise<void> {
    await this.openPublicCalIdTable();
    await this.trackMapConfigs();
    await this.hover(this.addProfileButton);
    await this.click(this.addProfileButton);
    await this.checkText(this.activeTitle, data.stepTitles.review);
    await this.waitForMapConfigs();
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.name);
    const nameInput = this.activeStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, this.oemProfileName);
    await this.checkValue(nameInput, this.oemProfileName);
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.upload);
    await this.selectEcmFile();
    await this.click(this.ecmOemYesRadio.locator('label'));
    await this.checkClass(this.ecmOemYesRadio.locator('.dot'), /\bchecked\b/);
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.details);
    const createButton = this.getActiveButton('Create');
    await this.waitFor(createButton.or(this.getActiveButton('Next')));
    if ((await createButton.count()) === 0) {
      await this.click(this.getActiveButton('Next'));
      await this.checkText(this.activeTitle, data.stepTitles.createAs);
      await this.click(this.publicProfileRadio.locator('label'));
      await this.checkClass(this.publicProfileRadio.locator('.dot'), /\bchecked\b/);
      // Выбор PUBLIC сам снимает чекбокс; повторный клик отметил бы его снова.
      await this.waitFor(this.openInEditorBox.locator('.icon'));
      if (await this.openInEditorBox.locator('.icon.checked').count())
        await this.click(this.openInEditorBox);
      await this.checkElementCount(this.openInEditorBox.locator('.icon.checked'), 0);
    }
    const created = this.startSlowResponseWait(
      data.api.createProfile,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.createProfile,
      data.fileTransferTimeoutMs,
    );
    await this.click(createButton);
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание OEM-профиля принято стендом');
    const body = (await response.json()) as { id: number; isDraft?: boolean };
    this.oemProfileId = body.id;
    await this.checkEqual(body.isDraft, false, 'OEM-профиль создан public');
  }

  /**
   * Закрывает открытый дропдаун меню 3dot кликом по заголовку портала; без открытого — ничего не делает.
   */
  async closeMenus(): Promise<void> {
    if (!this.caseSessionReady || this.page.isClosed()) return;
    if (!(await this.openDropdowns.count())) return;
    await this.click(this.portalTitle);
    await test.step(`Дождаться закрытия дропдауна [локатор=${this.openDropdowns}]`, async () => {
      await this.openDropdowns.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Выполняет Preconditions: вход техником A, уборка остатков, скачивание ECM-файла, создание OEM-профиля
   * и открытие папки Cal ID F_SUPERDUTY_1112_67LCA на PUBLIC со строками обоих профилей кейса.
   */
  async prepareOpenInEditorCase(): Promise<void> {
    await this.logIn();
    this.caseSessionReady = true;
    await this.deleteOemProfiles();
    await this.saveEcmFile();
    await this.createOemProfile();
    await this.openFolder('public');
    const profiles = await this.readFolderProfiles('public');
    await this.checkContains(
      profiles.map((profile) => profile.id),
      this.oemProfileId,
      'созданный OEM-профиль в списке корневой папки PUBLIC',
    );
    const editable = profiles.filter((profile) => profile.name === data.editableProfileName);
    await this.checkEqual(editable.length, 1, `профилей "${data.editableProfileName}" в PUBLIC`);
    this.editableProfileId = editable[0]?.id;
    await this.scrollToProfileRow(this.editableRow);
    await this.scrollToProfileRow(this.oemProfileRow);
    await this.checkElementCount(this.openDropdowns, 0);
  }

  /**
   * Выполняет Cleanup: закрывает дропдаун меню 3dot, удаляет OEM-профиль и скачанный файл.
   */
  async cleanUpOpenInEditorCase(): Promise<void> {
    await cleanUpAll([
      () => this.closeMenus(),
      () => this.deleteOemProfiles(),
      () => this.deleteDownloadedFiles(),
    ]);
  }

  /**
   * Наводит курсор на строку профиля, проверяет кнопку 3dot (1.1) и открывает дропдаун.
   * @param row Строка профиля.
   */
  async openRowMenu(row: Locator): Promise<void> {
    await this.scrollToProfileRow(row);
    await this.hover(row);
    await this.checkVisibility(this.getMenuButton(row), data.expected.menuButton);
    await this.click(this.getMenuButton(row));
    // Дропдаун дорисован, когда виден его последний пункт "Delete".
    await this.checkVisibility(this.getRowMenuItem(row, data.options.delete));
  }

  /**
   * Сценарий AA-900307-001: у редактируемого профиля "AAT-REAL ECMTCM 1" в меню 3dot есть
   * "Open in Editor", у OEM-профиля "AA-900307 OEM" — нет.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkOpenInEditorOption({
    openInEditorOptionPage: page,
    expectedResult,
  }: OpenInEditorOptionFixtures): Promise<void> {
    // Шаги 1–2: редактируемый профиль "AAT-REAL ECMTCM 1".
    const editable = page.editableRow;
    await page.openRowMenu(editable);
    await page.checkElementCount(
      page.getRowMenuItem(editable, data.options.openInEditor),
      1,
      expectedResult,
    );
    await page.closeMenus();

    // Шаги 1–2: OEM-профиль "AA-900307 OEM".
    const oem = page.oemProfileRow;
    await page.openRowMenu(oem);
    await page.checkElementCount(
      page.getRowMenuItem(oem, data.options.openInEditor),
      0,
      expectedResult,
    );
  }
}
