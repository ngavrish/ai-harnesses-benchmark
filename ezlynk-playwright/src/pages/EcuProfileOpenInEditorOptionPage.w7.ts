import { test, type Download, type Locator, type Page, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { expect } from '../uiFixtures.w7-1.js';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_OPEN_IN_EDITOR_OPTION as data } from '../testdata/ecuProfileOpenInEditorOption.w7.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w7-1.js';

type OpenInEditorOptionFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileOpenInEditorOptionFixtures.w7.js').test>[2]
>[0];

type ProfileFolder = 'public' | 'draft';

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Раздел "ECU Profiles": опция "Open in Editor" в меню 3dot строк папки Cal ID F_SUPERDUTY_1112_67LCA
 * вкладки PUBLIC и подготовка кейса AA-900307-001 (OEM-профиль из ECM-файла через "Add ECU Profile").
 * Все данные берутся с экрана: строки ищутся прокруткой таблицы, id — из атрибута test-id строки
 * или из ответа стенда на "Create", отправленного самим приложением.
 */
export class EcuProfileOpenInEditorOptionPage extends EcuProfileBinaryDownloadPage {
  /** Вход выполнен: без него уборка на стенде невозможна. */
  private caseSessionReady = false;

  private editableProfileId: number | undefined;

  private oemProfileId: number | undefined;

  private ecmDownload: Download | undefined;

  /**
   * Возвращает имя OEM-профиля кейса AA-900307-001 с меткой прогона.
   * @returns Имя создаваемого OEM-профиля.
   */
  get oemProfileName(): string {
    return data.oemProfileName;
  }

