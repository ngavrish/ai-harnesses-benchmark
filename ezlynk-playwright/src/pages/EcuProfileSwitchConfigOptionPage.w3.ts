import { test, type Download, type Locator, type Page, type Response } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { expect } from '../uiFixtures.w3.js';
import { ECU_PROFILE_SWITCH_CONFIG_OPTION as data } from '../testdata/ecuProfileSwitchConfigOption.w3.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w3.js';

type SwitchConfigOptionFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileSwitchConfigOptionFixtures.w3.js').test>[2]
>[0];

type ProfileFolder = 'public' | 'draft';

type CaseProfile = { name: string; owner: string };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Раздел "ECU Profiles": опция "Switch configuration" в меню 3dot собственных редактируемых профилей
 * "AAT-REAL ECMTCM 1" (PUBLIC) и "AAT-REAL AA-900675 copy" (DRAFT) папки Cal ID F_SUPERDUTY_1112_67LCA
 * и её отсутствие у OEM-профиля "AA-900308 OEM" и профиля техника B "AAT-REAL B rated"; OEM-профиль
 * создаётся визардом "Add ECU Profile" только с ECM-файлом. Все данные берутся с экрана: строки ищутся
 * прокруткой таблицы, id — из атрибута test-id строки или из ответа стенда на "Create", отправленного
 * самим приложением.
 */
export class EcuProfileSwitchConfigOptionPage extends EcuProfileBinaryDownloadPage {
  /** Вход выполнен: без него уборка на стенде невозможна. */
  private caseSessionReady = false;

  /** Id профилей кейса, прочитанные из test-id их строк. */
  private readonly caseProfileIds = new Map<string, number>();

  private oemProfileId: number | undefined;

  private ecmDownload: Download | undefined;

  /**
   * Возвращает имя OEM-профиля кейса AA-900308-001 с меткой варианта и номером повтора.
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
   * Находит строку собственного редактируемого public-профиля кейса в папке Cal ID вкладки PUBLIC.
   * @returns Локатор строки "AAT-REAL ECMTCM 1".
   */
  get ownPublicRow(): Locator {
    return this.getCaseRow(data.ownPublicProfile.name);
  }

  /**
   * Находит строку public-профиля техника B в папке Cal ID вкладки PUBLIC.
   * @returns Локатор строки "AAT-REAL B rated".
   */
  get foreignPublicRow(): Locator {
    return this.getCaseRow(data.foreignPublicProfile.name);
  }

