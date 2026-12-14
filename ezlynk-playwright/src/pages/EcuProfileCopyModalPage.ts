import { test, type Locator } from '@playwright/test';
import { expect } from '../uiFixtures.js';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_COPY_MODAL as data } from '../testdata/ecuProfileCopyModal.js';
import { isRunName } from '../testdata/runData.js';
import { EcuProfileSingleOemPage } from './EcuProfileSingleOemPage.js';

type CopyModalFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCopyModalFixtures.js').test>[2]
>[0];

type ProfileFolder = keyof typeof data.api.folderLists;

type RootProfile = { folder: ProfileFolder; id: number; name: string };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Меню 3dot строк public-профилей папки Cal ID F_SUPERDUTY_1112_67LCA и окно "Create a copy" (кейс AA-900477-001):
 * public OEM-профиль кейса создаётся визардом "Add ECU Profile" с одним ECM-файлом, редактируемый — "AAT-REAL ECMTCM 1".
 */
export class EcuProfileCopyModalPage extends EcuProfileSingleOemPage {
  /** Вход выполнен: без него уборка на стенде невозможна. */
  private caseSessionReady = false;

  /** Id созданного OEM-профиля кейса. */
  private caseOemProfileId: number | undefined;

  /** Id редактируемого профиля "AAT-REAL ECMTCM 1" в корне PUBLIC. */
  private editableProfileId: number | undefined;

  /**
   * Находит строку созданного public OEM-профиля кейса в папке Cal ID.
   * @returns Локатор строки таблицы.
   */
  get oemRow(): Locator {
    if (this.caseOemProfileId === undefined)
      throw new Error(`Профиль ${data.oemProfileName} не создан`);
    return this.getProfileRowById(this.caseOemProfileId);
  }

  /**
   * Находит строку public редактируемого профиля "AAT-REAL ECMTCM 1" в папке Cal ID.
   * @returns Локатор строки таблицы.
   */
  get editableRow(): Locator {
    if (this.editableProfileId === undefined)
      throw new Error(`Профиль ${data.editableProfileName} не найден в PUBLIC ${data.calId}`);
    return this.getProfileRowById(this.editableProfileId);
  }

  /**
   * Находит строки таблицы папки Cal ID.
   * @returns Локатор строк таблицы.
   */
  get folderRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит открытые дропдауны меню 3dot профилей в строках таблицы папки.
   * @returns Локатор контейнеров дропдаунов.
   */
  get openDropdowns(): Locator {
    return this.page.locator('app-table-body-row app-ecu-profile-context-menu .dropdown-container');
  }

  /**
   * Находит заголовок портала в шапке: клик по нему закрывает дропдаун меню 3dot.
   * @returns Локатор заголовка портала.
   */
  get portalTitle(): Locator {
    return this.page.locator('app-portal-title');
  }

  /**
   * Находит заголовок окна "Create a copy"; хост окна стенд считает скрытым.
   * @returns Локатор заголовка окна копирования.
   */
  get copyModalTitle(): Locator {
    return this.page
      .locator(`${data.copyModal} app-modal-title .title`)
      .filter({ hasText: data.copyModalTitle });
  }

  /**
   * Находит крестик закрытия окна "Create a copy".
   * @returns Локатор кнопки закрытия.
   */
  get copyModalCloseButton(): Locator {
    return this.page.locator(`${data.copyModal} app-modal-close-button`);
  }

