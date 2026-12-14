import { type Locator } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_COPY_MODAL as data } from '../testdata/ecuProfileCopyModal.w8.js';
import { EcuProfileSingleOemPage } from './EcuProfileSingleOemPage.w8.js';

type CopyModalFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCopyModalFixtures.w8.js').test>[2]
>[0];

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
 * Только действия пользователя в UI: строки ищутся прокруткой списка, id берутся из test-id строк и ответов
 * стенда на запросы самого приложения, уборка удаляет по id только профиль этого прогона.
 */
export class EcuProfileCopyModalPage extends EcuProfileSingleOemPage {
  /** Id редактируемого профиля "AAT-REAL ECMTCM 1" (из test-id его строки в папке Cal ID). */
  private editableProfileId: number | undefined;

  /**
   * Находит строку профиля в списке папки Cal ID по id.
   * @param id Идентификатор профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRowById(id: number): Locator {
    return this.page.locator(`app-table-body-row[test-id="ecu_profile_id_${id}"]`);
  }

  /**
   * Находит строку созданного public OEM-профиля кейса в папке Cal ID.
   * @returns Локатор строки таблицы.
   */
  get oemRow(): Locator {
    if (this.createdProfileId === undefined)
      throw new Error(`Профиль ${data.oemProfileName} не создан`);
    return this.getProfileRowById(this.createdProfileId);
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
   * Находит id "AAT-REAL ECMTCM 1" по test-id его строки (папка открывается у строки) и запоминает его:
   * этот же профиль — источник ECM-файла и редактируемый профиль кейса.
   * @returns Идентификатор профиля "AAT-REAL ECMTCM 1".
   */
  override async findSourceProfileId(): Promise<number> {
    const id = await super.findSourceProfileId();
    this.editableProfileId = id;
    return id;
  }

  /**
   * Создаёт public OEM-профиль кейса визардом "Add ECU Profile" строки Cal ID таблицы PUBLIC: имя с меткой
   * прогона, только ECM-файл с ответом "Yes"; при одном OEM-файле "Create" на шаге "4. Add details".
   * Id профиля берётся из ответа стенда на "Create", который отправило приложение; public — по URL INFO.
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
    await this.click(this.ecmOemYesRadio.locator('label'));
    await this.checkClass(this.ecmOemYesRadio.locator('.dot'), /\bchecked\b/);
    await this.openWizardStep('Next', data.stepTitles.details);
    await this.createProfileFromWizard();
    // OEM-профиль создан public: открылась его вкладка INFO на вкладке PUBLIC.
    await this.checkUrl(this.page, data.routes.infoPage);
    const openedId = Number(data.routes.infoPage.exec(this.page.url())?.[1]);
    if (this.createdProfileId === undefined && openedId > 0) this.createdProfileId = openedId;
    await this.checkEqual(openedId, this.createdProfileId, 'открыт созданный OEM-профиль');
    await this.checkElementCount(this.profileTypeRows, 1);
    await this.checkText(this.profileTypeRows.locator('app-ecu-profile-type'), /OEM/);
  }

  /**
   * Проверяет данные кейса: "AAT-REAL ECMTCM 1" — public редактируемый профиль. Открывает его вкладку INFO
   * на вкладке PUBLIC и читает ответ стенда на запрос карточки, который отправило само приложение.
   */
  async checkEditableProfile(): Promise<void> {
    const id = this.editableProfileId;
    if (id === undefined)
      throw new Error(`Данные кейса: нет "${data.editableProfileName}" в PUBLIC ${data.calId}`);
    const cardPath = `${data.api.createProfile}/${id}`.toLowerCase();
    let body: Promise<{ isEditableProprietary?: boolean; isDraft?: boolean }> | undefined;
    const loaded = this.startSlowResponseWait(
      cardPath,
      (response) => {
        const isCard =
          response.request().method() === 'GET' &&
          new URL(response.url()).pathname.toLowerCase() === cardPath;
        if (isCard && !body) {
          body = response.json() as Promise<{ isEditableProprietary?: boolean; isDraft?: boolean }>;
          body.catch(() => undefined);
        }
        return isCard;
      },
      data.loadTimeoutMs,
    );
    await this.openRoute(`${data.routes.publicFolder}/profile/${id}/info`);
    const response = await loaded();
    await this.checkEqual(response.ok(), true, `карточка "${data.editableProfileName}" загружена`);
    const card = (await body) ?? {};
    await this.checkEqual(
      card.isEditableProprietary,
      true,
      `данные кейса: "${data.editableProfileName}" редактируемый`,
    );
    await this.checkEqual(
      card.isDraft,
      false,
      `данные кейса: "${data.editableProfileName}" public`,
    );
  }

  /**
   * Открывает папку Cal ID вкладки PUBLIC сразу у строки OEM-профиля кейса (сортировка по имени по убыванию)
   * и догружает порции до строк обоих профилей.
   */
  async openPublicCalIdFolder(): Promise<void> {
    await this.openFolderAtRow('public', this.oemRow);
    await this.scrollToListRow(this.editableRow);
    await this.waitFor(this.oemRow);
    await this.waitFor(this.editableRow);
  }

  /**
   * Наводит курсор на строку профиля и нажимает кнопку 3dot; дожидается дорисованного дропдауна
   * (виден последний пункт "Delete").
   * @param row Строка профиля.
   */
  async openRowMenu(row: Locator): Promise<void> {
    await this.scrollToListRow(row);
    await row.scrollIntoViewIfNeeded();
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
   * Выполняет Preconditions: вход техником A, ECM-файл из "AAT-REAL ECMTCM 1" (id его строки запоминается),
   * проверка редактируемости "AAT-REAL ECMTCM 1", public OEM-профиль кейса, затем папка Cal ID вкладки PUBLIC
   * с обоими профилями; дропдауны закрыты.
   */
  async prepareCopyModalCase(): Promise<void> {
    await this.logIn();
    this.sessionReady = true;
    await this.saveEcmFile();
    await this.checkEditableProfile();
    await this.createCaseOemProfile();
    await this.openPublicCalIdFolder();
    await this.waitFor(this.openDropdowns, 'detached');
  }

  /**
   * Выполняет Cleanup: закрывает окно копирования без создания копии и меню, удаляет по id OEM-профиль
   * этого прогона и скачанный файл.
   */
  async cleanUpCopyModalCase(): Promise<void> {
    await cleanUpAll([
      () => this.closeCopyModal(),
      () => this.closeMenus(),
      () => this.deleteCreatedProfile(),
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