  /**
   * Находит строку собственного draft-профиля кейса в папке Cal ID вкладки DRAFT.
   * @returns Локатор строки "AAT-REAL AA-900675 copy".
   */
  get draftRow(): Locator {
    return this.getCaseRow(data.draftProfile.name);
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
      hasText: formatExactText(data.lastMenuItem),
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
   * Находит заголовок портала в шапке: клик по нему закрывает дропдаун (Escape не закрывает).
   * @returns Локатор заголовка портала.
   */
  get portalTitle(): Locator {
    return this.page.locator('app-portal-title');
  }

  /**
   * Находит строки профилей с точным именем в таблице папки.
   * @param name Имя ECU-профиля.
   * @returns Локатор строк таблицы.
   */
  getRowsByName(name: string): Locator {
    return this.tableRows.filter({
      has: this.page.locator('.profile-name-link', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит строку профиля кейса по id, прочитанному из test-id его строки.
   * @param name Имя ECU-профиля из данных кейса.
   * @returns Локатор строки таблицы.
   */
  getCaseRow(name: string): Locator {
    const id = this.caseProfileIds.get(name);
    if (id === undefined) throw new Error(`Профиль ${name} не найден в папке ${data.calId}`);
    return this.getProfileRowById(id);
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
   * Находит дропдаун меню 3dot в строке профиля.
   * @param row Строка профиля.
   * @returns Локатор контейнера дропдауна.
   */
  getDropdown(row: Locator): Locator {
    return row.locator('app-ecu-profile-context-menu .dropdown-container');
  }

  /**
   * Находит название компании владельца в столбце "Owner" строки профиля.
   * @param row Строка профиля.
   * @returns Локатор названия компании.
   */
  getOwnerCompany(row: Locator): Locator {
    return row.locator('app-ecu-profile-owner > .overflow-ellipsis');
  }

  /**
   * Находит плашки "NOT EDITABLE" под названием профиля в строке таблицы.
   * @param row Строка профиля.
   * @returns Локатор плашек.
   */
  getNotEditableBadges(row: Locator): Locator {
    return row.locator('.badges-container app-badge').filter({ hasText: data.notEditableBadge });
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
   * Находит на открытой странице папки единственную строку профиля кейса с данным именем (догружая
   * порции прокруткой) и запоминает его id из test-id строки.
   * @param name Имя профиля из данных кейса.
   */
  async saveCaseProfileId(name: string): Promise<void> {
    const rows = this.getRowsByName(name);
    if (!(await this.scrollToListRow(rows)))
      throw new Error(`Данные кейса: нет профиля "${name}" в папке ${data.calId}`);
    await this.checkElementCount(rows, 1);
    this.caseProfileIds.set(name, await this.readRowProfileId(rows));
  }

  /**
   * Проверяет, что в столбце "Owner" строки профиля указана ожидаемая компания.
   * @param row Строка профиля.
   * @param profile Имя профиля и компания владельца из данных кейса.
   */
  async validateOwner(row: Locator, profile: CaseProfile): Promise<void> {
    await this.waitFor(this.getOwnerCompany(row));
    await test.step(`Проверить владельца профиля кейса [профиль=${profile.name}, владелец=${profile.owner}]`, async () => {
      const owner = ((await this.getOwnerCompany(row).textContent()) ?? '').trim();
      if (owner !== profile.owner)
        throw new Error(
          `Данные кейса: владелец "${profile.name}" — "${owner}", а не "${profile.owner}"`,
        );
    });
  }

  /**
   * Проверяет по строке таблицы, что профиль кейса редактируемый: плашки "NOT EDITABLE" под его
   * названием нет.
   * @param name Имя профиля кейса с сохранённым id.
   */
  async validateEditable(name: string): Promise<void> {
    const row = this.getCaseRow(name);
    await this.waitFor(row.locator('.profile-name-link'));
    await test.step(`Проверить редактируемость профиля кейса [профиль=${name}, плашка=${data.oemBadge}, локатор=${row}]`, async () => {
      const badges = await this.getNotEditableBadges(row).count();
      if (badges !== 0) throw new Error(`Данные кейса: у "${name}" есть плашка ${data.oemBadge}`);
    });
  }

  /**
   * Проверяет единственную плашку "NOT EDITABLE" в строке созданного OEM-профиля кейса.
   */
  async validateCaseOemBadge(): Promise<void> {
    await this.waitFor(this.getNotEditableBadges(this.oemProfileRow).first());
    await test.step(`Проверить плашку OEM-профиля кейса [профиль=${data.oemProfileName}, плашка=${data.oemBadge}]`, async () => {
      const badges = await this.getNotEditableBadges(this.oemProfileRow).count();
      if (badges !== 1)
        throw new Error(
          `Данные кейса: у "${data.oemProfileName}" плашек ${data.oemBadge}: ${badges}`,
        );
    });
  }

  /**
   * Находит "AAT-REAL ECMTCM 1" в папке Cal ID PUBLIC, запоминает его id и скачивает его ECM-файл
   * F1112C67E.bin со вкладки "BINARIES & CONFIGURATIONS" (замена файла "AAT-PREP SD OEM ECM.bin" из
   * заявки PREP-FILE-1).
   */
  async saveEcmFile(): Promise<void> {
    await this.restoreAccountPasswordMethod();
    const ownRows = this.getRowsByName(data.ownPublicProfile.name);
    await this.openFolderAtRow('public', ownRows);
    await this.saveCaseProfileId(data.ownPublicProfile.name);
    const ownId = this.caseProfileIds.get(data.ownPublicProfile.name);
    await this.openRoute(`${data.routes.publicFolder}/profile/${ownId}/files`);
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
   * Создаёт OEM-профиль "AA-900308 OEM" из ECM-файла через "Add ECU Profile" строки Cal ID таблицы
   * PUBLIC и запоминает его id из ответа стенда на "Create". Если на шаге "Add details" стенд сразу
   * показывает "Create", шага "Create as" нет.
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
   * Открывает папку Cal ID вкладки DRAFT у строки собственного draft-профиля кейса; при первом
   * открытии запоминает его id из test-id строки.
   */
  async openDraftCalIdFolder(): Promise<void> {
    const name = data.draftProfile.name;
    if (this.caseProfileIds.has(name)) {
      await this.openFolderAtRow('draft', this.draftRow);
      return;
    }
    await this.openFolderAtRow('draft', this.getRowsByName(name));
    await this.saveCaseProfileId(name);
  }

  /**
   * Удаляет профиль строки через 3dot → "Delete" и кнопку "Delete" окна "DELETE 1 ITEM".
   * @param row Строка профиля в папке Cal ID.
   */
  async deleteProfileRow(row: Locator): Promise<void> {
    await this.hover(row);
    await this.click(this.getMenuButton(row));
    await this.click(
      this.getDropdown(row)
        .locator('app-context-menu-item')
        .filter({ hasText: formatExactText(data.lastMenuItem) }),
    );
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
      const deleteItem = page
        .locator('app-context-menu-item')
        .filter({ hasText: formatExactText(data.lastMenuItem) });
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
   * Удаляет OEM-профиль, созданный этим прогоном, как в Cleanup кейса: из его строки на странице папки
   * Cal ID вкладки PUBLIC; если строку найти не удалось — по id с вкладки INFO.
   */
  async deleteOemProfile(): Promise<void> {
    if (!this.caseSessionReady || this.page.isClosed() || this.oemProfileId === undefined) return;
    const id = this.oemProfileId;
    const row = this.getProfileRowById(id);
    if (!(await row.count())) await this.openFolderAtRow('public', row).catch(() => undefined);
    if (await row.count()) await this.deleteProfileRow(row);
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
   * Выполняет Preconditions: вход техником A, ECM-файл, OEM-профиль кейса, проверка draft-профиля
   * (владелец, редактируемость) в папке Cal ID вкладки DRAFT, затем папка Cal ID вкладки PUBLIC с
   * "AAT-REAL ECMTCM 1" (владелец, редактируемость), "AAT-REAL B rated" (владелец — техник B,
   * редактируемость) и OEM-профилем (владелец, плашка "NOT EDITABLE"); дропдауны закрыты.
   */
  async prepareSwitchConfigOptionCase(): Promise<void> {
    await this.logIn();
    this.caseSessionReady = true;
    await this.saveEcmFile();
    await this.createOemProfile();
    await this.openDraftCalIdFolder();
    await this.validateOwner(this.draftRow, data.draftProfile);
    await this.validateEditable(data.draftProfile.name);
    await this.openFolderAtRow('public', this.oemProfileRow);
    for (const profile of [data.ownPublicProfile, data.foreignPublicProfile]) {
      await this.saveCaseProfileId(profile.name);
      await this.validateOwner(this.getCaseRow(profile.name), profile);
      await this.validateEditable(profile.name);
    }
    await this.validateOwner(this.oemProfileRow, {
      name: data.oemProfileName,
      owner: data.oemProfileOwner,
    });
    await this.validateCaseOemBadge();
    await test.step(`Дождаться закрытых дропдаунов [локатор=${this.openDropdowns}]`, async () => {
      await this.openDropdowns.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Проверяет, что после наведения курсора рядом с записью видна кнопка 3dot (пункт 1.1).
   * @param row Строка профиля.
   * @param profileName Имя профиля строки.
   */
  checkMenuButton(row: Locator, profileName: string): Promise<void> {
    return this.verify(
      `Проверить кнопку 3dot записи [профиль=${profileName}, локатор=${this.getMenuButton(row)}]`,
      async () => {
        await expect(this.getMenuButton(row)).toBeVisible();
      },
      data.expected.menuButton,
    );
  }

  /**
   * Проверяет, есть ли опция "Switch configuration" в дропдауне меню 3dot; отсутствие проверяется
   * только после появления последнего пункта меню "Delete".
   * @param dropdown Контейнер дропдауна.
   * @param profileName Имя профиля, чьё меню открыто.
   * @param present Должна ли опция отображаться.
   * @param expectedResult Пункт Expected results кейса.
   */
  checkSwitchConfigItem(
    dropdown: Locator,
    profileName: string,
    present: boolean,
    expectedResult: string,
  ): Promise<void> {
    return this.verify(
      `Проверить опцию в дропдауне [профиль=${profileName}, опция=${data.switchConfigOption}, отображается=${present}]`,
      async () => {
        // Дропдаун дорисован, когда показан последний пункт меню любого профиля — "Delete".
        const items = dropdown.locator('app-context-menu-item');
        await expect(
          items.filter({ hasText: formatExactText(data.lastMenuItem) }),
          `Пункт ${data.lastMenuItem} в дропдауне ${dropdown}`,
        ).toBeVisible();
        if (present) {
          await expect(
            items.filter({ hasText: formatExactText(data.switchConfigOption) }),
            `Пункт ${data.switchConfigOption} в дропдауне ${dropdown}`,
          ).toBeVisible();
          return;
        }
        const titles = await items.evaluateAll((elements) =>
          elements.map((element) => (element as HTMLElement).innerText.trim()),
        );
        expect(titles, `Пункты дропдауна профиля ${profileName}`).not.toContain(
          data.switchConfigOption,
        );
      },
      expectedResult,
    );
  }

  /**
   * Сценарий AA-900308-001: ховер по "AAT-REAL ECMTCM 1", "AA-900308 OEM" и "AAT-REAL B rated" на
   * вкладке PUBLIC и по "AAT-REAL AA-900675 copy" на вкладке DRAFT показывает кнопку 3dot; опция
   * "Switch configuration" есть в дропдауне собственных редактируемых профилей и отсутствует у OEM и
   * профиля техника B. Switch configuration не выполняется; дропдаун draft-профиля закрывает Cleanup.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSwitchConfigOption({
    switchConfigOptionPage: page,
    expectedResult,
  }: SwitchConfigOptionFixtures): Promise<void> {
    const publicProfiles: [Locator, string, boolean][] = [
      [page.ownPublicRow, data.ownPublicProfile.name, true],
      [page.oemProfileRow, data.oemProfileName, false],
      [page.foreignPublicRow, data.foreignPublicProfile.name, false],
    ];
    for (const [row, name, present] of publicProfiles) {
      // Шаг 1: навести курсор на профиль на вкладке PUBLIC.
      await page.scrollToListRow(row);
      await page.hover(row);
      await page.checkMenuButton(row, name);

      // Шаг 2: нажать кнопку 3dot профиля.
      await page.click(page.getMenuButton(row));
      await page.checkVisibility(page.getDropdown(row));
      await page.checkSwitchConfigItem(page.getDropdown(row), name, present, expectedResult);
      await page.closeMenus();
    }

    // Шаг 1: навести курсор на собственный draft-профиль в той же папке Cal ID вкладки DRAFT.
    await page.openDraftCalIdFolder();
    await page.hover(page.draftRow);
    await page.checkMenuButton(page.draftRow, data.draftProfile.name);

    // Шаг 2: нажать кнопку 3dot draft-профиля.
    await page.click(page.getMenuButton(page.draftRow));
    await page.checkVisibility(page.getDropdown(page.draftRow));
    await page.checkSwitchConfigItem(
      page.getDropdown(page.draftRow),
      data.draftProfile.name,
      true,
      expectedResult,
    );
  }
}