  /**
   * Находит кнопку с иконкой 3dot в строке профиля.
   * @param row Строка профиля.
   * @returns Локатор кнопки меню.
   */
  getRowMenuButton(row: Locator): Locator {
    return row.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Находит дропдаун меню 3dot в строке профиля.
   * @param row Строка профиля.
   * @returns Локатор контейнера дропдауна.
   */
  getRowDropdown(row: Locator): Locator {
    return row.locator('app-ecu-profile-context-menu .dropdown-container');
  }

  /**
   * Находит пункт дропдауна меню 3dot по точному тексту.
   * @param dropdown Контейнер дропдауна.
   * @param text Текст пункта.
   * @returns Локатор пункта меню.
   */
  getDropdownItem(dropdown: Locator, text: string): Locator {
    return dropdown.locator('app-context-menu-item').filter({ hasText: formatExactText(text) });
  }

  /**
   * Читает все профили корня Cal ID вкладки PUBLIC или DRAFT через API стенда.
   * @param folder Вкладка папки.
   * @returns Папка, id и имя каждого профиля.
   */
  async readRootProfiles(folder: ProfileFolder): Promise<RootProfile[]> {
    const path = data.api.folderLists[folder];
    const profiles = await test.step(`Прочитать профили корня Cal ID [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Список профилей: HTTP ${response.status}`);
        const body = (await response.json()) as {
          profiles?: Array<{ id: number; name: string }>;
        };
        return body.profiles ?? [];
      }, path));
    return profiles.map((profile) => ({ folder, id: profile.id, name: profile.name }));
  }

  /**
   * Находит в PUBLIC и DRAFT профили кейса этого прогона ("AA-900477 OEM" с меткой прогона).
   * @returns Профили кейса.
   */
  async readRunProfiles(): Promise<RootProfile[]> {
    const found: RootProfile[] = [];
    for (const folder of ['public', 'draft'] as const)
      for (const profile of await this.readRootProfiles(folder))
        if (profile.name === data.oemProfileName && isRunName(profile.name)) found.push(profile);
    return found;
  }

  /**
   * Удаляет профили кейса этого прогона через 3dot → "Delete" на вкладке INFO и проверяет, что их не осталось.
   */
  async deleteRunProfiles(): Promise<void> {
    if (!this.caseSessionReady) return;
    for (const profile of await this.readRunProfiles()) await this.deleteProfileFromInfo(profile);
    const remaining = await this.readRunProfiles();
    await this.checkEqual(remaining.length, 0, 'профилей кейса после удаления');
  }

  /**
   * Создаёт public OEM-профиль кейса визардом "Add ECU Profile" строки Cal ID таблицы PUBLIC: имя с меткой
   * прогона, только ECM-файл с ответом "Yes"; при одном OEM-файле "Create" на шаге "4. Add details".
   */
  async createCaseOemProfile(): Promise<void> {
    await this.openPublicCalIdTable();
    await this.trackMapConfigs();
    await this.click(this.addProfileButton);
    await this.waitFor(this.activeTitle);
    await this.waitForMapConfigs();
    await this.openWizardStep('Next', data.stepTitles.name);
    const nameInput = this.activeStep.locator('input[formcontrolname="name"]');
    await this.fill(nameInput, data.oemProfileName);
    await this.checkValue(nameInput, data.oemProfileName);
    await this.openWizardStep('Next', data.stepTitles.upload);
    await this.selectEcmFile();
    const oemYes = this.ecmUploadBlock.locator('.oem app-radio').filter({ hasText: data.oemYes });
    await this.click(oemYes.locator('label'));
    await this.checkClass(oemYes.locator('.dot'), /\bchecked\b/);
    await this.openWizardStep('Next', data.stepTitles.details);
    const created = this.startSlowResponseWait(
      data.api.createProfile,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.createProfile,
      data.fileTransferTimeoutMs,
    );
    await this.click(this.getActiveButton('Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание OEM-профиля принято стендом');
    const body = (await response.json()) as { id: number; isDraft?: boolean };
    this.caseOemProfileId = body.id;
    await this.checkEqual(body.isDraft, false, 'OEM-профиль создан public');
    await this.checkUrl(this.page, data.routes.infoPage);
    await this.checkElementCount(this.profileTypeRows, 1);
    await this.checkText(this.profileTypeRows.locator('app-ecu-profile-type'), /OEM/);
  }

  /**
   * Находит "AAT-REAL ECMTCM 1" в корне PUBLIC и проверяет через карточку профиля, что он public и редактируемый.
   */
  async findEditableProfile(): Promise<void> {
    const matches = (await this.readRootProfiles('public')).filter(
      (profile) => profile.name === data.editableProfileName,
    );
    const [match] = matches;
    if (!match || matches.length !== 1)
      throw new Error(
        `Данные кейса: профилей "${data.editableProfileName}" в PUBLIC ${data.calId}: ${matches.length}`,
      );
    this.editableProfileId = match.id;
    const path = `${data.api.createProfile}/${match.id}`;
    await test.step(`Проверить редактируемость профиля кейса [профиль=${data.editableProfileName}, путь=${path}]`, async () => {
      const response = await this.page.request.get(new URL(path, this.page.url()).href, {
        timeout: data.loadTimeoutMs,
      });
      if (!response.ok()) throw new Error(`Данные кейса: ${path} вернул ${response.status()}`);
      const card = (await response.json()) as {
        isEditableProprietary?: boolean;
        isDraft?: boolean;
      };
      if (card.isEditableProprietary !== true || card.isDraft !== false)
        throw new Error(
          `Данные кейса: "${data.editableProfileName}" isEditableProprietary=${card.isEditableProprietary}, isDraft=${card.isDraft}`,
        );
    });
  }

  /**
   * Открывает папку Cal ID вкладки PUBLIC и дожидается первой страницы таблицы.
   */
  async openPublicCalIdFolder(): Promise<void> {
    const listLoaded = this.startSlowResponseWait(
      data.api.publicList,
      (response) => new URL(response.url()).pathname === data.api.publicList && response.ok(),
      data.loadTimeoutMs,
    );
    await this.openRoute(data.routes.publicFolder);
    await listLoaded();
    await this.waitFor(this.folderRows.first());
  }

  /**
   * Прокручивает таблицу папки, пока бесконечная прокрутка не подгрузит строку профиля.
   * @param row Строка профиля.
   */
  async scrollToProfileRow(row: Locator): Promise<void> {
    await test.step(`Прокрутить таблицу до строки [локатор=${row}]`, async () => {
      await expect(async () => {
        if (!(await row.count())) {
          const last = this.folderRows.last();
          await last.scrollIntoViewIfNeeded();
          const box = await last.boundingBox();
          if (box) await this.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await this.page.mouse.wheel(0, data.scrollStepPx);
          await expect(row.first()).toBeAttached({ timeout: data.scrollWaitMs });
        }
        await row.scrollIntoViewIfNeeded();
      }).toPass({ timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Наводит курсор на строку профиля и нажимает кнопку 3dot; дожидается дорисованного дропдауна
   * (виден последний пункт "Delete").
   * @param row Строка профиля.
   */
  async openRowMenu(row: Locator): Promise<void> {
    await this.scrollToProfileRow(row);
    await this.hover(row);
    await this.click(this.getRowMenuButton(row));
    await this.waitFor(this.getDropdownItem(this.getRowDropdown(row), data.lastMenuItem));
  }

  /**
   * Закрывает открытый дропдаун меню 3dot кликом по заголовку портала; без открытого — ничего не делает.
   */
  async closeMenus(): Promise<void> {
    if (!(await this.openDropdowns.count())) return;
    await this.click(this.portalTitle);
    await this.waitFor(this.openDropdowns, 'detached');
  }

  /**
   * Закрывает окно "Create a copy" крестиком без создания копии; без открытого окна — ничего не делает.
   */
  async closeCopyModal(): Promise<void> {
    if (!(await this.copyModalTitle.count())) return;
    await this.click(this.copyModalCloseButton);
    await this.waitFor(this.copyModalTitle, 'detached');
  }

  /**
   * Выполняет Preconditions: вход техником A, уборка остатков прогона, ECM-файл, public OEM-профиль кейса,
   * проверка "AAT-REAL ECMTCM 1", затем папка Cal ID вкладки PUBLIC с обоими профилями; дропдауны закрыты.
   */
  async prepareCopyModalCase(): Promise<void> {
    await this.logIn();
    this.caseSessionReady = true;
    await this.deleteRunProfiles();
    await this.saveEcmFile();
    await this.createCaseOemProfile();
    await this.findEditableProfile();
    await this.openPublicCalIdFolder();
    await this.scrollToProfileRow(this.oemRow);
    await this.scrollToProfileRow(this.editableRow);
    await this.waitFor(this.openDropdowns, 'detached');
  }

  /**
   * Выполняет Cleanup: закрывает окно копирования без создания копии и меню, удаляет OEM-профиль и скачанный файл.
   */
  async cleanUpCopyModalCase(): Promise<void> {
    await cleanUpAll([
      () => this.closeCopyModal(),
      () => this.closeMenus(),
      () => this.deleteRunProfiles(),
      () => this.deleteDownloadedFiles(),
    ]);
  }

  /**
   * Сценарий AA-900477-001: 3dot public OEM-профиля — без "Copy"; 3dot "AAT-REAL ECMTCM 1" — с "Copy";
   * выбор "Copy" открывает окно "Create a copy" (закрывает его Cleanup фикстуры).
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCopyOption({
    copyModalPage: page,
    expectedResult,
  }: CopyModalFixtures): Promise<void> {
    // Шаг 1: 3dot в строке public OEM-профиля.
    await page.openRowMenu(page.oemRow);
    // 1.1: опции "Copy" нет (проверяется после появления последнего пункта "Delete").
    await page.checkElementCount(
      page.getDropdownItem(page.getRowDropdown(page.oemRow), data.copyOption),
      0,
      data.expected.oemNoCopy,
    );
    await page.closeMenus();

    // Шаг 2: 3dot в строке public редактируемого профиля.
    await page.openRowMenu(page.editableRow);
    const copyItem = page.getDropdownItem(page.getRowDropdown(page.editableRow), data.copyOption);
    // 2.1: опция "Copy" отображается.
    await page.checkVisibility(copyItem, data.expected.editableCopy);

    // Шаг 3: выбрать "Copy".
    await page.click(copyItem);
    // 3.1: открывается модальное окно "Create a copy".
    await page.checkVisibility(page.copyModalTitle, data.expected.copyModal);
    await page.checkText(page.copyModalTitle, data.copyModalTitle, expectedResult);
  }
}