  /**
   * Находит строки таблицы папки или списка Cal ID.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит строки профилей "AAT-REAL ECMTCM 1" по имени в таблице папки.
   * @returns Локатор строк с точным именем профиля.
   */
  get editableRowsByName(): Locator {
    return this.tableRows.filter({
      has: this.page.locator('.profile-name-link', {
        hasText: formatExactText(data.editableProfileName),
      }),
    });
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
   * Находит строку созданного OEM-профиля.
   * @returns Локатор строки таблицы.
   */
  get oemProfileRow(): Locator {
    if (this.oemProfileId === undefined)
      throw new Error(`Профиль ${this.oemProfileName} не создан`);
    return this.getProfileRowById(this.oemProfileId);
  }

  /**
   * Находит активную вкладку раздела ECU Profiles.
   * @returns Локатор ссылки активной вкладки.
   */
  get activeProfileTab(): Locator {
    return this.page.locator('a.tab.active');
  }

  /**
   * Находит кнопку "Add ECU Profile" в строке Cal ID кейса.
   * @returns Локатор кнопки.
   */
  get addProfileButton(): Locator {
    return this.page.locator(`app-button[test-id="add-button_${data.calId}"]`);
  }

  /**
   * Находит строку Cal ID кейса в таблице всех Cal ID вкладки PUBLIC.
   * @returns Локатор строки таблицы.
   */
  get calIdRow(): Locator {
    return this.tableRows.filter({ has: this.addProfileButton });
  }

  /**
   * Находит видимый шаг визарда создания профиля.
   * @returns Локатор активного шага.
   */
  get activeStep(): Locator {
    return this.page.locator(
      'app-create-ecu-profile-wizard-modal app-modal-wizard-step:not(.hidden-step)',
    );
  }

  /**
   * Находит заголовок видимого шага визарда.
   * @returns Локатор заголовка шага.
   */
  get activeTitle(): Locator {
    return this.activeStep.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку видимого шага по тексту.
   * @param text Текст кнопки ("Next", "Create").
   * @returns Локатор кнопки шага.
   */
  getActiveButton(text: string): Locator {
    return this.activeStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит блок загрузки "ECM BINARY FILE" шага "3. Upload binary files".
   * @returns Локатор блока загрузки.
   */
  get ecmUploadBlock(): Locator {
    return this.activeStep.locator('app-ecu-profile-binary-file-upload').filter({
      has: this.page.locator('app-modal-body-title .title', { hasText: data.ecmUploadBlock }),
    });
  }

  /**
   * Находит вариант "Yes" поля "Is this file OEM?" блока ECM.
   * @returns Локатор переключателя.
   */
  get ecmOemYesRadio(): Locator {
    return this.ecmUploadBlock.locator('.oem app-radio').filter({ hasText: data.oemYes });
  }

  /**
   * Находит переключатель "PUBLIC PROFILE" шага "Create as".
   * @returns Локатор переключателя.
   */
  get publicProfileRadio(): Locator {
    return this.activeStep.locator('app-radio[test-id$="_radio_force-publish_true"]');
  }

  /**
   * Находит чекбокс "Open in Editor" шага "Create as".
   * @returns Локатор чекбокса.
   */
  get openInEditorBox(): Locator {
    return this.activeStep.locator('app-check-box[test-id$="_open-in-editor"]');
  }

  /**
   * Находит заголовок окна удаления ECU-профиля.
   * @returns Локатор заголовка окна "DELETE 1 ITEM".
   */
  get deleteModalTitle(): Locator {
    return this.page.locator('app-delete-ecu-item-modal app-modal-title .title');
  }

  /**
   * Находит кнопку "Delete" окна "DELETE 1 ITEM".
   * @returns Локатор кнопки подтверждения удаления.
   */
  get deleteModalButton(): Locator {
    return this.page.locator('app-delete-ecu-item-modal app-button', {
      hasText: formatExactText('Delete'),
    });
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
   * Находит строку профиля в папке Cal ID по id.
   * @param id Идентификатор ECU-профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRowById(id: number): Locator {
    return this.page.locator(`app-table-body-row[test-id="ecu_profile_id_${id}"]`);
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
   * Ожидает HTTP-ответ на запрос, который отправит само приложение, подключая слушатель сразу.
   * @param path Путь запроса.
   * @param method HTTP-метод запроса или undefined для любого.
   * @param timeout Сколько ждать ответа.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startAppResponseWait(
    path: string,
    method: string | undefined,
    timeout: number,
  ): () => Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) =>
        (method === undefined || response.request().method() === method) &&
        new URL(response.url()).pathname === path,
      { timeout },
    );
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа [путь=${path}]`, () => pending);
  }

  /**
   * Догружает порции таблицы папки прокруткой, как пользователь, пока в DOM не появится строка:
   * папки и профили других прогонов могут вытеснить её из первой порции.
   * @param row Строка профиля.
   * @returns true, если строка появилась.
   */
  async scrollToListRow(row: Locator): Promise<boolean> {
    const rows = this.tableRows;
    await this.waitFor(rows.first());
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return true;
      const shown = await rows.count();
      let grown = false;
      for (let attempt = 1; attempt <= data.rowScrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить таблицу до следующей порции [строк=${shown}, попытка=${attempt}]`, async () => {
          const last = rows.last();
          await last.scrollIntoViewIfNeeded();
          await last.hover();
          await this.page.mouse.wheel(0, data.wheelPx);
        });
        grown = await expect(rows)
          .not.toHaveCount(shown, { timeout: data.rowPortionTimeoutMs })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) break;
    }
    return (await row.count()) > 0;
  }

  /**
   * Открывает папку Cal ID с сортировкой по имени по убыванию и догружает порции до строки профиля;
   * если порция оборвалась и строки нет, папка открывается заново.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param row Строка профиля.
   */
  async openFolderAtRow(folder: ProfileFolder, row: Locator): Promise<void> {
    const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      await this.openRoute(`${route}${data.routes.folderSort}`);
      if (await this.scrollToListRow(row)) {
        await this.waitFor(row.first());
        return;
      }
    }
    throw new Error(`Строка не найдена в папке ${data.calId} (${folder}): ${row}`);
  }

  /**
   * Читает id профиля из атрибута test-id его строки в таблице.
   * @param row Строка профиля.
   * @returns Идентификатор профиля.
   */
  async readRowProfileId(row: Locator): Promise<number> {
    const testId = await this.getAttribute(row, 'test-id', { required: true });
    const id = Number(/^ecu_profile_id_(\d+)$/.exec(testId)?.[1]);
    if (!Number.isInteger(id)) throw new Error(`Строка без id профиля: test-id=${testId}`);
    return id;
  }

  /**
   * Находит "AAT-REAL ECMTCM 1" в папке Cal ID PUBLIC и скачивает его ECM-файл F1112C67E.bin со вкладки
   * "BINARIES & CONFIGURATIONS" (замена файла "AAT-PREP SD OEM ECM.bin" из заявки PREP-FILE-1).
   */
  async saveEcmFile(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    await this.openFolderAtRow('public', this.editableRowsByName);
    await this.checkElementCount(this.editableRowsByName, 1);
    this.editableProfileId = await this.readRowProfileId(this.editableRowsByName);
    await this.openRoute(`${data.routes.publicFolder}/profile/${this.editableProfileId}/files`);
    const block = this.page.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', { hasText: data.ecmCalibrationBlock }),
    });
    await this.click(block.locator('.download-link'));
    await this.fill(this.modalPasswordInput, data.testPassword, { sensitive: true });
    this.ecmDownload = await this.confirmDownload(
      data.api.passwordSecret,
      data.fileTransferTimeoutMs,
    );
    await this.checkPattern(
      this.ecmDownload.suggestedFilename(),
      new RegExp(`${data.ecmFileName.replace(/\./g, '\\.')}$`),
      'имя скачанного ECM-файла',
    );
  }

  /**
   * Выбирает скачанный ECM-файл в диалоге выбора файла и дожидается проверки файла стендом.
   */
  async selectEcmFile(): Promise<void> {
    if (!this.ecmDownload) throw new Error('ECM-файл не скачан');
    const buffer = await readFile(await this.ecmDownload.path());
    const chooser = this.page.waitForEvent('filechooser', { timeout: data.loadTimeoutMs });
    const validated = this.startAppResponseWait(
      data.api.validateEcm,
      undefined,
      data.fileTransferTimeoutMs,
    );
    await this.click(this.ecmUploadBlock.locator('.file-uploader-container'));
    await test.step(`Выбрать файл в диалоге [файл=${data.ecmFileName}]`, async () => {
      await (
        await chooser
      ).setFiles({ name: data.ecmFileName, mimeType: 'application/octet-stream', buffer });
    });
    const response = await validated();
    await this.checkEqual(response.ok(), true, 'проверка ECM-файла принята стендом');
    await this.waitFor(this.ecmOemYesRadio);
  }

  /**
   * Создаёт OEM-профиль "AA-900307 OEM" из ECM-файла через "Add ECU Profile" строки Cal ID таблицы PUBLIC
   * и запоминает его id из ответа стенда на "Create". Если на шаге "Add details" стенд сразу показывает
   * "Create", шага "Create as" нет.
   */
  async createOemProfile(): Promise<void> {
    // Шаг 1 визарда игнорирует "Next", пока приложение не дочитало конфигурации карт Cal ID.
    const mapConfigs = this.startAppResponseWait(
      data.api.mapConfigs,
      undefined,
      data.fileTransferTimeoutMs,
    );
    await this.openRoute(data.routes.publicRoot);
    await this.checkText(this.activeProfileTab, data.publicTab);
    await this.hover(this.calIdRow);
    await this.click(this.addProfileButton);
    await this.checkText(this.activeTitle, data.stepTitles.review);
    const configs = await mapConfigs();
    await test.step(`Дождаться загрузки конфигураций [путь=${data.api.mapConfigs}]`, () =>
      configs.finished());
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
    const created = this.startAppResponseWait(
      data.api.createProfile,
      'POST',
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
   * Удаляет профиль строки через 3dot → "Delete" и кнопку "Delete" окна "DELETE 1 ITEM".
   * @param row Строка профиля в папке Cal ID.
   */
  async deleteProfileRow(row: Locator): Promise<void> {
    await this.hover(row);
    await this.click(this.getMenuButton(row));
    await this.click(this.getRowMenuItem(row, data.options.delete));
    await this.checkText(this.deleteModalTitle, data.deleteModalTitle);
    const deleted = this.startAppResponseWait(data.api.deleteItems, 'DELETE', data.deleteTimeoutMs);
    await this.click(this.deleteModalButton);
    const response = await deleted();
    await this.checkEqual(response.ok(), true, 'удаление профиля принято стендом');
    await this.waitFor(row, 'detached');
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete". Профиль ищется на вкладках
   * PUBLIC и DRAFT; если его нет ни там, ни там, ничего не делает.
   * @param page Страница сессии владельца.
   * @param id Идентификатор профиля, созданного тестом.
   */
  async deleteOwnProfileById(page: Page, id: number): Promise<void> {
    const menuButton = page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
    for (const folder of ['public', 'draft'] as const) {
      const route = folder === 'public' ? data.routes.publicFolder : data.routes.draftFolder;
      const path = `${route}/profile/${id}/info`;
      await test.step(`Открыть вкладку INFO своего профиля [путь=${path}]`, () =>
        page.goto(new URL(path, page.url()).href, { timeout: data.appLoadTimeoutMs }));
      const isFound = await Promise.race([
        menuButton.waitFor({ timeout: data.appLoadTimeoutMs }).then(() => true),
        page.waitForURL(/\/wp\/notFound/, { timeout: data.appLoadTimeoutMs }).then(() => false),
      ]).catch(() => false);
      if (!isFound) continue;
      await this.click(menuButton);
      const deleteItem = page.locator('app-context-menu-item', { hasText: data.options.delete });
      await this.click(deleteItem);
      const deleted = this.startAppResponseWait(
        data.api.deleteItems,
        'DELETE',
        data.deleteTimeoutMs,
      );
      await this.click(this.deleteModalButton);
      const response = await deleted();
      if (!response.ok()) throw new Error(`Удаление профиля ${id}: HTTP ${response.status()}`);
      return;
    }
  }

  /**
   * Удаляет OEM-профиль, созданный этим прогоном: из его строки на открытой странице папки, как в Cleanup
   * кейса, а если строки на экране нет — по id с вкладки INFO.
   */
  async deleteOemProfile(): Promise<void> {
    if (!this.caseSessionReady || this.page.isClosed() || this.oemProfileId === undefined) return;
    const id = this.oemProfileId;
    const row = this.getProfileRowById(id);
    if ((await row.count()) > 0) await this.deleteProfileRow(row);
    else await this.deleteOwnProfileById(this.page, id);
    this.oemProfileId = undefined;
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
   * Выполняет Preconditions: вход техником A, скачивание ECM-файла, создание OEM-профиля
   * и открытие папки Cal ID F_SUPERDUTY_1112_67LCA на PUBLIC со строками обоих профилей кейса.
   */
  async prepareOpenInEditorCase(): Promise<void> {
    await this.logIn();
    this.caseSessionReady = true;
    await this.saveEcmFile();
    await this.createOemProfile();
    await this.openFolderAtRow('public', this.oemProfileRow);
    if (!(await this.scrollToListRow(this.editableRow)))
      throw new Error(`Нет строки ${data.editableProfileName} в PUBLIC ${data.calId}`);
    await this.checkElementCount(this.editableRowsByName, 1);
    await this.checkElementCount(this.openDropdowns, 0);
  }

  /**
   * Выполняет Cleanup: закрывает дропдаун меню 3dot, удаляет OEM-профиль и скачанный файл.
   */
  async cleanUpOpenInEditorCase(): Promise<void> {
    await cleanUpAll([
      () => this.closeMenus(),
      () => this.deleteOemProfile(),
      () => this.deleteDownloadedFiles(),
    ]);
  }

  /**
   * Наводит курсор на строку профиля, проверяет кнопку 3dot (1.1) и открывает дропдаун.
   * @param row Строка профиля.
   */
  async openRowMenu(row: Locator): Promise<void> {
    await this.scrollToListRow(row);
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
