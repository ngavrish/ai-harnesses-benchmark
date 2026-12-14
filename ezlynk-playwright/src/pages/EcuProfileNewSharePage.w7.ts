import { test, type Locator, type Page, type Response } from '@playwright/test';
import { setTimeout as delay } from 'node:timers/promises';
import { ImapInbox, type MailMessage } from '../api/ImapInbox.w7.js';
import { ECU_PROFILE_NEW_SHARE as data } from '../testdata/ecuProfileNewShare.w7.js';
import { MethodTimeoutError } from '../ui/WebSynchronization.w7.js';
import { EcuProfileCanCommandPage } from './EcuProfileCanCommandPage.w7.js';
import type { ShareRecipientTechnician } from './ShareRecipientTechnician.w7.js';

type NewShareFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileNewShareFixtures.w7.js').test>[2]
>[0];

/** Профиль из ответа доступных для шаринга профилей. */
type AvailableProfile = {
  id: number;
  name: string;
  availableTiers?: { id: number; name: string }[];
};

/** Ответ POST /api/ecuProfileSharing/available/ecuProfiles. */
type AvailableItems = {
  highLevelScopeElementCount?: number;
  folders?: { id: number; name: string }[];
  ecuProfiles?: AvailableProfile[];
};

/** Тело запроса POST /api/ecuProfileSharing/available/ecuProfiles. */
type AvailableRequest = { folderId?: number | null; paging?: { skip?: number; take?: number } };

/** Ответ POST /api/ecuProfileSharing/uses: рейт-теги выбранных профилей. */
type UsesList = {
  items?: { ecuProfileRate?: { name?: string }; ecuProfileCount?: number; usesCount?: number }[];
};

/** Тир профиля из ответа listWithMap. */
type TierRecord = { id: number; name: string; mapCatalogIds?: number[] };

/** Элемент списка папки Cal ID. */
type ListItem = { id: number; name: string; parentId?: number | null };

/** Ответ GET списка папки Cal ID: папки и профили. */
type FolderList = { folders?: ListItem[]; profiles?: ListItem[] };

/** Строка "SHARED BY ME" из ответа списка шар. */
type SharedByMeList = { records?: { companyEmail?: string }[] };

/** Класс кнопки app-button в неактивном состоянии. */
const DISABLED_CLASS = /(^|\s)disabled(\s|$)/;

/** Класс кнопки app-button в активном состоянии. */
const ENABLED_CLASS = /^(?!.*(^|\s)disabled(\s|$)).*$/;

/** Класс отмеченной строки дерева шага "3. SELECT PROFILES". */
const CHECKED_CLASS = /(^|\s)_checked(\s|$)/;

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Вкладка "INFO" ECU-профиля техника A, его меню 3dot и визард "NEW SHARE"; для Preconditions —
 * первая шара получателю, папки кейса и перемещение профиля, для Cleanup — "Delete shares"
 * на странице "Sharing To Techs", возврат профиля в корень Cal ID и удаление папок.
 */
export class EcuProfileNewSharePage extends EcuProfileCanCommandPage {
  /** Email техника-получателя, подготовленного в отдельной сессии браузера. */
  recipientEmail = '';
  /** Имя папки кейса с профилем "AAT-REAL ECMTCM public". */
  readonly folderName: string;
  /** Имя пустой папки кейса. */
  readonly emptyFolderName: string;
  /** Папки корневой папки Cal ID техника A на момент Preconditions. */
  private rootFolders: string[] = [];
  /** Признак входа техником A: без него Cleanup на стороне техника A не выполняется. */
  protected loggedIn = false;
  /** Признак шар получателю, созданных кейсом; Cleanup удаляет их через "Delete shares". */
  protected sharesCreated = false;
  /** Время последнего нажатия "Share" по performance.now() браузера. */
  private lastShareAt: number | undefined;
  /** Идентификатор профиля "AAT-REAL ECMTCM public", найденный по имени. */
  private folderProfileId: number | undefined;
  /** Время начала теста: письма о шаре ищутся начиная с него. */
  private readonly startedAt = new Date();
  /** Почтовый ящик IMAP, куда приходят письма получателю. */
  private readonly inbox = new ImapInbox({
    host: data.readEnv('MAIL_IMAP_HOST'),
    user: data.readEnv('MAIL_IMAP_USER'),
    password: data.readEnv('MAIL_IMAP_PASSWORD'),
  });

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param repeatIndex Номер повтора теста; входит в имена папок кейса.
   */
  constructor(page: Page, repeatIndex: number) {
    super(page);
    this.folderName = data.getFolderName(repeatIndex);
    this.emptyFolderName = data.getEmptyFolderName(repeatIndex);
  }

  /**
   * Выполняет действие страницы; при таймауте добавляет в ошибку название действия и локатор,
   * иначе по отчёту гейта не понять, какой шаг кейса завис.
   * @param name Описание действия в отчёте.
   * @param operation Асинхронная операция.
   * @param delayBefore Нужно ли выдержать задержку перед действием.
   * @returns Результат операции.
   */
  protected override async performAction<T>(
    name: string,
    operation: () => Promise<T>,
    delayBefore = false,
  ): Promise<T> {
    try {
      return await super.performAction(name, operation, delayBefore);
    } catch (error) {
      if (error instanceof MethodTimeoutError)
        throw new MethodTimeoutError(`${error.message}: ${name}`, { cause: error });
      throw error;
    }
  }

  /**
   * Находит кнопку 3dot на вкладке "INFO" ECU-профиля.
   * @returns Локатор кнопки контекстного меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon').first();
  }

  /**
   * Находит окно визарда "NEW SHARE".
   * @returns Локатор окна визарда.
   */
  get wizard(): Locator {
    return this.page.locator('app-ecu-profile-create-share-wizard .modal-adaptive-content-holder');
  }

  /**
   * Находит заголовок визарда.
   * @returns Локатор заголовка "NEW SHARE".
   */
  get wizardTitle(): Locator {
    return this.wizard.locator('app-modal-title .title');
  }

  /**
   * Находит активный шаг в цепочке шагов визарда.
   * @returns Локатор названия текущего шага.
   */
  get activeBreadcrumb(): Locator {
    return this.wizard.locator('.modal-state-breadcrumb-active');
  }

  /**
   * Находит отображаемый шаг визарда.
   * @returns Локатор текущего шага.
   */
  get shareStep(): Locator {
    return this.wizard.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит кнопку "Next" текущего шага визарда.
   * @returns Локатор кнопки "Next".
   */
  get nextButton(): Locator {
    return this.wizard
      .locator('app-modal-footer app-button:visible')
      .filter({ hasText: /^\s*Next\s*$/ });
  }

  /**
   * Находит кнопку "Share" шага "4. ADD USES".
   * @returns Локатор кнопки "Share".
   */
  get shareButton(): Locator {
    return this.wizard
      .locator('app-modal-footer app-button:visible')
      .filter({ hasText: /^\s*Share\s*$/ });
  }

  /**
   * Находит глобальный спиннер приложения: пока он виден, клики перехватываются.
   * @returns Локатор спиннера.
   */
  get globalSpinner(): Locator {
    return this.page.locator('#scripts-loading-spinner-id .loading-spinner-container-new');
  }

  /**
   * Находит поле "Enter technician email".
   * @returns Локатор поля Email техника.
   */
  get technicianEmailInput(): Locator {
    return this.wizard.locator(`input[placeholder="${data.emailPlaceholder}"]`);
  }

  /**
   * Находит круглую иконку (!) в поле "Enter technician email".
   * @returns Локатор иконки ошибки.
   */
  get errorIcon(): Locator {
    return this.wizard.locator('app-field-error-handler app-tip-icon');
  }

  /**
   * Находит тултип иконки (!) поля "Enter technician email".
   * @returns Локатор содержимого тултипа.
   */
  get errorTip(): Locator {
    return this.wizard.locator('app-field-error-handler app-tip-content');
  }

  /**
   * Находит видимые пункты autocomplete-дропдауна поля "Enter technician email".
   * @returns Локатор пунктов дропдауна.
   */
  get autocompleteItems(): Locator {
    return this.wizard.locator('app-dropdown-items-container.open app-dropdown-item');
  }

  /**
   * Находит строки списка Cal ID шага "2. CHOOSE CAL ID".
   * @returns Локатор строк списка.
   */
  get calIdItems(): Locator {
    return this.shareStep.locator('li.state-choose-calId-item');
  }

  /**
   * Находит строку Cal ID по названию.
   * @param calId Название Cal ID.
   * @returns Локатор строки Cal ID.
   */
  getCalIdItem(calId: string): Locator {
    return this.calIdItems.filter({
      has: this.page.locator('.state-choose-calId-item__name', { hasText: buildExactText(calId) }),
    });
  }

  /**
   * Находит видимые иконки галочки в списке Cal ID.
   * @returns Локатор иконок галочки.
   */
  get calIdCheckmarks(): Locator {
    return this.calIdItems.locator('.wizard-row__checkmark img:visible');
  }

  /**
   * Находит строку профиля в дереве шага "3. SELECT PROFILES".
   * @param name Имя профиля.
   * @returns Локатор строки профиля.
   */
  getTreeProfile(name: string): Locator {
    return this.shareStep.locator(
      `li.ecu-profiles-and-folders-tree__row._ecu-profile[title="${name}"]`,
    );
  }

  /**
   * Находит строку папки в дереве шага "3. SELECT PROFILES".
   * @param name Имя папки.
   * @returns Локатор строки папки.
   */
  getTreeFolder(name: string): Locator {
    return this.shareStep.locator('li.ecu-profiles-and-folders-tree__row._folder').filter({
      has: this.page.locator('.ecu-profiles-and-folders-tree__line', {
        hasText: buildExactText(name),
      }),
    });
  }

  /**
   * Находит чекбокс строки дерева шага "3. SELECT PROFILES".
   * @param row Строка профиля или папки.
   * @returns Локатор метки чекбокса.
   */
  getTreeCheckbox(row: Locator): Locator {
    return row.locator('app-check-box label').first();
  }

  /**
   * Находит поле чекбокса строки дерева.
   * @param row Строка профиля или папки.
   * @returns Локатор input[type=checkbox].
   */
  getTreeCheckboxInput(row: Locator): Locator {
    return row.locator('app-check-box input[type="checkbox"]').first();
  }

  /**
   * Находит строки профилей, вложенные в строку папки дерева.
   * @param folder Строка папки.
   * @returns Локатор вложенных строк профилей.
   */
  getNestedProfiles(folder: Locator): Locator {
    return folder.locator('li.ecu-profiles-and-folders-tree__row._ecu-profile');
  }

  /**
   * Находит контрол выбора тира строки профиля.
   * @param name Имя профиля.
   * @returns Локатор контрола тира.
   */
  getTierControl(name: string): Locator {
    return this.getTreeProfile(name).locator('app-ecu-profile-tiers-list-for-sharing app-dropdown');
  }

  /**
   * Находит видимые пункты открытого дропдауна тира профиля.
   * @param name Имя профиля.
   * @returns Локатор пунктов дропдауна.
   */
  getTierOptions(name: string): Locator {
    return this.getTierControl(name).locator('app-dropdown-item:visible');
  }

  /**
   * Находит строку рейт-тега шага "4. ADD USES".
   * @param tag Имя рейт-тега.
   * @returns Локатор строки рейт-тега.
   */
  getUsesRow(tag: string): Locator {
    return this.shareStep.locator('li.state-add-uses-item').filter({
      has: this.page.locator('app-rate-label-name', { hasText: buildExactText(tag) }),
    });
  }

  /**
   * Находит значение "Uses left:" строки рейт-тега.
   * @param tag Имя рейт-тега.
   * @returns Локатор значения.
   */
  getUsesLeft(tag: string): Locator {
    return this.getUsesRow(tag).locator(
      '.state-add-uses-item__uses-left .state-add-uses-item__uses-count',
    );
  }

  /**
   * Находит поле "Add uses:" строки рейт-тега.
   * @param tag Имя рейт-тега.
   * @returns Локатор поля ввода.
   */
  getAddUsesInput(tag: string): Locator {
    return this.getUsesRow(tag).locator('input[formcontrolname="usesToAdd"]');
  }

  /**
   * Находит текст ошибки рядом с кнопкой "Share".
   * @returns Локатор ошибки подвала визарда.
   */
  get footerError(): Locator {
    return this.shareStep.locator('app-modal-footer-error');
  }

  /**
   * Находит заголовки всплывающих уведомлений.
   * @returns Локатор заголовков уведомлений.
   */
  get notificationTitles(): Locator {
    return this.page.locator('app-notification-info .notification__title');
  }

  /**
   * Находит строку техника-получателя на вкладке "SHARED BY ME".
   * @returns Локатор строки таблицы.
   */
  get recipientShareRow(): Locator {
    return this.page.locator('app-table-body-row').filter({
      // Видимый Email обрезан многоточием; полный адрес — в атрибуте title.
      has: this.page.locator(`.technician-email [title="${this.recipientEmail}" i]`),
    });
  }

  /**
   * Находит окно подтверждения "DELETE SHARES".
   * @returns Локатор окна подтверждения.
   */
  get confirmModal(): Locator {
    return this.page.locator('app-confirm-modal .modal-adaptive-content-holder');
  }

  /**
   * Находит кнопку "+ New" в верхней правой части страницы папки Cal ID.
   * @returns Локатор кнопки.
   */
  get newButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит опцию открытого дропдауна "+ New" по тексту.
   * @param text Текст опции.
   * @returns Локатор опции.
   */
  findNewOption(text: string): Locator {
    return this.page
      .locator('.dropdown-container app-context-menu-item')
      .filter({ hasText: buildExactText(text) });
  }

  /**
   * Находит модальное окно "Create folder" по заголовку.
   * @returns Локатор окна.
   */
  get createFolderModal(): Locator {
    return this.page.locator('.modal-adaptive-content-holder').filter({
      has: this.page.locator('app-modal-title', { hasText: data.folders.createModalTitle }),
    });
  }

  /**
   * Находит поле "Folder name" окна "Create folder".
   * @returns Локатор поля ввода.
   */
  get folderNameInput(): Locator {
    return this.createFolderModal.locator(
      `input[placeholder="${data.folders.folderNamePlaceholder}"]`,
    );
  }

  /**
   * Находит кнопку "Create" окна "Create folder".
   * @returns Локатор кнопки.
   */
  get createButton(): Locator {
    return this.createFolderModal
      .locator('app-modal-footer app-button')
      .filter({ hasText: buildExactText(data.folders.createButton) });
  }

  /**
   * Находит строку папки таблицы по идентификатору.
   * @param id Идентификатор папки.
   * @returns Локатор строки таблицы.
   */
  findFolderRow(id: number): Locator {
    return this.page.locator(`app-table-body-row[test-id="ecu_folder_id_${id}"]`);
  }

  /**
   * Находит модальное окно "MOVE 1 ITEM TO".
   * @returns Локатор окна.
   */
  get moveModal(): Locator {
    return this.page.locator('.modal-adaptive-content-holder').filter({
      has: this.page.locator('app-modal-title', { hasText: data.folders.moveModalTitle }),
    });
  }

  /**
   * Находит заголовок окна перемещения.
   * @returns Локатор заголовка.
   */
  get moveModalTitle(): Locator {
    return this.moveModal.locator('app-modal-title .title');
  }

  /**
   * Находит корневую папку Cal ID в дереве окна перемещения.
   * @returns Локатор корня дерева.
   */
  get moveTreeRoot(): Locator {
    return this.moveModal.locator('app-tree-item .item.root');
  }

  /**
   * Находит доступную кнопку "Move" окна перемещения.
   * @returns Локатор кнопки.
   */
  get moveSubmitButton(): Locator {
    return this.moveModal
      .locator('app-modal-footer app-button:not(.disabled)')
      .filter({ hasText: buildExactText(data.folders.moveButton) });
  }

  /**
   * Находит папку дерева окна перемещения по имени.
   * @param name Имя папки.
   * @returns Локатор элемента дерева.
   */
  findTreeFolder(name: string): Locator {
    return this.moveModal
      .locator('app-tree-item .item')
      .filter({ has: this.page.locator(`.item-name[title="${name}"]`) });
  }

  /**
   * Подключает ожидание ответа списка корневой папки Cal ID до действия, которое его запрашивает.
   * @returns Ожидание ответа списка.
   */
  trackRootList(): Promise<Response> {
    const listed = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === data.api.list &&
          !url.searchParams.has('folderId') &&
          response.ok()
        );
      },
      { timeout: data.pageLoadTimeoutMs },
    );
    listed.catch(() => undefined);
    return listed;
  }

  /**
   * Дожидается ответа списка корневой папки и читает его папки.
   * @param pending Ожидание ответа, подключённое до действия.
   * @returns Папки корневой папки Cal ID.
   */
  async readRootFolders(pending: Promise<Response>): Promise<ListItem[]> {
    const response = await test.step(`Дождаться списка папки [путь=${data.api.list}]`, () =>
      pending);
    return ((await response.json()) as FolderList).folders ?? [];
  }

  /**
   * Открывает корневую папку Cal ID на вкладке PUBLIC.
   * @returns Папки корневой папки Cal ID.
   */
  async openCalIdRoot(): Promise<ListItem[]> {
    const listed = this.trackRootList();
    await this.openRoute(data.routes.calIdRoot);
    const folders = await this.readRootFolders(listed);
    await this.waitFor(this.newButton);
    return folders;
  }

  /**
   * Нажимает "+ New" и выбирает "Create folder".
   */
  async openCreateFolderModal(): Promise<void> {
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.click(this.newButton);
    await this.click(this.findNewOption(data.folders.createFolderOption));
  }

  /**
   * Вводит имя в "Folder name", нажимает "Create" и дожидается создания папки.
   * @param name Имя папки.
   */
  async submitFolder(name: string): Promise<void> {
    await this.fill(this.folderNameInput, name);
    const created = this.startApiWait('POST', data.api.createFolder);
    const listed = this.trackRootList();
    await this.click(this.createButton);
    await test.step(`Дождаться создания папки [путь=${data.api.createFolder}]`, () => created);
    await this.readRootFolders(listed);
  }

  /**
   * Удаляет папку из открытой таблицы через меню 3dot → "Delete" и "Delete" в окне подтверждения.
   * @param id Идентификатор папки.
   */
  async deleteFolderWithMenu(id: number): Promise<void> {
    const row = this.findFolderRow(id);
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.hover(row);
    await this.click(row.locator('app-ecu-profile-folder-context-menu .dropdown-icon'));
    await this.click(this.getMenuItem(data.folders.deleteOption));
    await this.checkText(
      this.page.locator('app-delete-ecu-item-modal app-modal-title'),
      data.folders.deleteModalTitle,
    );
    const deleted = this.startApiWait('DELETE', data.api.deleteItems);
    await this.click(this.getModalButton('app-delete-ecu-item-modal', data.folders.deleteOption));
    await test.step(`Дождаться удаления папки [путь=${data.api.deleteItems}]`, () => deleted);
    await this.waitFor(this.page.locator('app-delete-ecu-item-modal'), 'detached');
  }

  /**
   * Читает список папки Cal ID через API с параметрами UI.
   * @param folderId Идентификатор подпапки; без него — корневая папка Cal ID.
   * @returns Папки и профили папки.
   */
  async readCalIdList(folderId?: number): Promise<FolderList> {
    const folder = folderId === undefined ? '' : `&folderId=${folderId}`;
    const path = `${data.api.list}?${data.folders.listQuery}${folder}`;
    return test.step(`Прочитать список папки Cal ID [путь=${path}]`, async () => {
      const response = await this.page.request.get(
        new URL(path, data.readEnv('WEB_BASE_URL')).href,
      );
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      return (await response.json()) as FolderList;
    });
  }

  /**
   * Находит профиль "AAT-REAL ECMTCM public" по имени в корне Cal ID или в папках кейса
   * (остаток прерванного прогона).
   * @returns Идентификатор профиля.
   */
  async resolveFolderProfileId(): Promise<number> {
    if (this.folderProfileId !== undefined) return this.folderProfileId;
    const name = data.folderProfileName;
    const root = await this.readCalIdList();
    let profile = (root.profiles ?? []).find((item) => item.name === name);
    // Профиль может лежать в папке этого кейса любого варианта (прогоны идут параллельно).
    const caseFolders = (root.folders ?? []).filter((folder) =>
      folder.name.startsWith(data.caseFolderPrefix),
    );
    for (const folder of caseFolders) {
      if (profile) break;
      const inner = await this.readCalIdList(folder.id);
      profile = (inner.profiles ?? []).find((item) => item.name === name);
    }
    if (!profile) throw new Error(`Профиль "${name}" не найден в Cal ID ${data.calId}`);
    this.folderProfileId = profile.id;
    return profile.id;
  }

  /**
   * Проверяет ответ стенда по методу и пути.
   * @param response Ответ стенда.
   * @param method HTTP-метод.
   * @param pathname Путь запроса.
   * @returns Признак успешного ответа нужного запроса.
   */
  isApiResponse(response: Response, method: string, pathname: string): boolean {
    return (
      response.request().method() === method &&
      new URL(response.url()).pathname.toLowerCase() === pathname.toLowerCase() &&
      response.ok()
    );
  }

  /**
   * Ставит ожидание ответа стенда с таймаутом загрузки страницы.
   * @param method HTTP-метод.
   * @param pathname Путь запроса.
   * @returns Ожидание ответа.
   */
  startApiWait(method: string, pathname: string): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) => this.isApiResponse(response, method, pathname),
      { timeout: data.pageLoadTimeoutMs },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Открывает вкладку "INFO" public-профиля Cal ID и дожидается загрузки профиля.
   * @param id Идентификатор профиля.
   * @returns Ответ загрузки профиля.
   */
  async openProfileInfo(id: number): Promise<Response> {
    const loaded = this.startApiWait('GET', data.api.buildProfile(id));
    await this.openRoute(data.routes.buildInfo(id));
    const response = await test.step(`Дождаться загрузки профиля [профиль=${id}]`, () => loaded);
    await this.waitFor(this.profileMenuButton);
    return response;
  }

  /**
   * Открывает визард "NEW SHARE" пунктом "Share with technician" меню 3dot вкладки "INFO".
   */
  async openShareWizard(): Promise<void> {
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.menu.share));
    await this.waitFor(this.technicianEmailInput);
    this.lastShareAt = undefined;
  }

  /**
   * Нажимает круглую иконку (!) поля Email так, чтобы тултип открылся: иконка переключает тултип,
   * и тултип прошлого нажатия остаётся открытым после смены значения поля — тогда первое нажатие
   * его закрывает, и нужно нажать ещё раз.
   */
  async openErrorTip(): Promise<void> {
    await this.click(this.errorIcon);
    const hidden = /(^|\s)hide(\s|$)/.test((await this.getAttribute(this.errorTip, 'class')) ?? '');
    if (hidden) await this.click(this.errorIcon);
  }

  /**
   * Нажимает "Next" после ухода глобального спиннера (он перехватывает клик).
   */
  async clickNext(): Promise<void> {
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.click(this.nextButton);
  }

  /**
   * Нажимает "Next" и дожидается ответа стенда, который загружает следующий шаг.
   * @param method HTTP-метод запроса следующего шага.
   * @param pathname Путь запроса следующего шага.
   * @returns Ответ стенда.
   */
  async submitNextStep(method: string, pathname: string): Promise<Response> {
    const loaded = this.startApiWait(method, pathname);
    await this.clickNext();
    return test.step(`Дождаться ответа шага визарда [путь=${pathname}]`, () => loaded);
  }

  /**
   * Нажимает "Next" шага "2. CHOOSE CAL ID" и собирает все страницы корня дерева шага
   * "3. SELECT PROFILES": визард сам дочитывает их по 30 элементов, папки идут первыми.
   * @returns Профили корня, доступные для шаринга.
   */
  async submitProfilesStep(): Promise<AvailableProfile[]> {
    const pages = new Map<number, Promise<AvailableItems>>();
    let total: number | undefined;
    let take = 1;
    /** Завершает ожидание всех страниц корня дерева. */
    let resolveLoaded: () => void = () => undefined;
    const loaded = new Promise<void>((resolve) => (resolveLoaded = resolve));
    /** Отмечает загрузку, когда получены все страницы корня дерева. */
    const checkPagesLoaded = (): void => {
      if (total !== undefined && pages.size >= Math.ceil(total / take)) resolveLoaded();
    };
    /**
     * Запоминает страницу корня дерева из ответа доступных профилей.
     * @param response Ответ браузера.
     */
    const collectProfilePage = (response: Response): void => {
      if (!this.isApiResponse(response, 'POST', data.api.availableProfiles)) return;
      const body = response.request().postDataJSON() as AvailableRequest | null;
      if (!body || body.folderId !== null) return;
      const skip = body.paging?.skip ?? 0;
      take = body.paging?.take ?? 1;
      const parsed = response.json() as Promise<AvailableItems>;
      parsed.catch(() => undefined);
      pages.set(skip, parsed);
      if (skip === 0)
        parsed.then(
          (first) => {
            total = first.highLevelScopeElementCount ?? 0;
            checkPagesLoaded();
          },
          () => undefined,
        );
      checkPagesLoaded();
    };
    this.page.on('response', collectProfilePage);
    const guard = new AbortController();
    try {
      await this.submitNextStep('POST', data.api.availableProfiles);
      await test.step(`Дождаться всех страниц дерева профилей [путь=${data.api.availableProfiles}]`, () =>
        Promise.race([
          loaded,
          delay(data.pageLoadTimeoutMs, undefined, { signal: guard.signal }).then(
            () => {
              throw new MethodTimeoutError(
                `Страницы дерева профилей не загрузились за ${data.pageLoadTimeoutMs} мс`,
              );
            },
            () => undefined,
          ),
        ]));
    } finally {
      guard.abort();
      this.page.off('response', collectProfilePage);
    }
    const bodies = await Promise.all(pages.values());
    return bodies.flatMap((body) => body.ecuProfiles ?? []);
  }

  /**
   * Вводит значение в поле "Enter technician email" и дожидается запроса autocomplete.
   * @param value Вводимое значение.
   */
  async fillTechnicianEmail(value: string): Promise<void> {
    const suggested = this.startApiWait('GET', data.api.technicianEmails);
    await this.fill(this.technicianEmailInput, value, { sensitive: true });
    await test.step(`Дождаться подсказок Email [путь=${data.api.technicianEmails}]`, () =>
      suggested);
  }

  /**
   * Дожидается конца интервала app-button после предыдущего "Share": более раннее нажатие стенд игнорирует.
   */
  async waitShareClickDelay(): Promise<void> {
    const since = this.lastShareAt;
    if (since === undefined) return;
    await test.step(`Дождаться интервала кнопки Share [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction(({ start, ms }) => performance.now() - start >= ms, {
        start: since,
        ms: data.buttonClickDelayMs,
      });
    });
  }

  /**
   * Нажимает "Share" и запоминает время нажатия в браузере.
   */
  async submitShare(): Promise<void> {
    await this.waitShareClickDelay();
    await this.click(this.shareButton);
    this.lastShareAt = await this.page.evaluate(() => performance.now());
  }

  /**
   * Нажимает "Share" и дожидается успешного создания шары.
   * @returns Ответ POST создания шары.
   */
  async submitShareCreation(): Promise<Response> {
    const shared = this.startApiWait('POST', data.api.share);
    await this.submitShare();
    const response = await test.step(`Дождаться создания шары [путь=${data.api.share}]`, () =>
      shared);
    this.sharesCreated = true;
    return response;
  }

  /**
   * Читает число из значения "Uses left:" рейт-тега.
   * @param tag Имя рейт-тега.
   * @returns Текущее значение "Uses left:".
   */
  async readUsesLeft(tag: string): Promise<number> {
    const locator = this.getUsesLeft(tag);
    return test.step(`Прочитать значение Uses left [рейт-тег=${tag}]`, async () => {
      await locator.waitFor();
      const value = Number((await locator.innerText()).trim());
      if (Number.isNaN(value)) throw new Error(`Значение "Uses left:" не число: ${tag}`);
      return value;
    });
  }

  /**
   * Проверяет, доступен ли вертикальный скролл списка: у элемента с ограниченной высотой
   * overflow-y допускает прокрутку, то есть список длиннее высоты прокручивается.
   * @param container Контейнер списка.
   * @param rows Строки списка, которые должны лежать внутри прокручиваемого элемента.
   * @returns Признак прокручиваемого по вертикали контейнера строк.
   */
  async readVerticalScroll(container: Locator, rows: Locator): Promise<boolean> {
    const row = await rows.first().elementHandle();
    return test.step(`Прочитать наличие вертикального скролла [локатор=${container}]`, () =>
      container.evaluate(
        (root, item) =>
          [root, ...root.querySelectorAll('*')].some(
            (element) =>
              ['auto', 'scroll', 'overlay'].includes(getComputedStyle(element).overflowY) &&
              element.clientHeight > 0 &&
              !!item &&
              element.contains(item),
          ),
        row,
      ));
  }

  /**
   * Раскрывает папку дерева шага "3. SELECT PROFILES" и дожидается загрузки её содержимого.
   * @param folder Строка папки.
   */
  async expandTreeFolder(folder: Locator): Promise<void> {
    const icon = folder.locator('.ecu-profiles-and-folders-tree__collapser-icon').first();
    // Клик по раскрытой папке свернул бы её: раскрываем только свёрнутую.
    if (/(^|\s)_collapsed(\s|$)/.test((await this.getAttribute(icon, 'class')) ?? '')) {
      const loaded = this.startApiWait('POST', data.api.availableProfiles);
      await this.click(icon);
      await test.step(`Дождаться содержимого папки [путь=${data.api.availableProfiles}]`, () =>
        loaded);
    }
    await this.waitFor(this.getNestedProfiles(folder).first());
  }

  /**
   * Прокручивает список визарда до строки.
   * @param row Строка списка.
   */
  async scrollToRow(row: Locator): Promise<void> {
    await this.performAction(
      `Прокрутить список до строки [локатор=${row}]`,
      () => row.scrollIntoViewIfNeeded(),
      true,
    );
  }

  /**
   * Читает идентификаторы мап кастомного тира исходного профиля из списка тиров.
   * @returns Идентификаторы мап тира.
   */
  async readTierMapIds(): Promise<number[]> {
    const path = data.api.buildTiers(data.sourceProfile.id);
    return test.step(`Прочитать мапы тира [тир=${data.customTier}, путь=${path}]`, async () => {
      const response = await this.page.request.get(
        new URL(path, data.readEnv('WEB_BASE_URL')).href,
      );
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      const tiers = (await response.json()) as TierRecord[];
      const tier = tiers.find((item) => item.name === data.customTier);
      if (!tier) throw new Error(`У исходного профиля нет тира "${data.customTier}"`);
      return tier.mapCatalogIds ?? [];
    });
  }

  /**
   * Читает папку, в которой лежит профиль, из ответа загрузки его вкладки "INFO".
   * @param id Идентификатор профиля.
   * @returns Идентификатор папки; null — корневая папка Cal ID.
   */
  async readProfileFolderId(id: number): Promise<number | null> {
    const response = await this.openProfileInfo(id);
    return test.step(`Прочитать папку профиля [профиль=${id}]`, async () => {
      const body = (await response.json()) as { ecuProfileFolderId?: number | null };
      return body.ecuProfileFolderId ?? null;
    });
  }

  /**
   * Перемещает профиль через меню 3dot вкладки "INFO" → "Move" в папку окна "MOVE 1 ITEM TO".
   * @param id Идентификатор профиля.
   * @param target Имя папки назначения; null — корневая папка Cal ID.
   */
  async submitProfileMove(id: number, target: string | null): Promise<void> {
    await this.openProfileInfo(id);
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.menu.move));
    const item = target === null ? this.moveTreeRoot : this.findTreeFolder(target);
    await this.click(item.locator('.item-name').first());
    await this.checkClass(item, /\bselected\b/);
    // Со вкладки "INFO" стенд перемещает профиль запросом POST .../moveToFolder/<id папки | null>.
    const path = data.api.buildMoveToFolder(id);
    const moved = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.toLowerCase().startsWith(path.toLowerCase()) &&
        response.ok(),
      { timeout: data.pageLoadTimeoutMs },
    );
    moved.catch(() => undefined);
    await this.click(this.moveSubmitButton);
    await test.step(`Дождаться перемещения [путь=${path}]`, () => moved);
    await this.waitFor(this.moveModalTitle, 'detached');
  }

  /**
   * Preconditions: техник A расшаривает получателю "AAT-REAL ECM only" с "Add uses:" 1.
   */
  async submitPreviousShare(): Promise<void> {
    await this.openProfileInfo(data.previousShareProfile.id);
    await this.openShareWizard();
    await this.fillTechnicianEmail(this.recipientEmail);
    await this.waitFor(this.nextButton.and(this.page.locator(':not(.disabled)')));
    await this.submitNextStep('GET', data.api.availableCalIds);
    await this.click(this.getCalIdItem(data.calId));
    await this.submitNextStep('POST', data.api.availableProfiles);
    await this.checkClass(this.getTreeProfile(data.previousShareProfile.name), CHECKED_CLASS);
    await this.submitNextStep('POST', data.api.uses);
    await this.fill(this.getAddUsesInput(data.rateTag), String(data.previousShareUses));
    await this.submitShareCreation();
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * Возвращает профиль "AAT-REAL ECMTCM public" в корневую папку Cal ID, если он лежит в папке.
   */
  async restoreFolderProfileToRoot(): Promise<void> {
    const id = await this.resolveFolderProfileId();
    const folderId = await this.readProfileFolderId(id);
    if (folderId !== null) await this.submitProfileMove(id, null);
  }

  /**
   * Удаляет папки кейса этого варианта и повтора из корневой папки Cal ID, если они есть.
   * Папка удаляется вместе с содержимым, поэтому папку с профилем-шаблоном не удаляет.
   */
  async deleteNewShareFolders(): Promise<void> {
    const names = [this.folderName, this.emptyFolderName];
    let leftover = (await this.openCalIdRoot()).find((folder) => names.includes(folder.name));
    while (leftover) {
      const inner = (await this.readCalIdList(leftover.id)).profiles ?? [];
      if (inner.some((item) => item.name === data.folderProfileName))
        throw new Error(`В папке "${leftover.name}" лежит "${data.folderProfileName}" — не удаляю`);
      await this.deleteFolderWithMenu(leftover.id);
      leftover = (await this.openCalIdRoot()).find((folder) => names.includes(folder.name));
    }
  }

  /**
   * Создаёт папку в корневой папке Cal ID через "+ New" → "Create folder".
   * @param name Имя папки.
   */
  async createCaseFolder(name: string): Promise<void> {
    await this.openCreateFolderModal();
    await this.submitFolder(name);
    await this.waitFor(this.createFolderModal, 'detached');
  }

  /**
   * Preconditions на стороне техника A: первая шара получателю, папки кейса, профиль
   * "AAT-REAL ECMTCM public" в папке и стартовая вкладка "INFO" профиля "AAT-REAL ECMTCM 1".
   * @param recipientEmail Email подготовленного техника-получателя.
   */
  async prepareSenderCase(recipientEmail: string): Promise<void> {
    this.recipientEmail = recipientEmail;
    await this.logIn();
    this.loggedIn = true;
    // Остатки прервавшегося прогона: шары, профиль-шаблон в папке, папки кейса.
    this.sharesCreated = true;
    await this.deleteRecipientShares();
    await this.restoreFolderProfileToRoot();
    await this.deleteNewShareFolders();
    const knownMails = await this.readShareMailKeys();
    await this.submitPreviousShare();
    await this.openCalIdRoot();
    for (const name of [this.folderName, this.emptyFolderName]) await this.createCaseFolder(name);
    this.rootFolders = (await this.openCalIdRoot()).map((folder) => folder.name);
    await this.submitProfileMove(await this.resolveFolderProfileId(), this.folderName);
    // Письмо о первой шаре должно прийти до шага 25, иначе его можно принять за письмо пункта 25.2.
    await this.waitForShareMails(knownMails, data.mail.precondWaitMs);
    await this.openProfileInfo(data.sourceProfile.id);
  }

  /**
   * Cleanup: "Delete shares" для получателя на вкладке "SHARED BY ME" страницы "Sharing To Techs".
   */
  async deleteRecipientShares(): Promise<void> {
    if (!this.sharesCreated || !this.recipientEmail) return;
    const listed = this.startApiWait('GET', data.api.sharedByMe);
    await this.openRoute(data.routes.sharedByMe);
    const body = await test.step(`Дождаться списка шар [путь=${data.api.sharedByMe}]`, async () =>
      (await (await listed).json()) as SharedByMeList);
    const email = this.recipientEmail.toLowerCase();
    if (!(body.records ?? []).some((item) => item.companyEmail?.toLowerCase() === email)) {
      this.sharesCreated = false;
      return;
    }
    // Пока страница догружается, глобальный спиннер перехватывает клики.
    await this.waitFor(this.page.locator('.new-share-button'));
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.hover(this.recipientShareRow);
    await this.click(this.recipientShareRow.locator('.delete-shares-link'));
    await this.waitFor(this.confirmModal);
    const deleted = this.page.waitForResponse(
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname.startsWith(data.api.sharingPrefix) &&
        response.ok(),
      { timeout: data.pageLoadTimeoutMs },
    );
    deleted.catch(() => undefined);
    await this.click(
      this.confirmModal.locator('app-button').filter({ hasText: buildExactText('Delete') }),
    );
    await test.step(`Дождаться удаления шар [путь=${data.api.sharingPrefix}]`, () => deleted);
    await this.waitFor(this.recipientShareRow, 'detached');
    this.sharesCreated = false;
  }

  /**
   * Находит письма "ECU Profiles were shared with you" получателя.
   * @returns Найденные письма.
   */
  findShareMails(): Promise<MailMessage[]> {
    return this.inbox.findMails({
      recipient: this.recipientEmail,
      subject: data.shareMailSubject,
      since: new Date(this.startedAt.getTime() - data.mail.lookbackMs),
    });
  }

  /**
   * Читает ключи уже полученных писем "ECU Profiles were shared with you" получателя.
   * @returns Ключи писем (папка и UID).
   */
  async readShareMailKeys(): Promise<Set<string>> {
    return test.step(`Прочитать письма получателя [тема=${data.shareMailSubject}]`, async () => {
      const mails = await this.retryImap(() => this.findShareMails());
      return new Set(mails.map((mail) => `${mail.folder}:${mail.uid}`));
    });
  }

  /**
   * Повторяет операцию IMAP при сетевых сбоях соединения с ящиком (ETIMEDOUT и т. п.).
   * @param operation Операция с ящиком.
   * @returns Результат первой успешной попытки.
   */
  async retryImap<T>(operation: () => Promise<T>): Promise<T> {
    const deadline = Date.now() + data.mail.imapRetryMs;
    for (;;) {
      try {
        return await operation();
      } catch (error) {
        if (Date.now() >= deadline) throw error;
        await delay(data.mail.pollIntervalMs);
      }
    }
  }

  /**
   * Дожидается писем "ECU Profiles were shared with you", которых не было в известном наборе.
   * @param known Ключи писем, полученных раньше.
   * @param waitMs Сколько ждать.
   * @returns Количество новых писем.
   */
  async waitForShareMails(known: Set<string>, waitMs: number = data.mail.waitMs): Promise<number> {
    return test.step(`Дождаться письма по IMAP [тема=${data.shareMailSubject}, ожидание_мс=${waitMs}]`, async () => {
      const deadline = Date.now() + waitMs;
      for (;;) {
        const mails = await this.findShareMails().catch(() => []);
        const fresh = mails.filter((mail) => !known.has(`${mail.folder}:${mail.uid}`));
        if (fresh.length || Date.now() >= deadline) return fresh.length;
        await delay(data.mail.pollIntervalMs);
      }
    });
  }

  /**
   * Cleanup: удаляет письма "ECU Profiles were shared with you" получателя из ящика.
   */
  async deleteShareMails(): Promise<void> {
    if (!this.recipientEmail) return;
    await test.step(`Очистить ящик от писем кейса [тема=${data.shareMailSubject}]`, async () => {
      // Удаление писем — уборка ящика: сетевой сбой IMAP не должен скрывать результат теста.
      try {
        await this.retryImap(async () => this.inbox.deleteMails(await this.findShareMails()));
      } catch (error) {
        test.info().annotations.push({
          type: 'cleanup-warning',
          description: `Письма о шаре не удалены: ${error instanceof Error ? error.message : String(error)}`,
        });
      }
    });
  }

  /**
   * Cleanup кейса: шары получателю, профиль в корне Cal ID, папки кейса и письма о шаре.
   * Папки удаляются только после возврата профиля-шаблона в корень (иначе удалится и он).
   */
  async cleanUpCase(): Promise<void> {
    if (!this.loggedIn) return;
    const errors: unknown[] = [];
    if (await this.wizard.isVisible()) await this.page.reload();
    try {
      await this.deleteRecipientShares();
    } catch (error) {
      errors.push(error);
    }
    try {
      await this.restoreFolderProfileToRoot();
      await this.deleteNewShareFolders();
    } catch (error) {
      errors.push(error);
    }
    try {
      await this.deleteShareMails();
    } catch (error) {
      errors.push(error);
    }
    if (errors.length) throw new AggregateError(errors, 'Cleanup AA-900488-001 failed');
  }

  /**
   * Шаги 1–11: меню 3dot, визард "NEW SHARE" и выбор техника-получателя на шаге "1. CHOOSE TECHNICIAN".
   */
  async checkTechnicianStep(): Promise<void> {
    const { expected } = data;
    // Шаг 1: кнопка 3dot.
    await this.click(this.profileMenuButton);
    await this.checkVisibility(this.getMenuItem(data.menu.share), expected.menu);

    // Шаг 2: "Share with technician".
    await this.click(this.getMenuItem(data.menu.share));
    await this.checkText(this.wizardTitle, buildExactText(data.wizardTitle), expected.wizard);
    await this.checkText(
      this.activeBreadcrumb,
      buildExactText(data.stepTitles.technician),
      expected.wizard,
    );
    await this.checkValue(this.technicianEmailInput, '', expected.wizard);
    await this.checkClass(this.nextButton, DISABLED_CLASS, expected.wizard);

    // Шаг 3: Email некорректного формата.
    await this.fill(this.technicianEmailInput, data.invalidEmail);
    await this.checkVisibility(this.errorIcon, expected.invalidIcon);
    await this.checkClass(this.nextButton, DISABLED_CLASS, expected.invalidIcon);

    // Шаг 4: иконка (!).
    await this.openErrorTip();
    await this.checkVisibility(this.errorTip, expected.formatTip);
    await this.checkText(this.errorTip, buildExactText(data.tips.format), expected.formatTip);

    // Шаг 5: Email текущего техника.
    await this.fill(this.technicianEmailInput, data.readEnv('TECH_A_EMAIL'), { sensitive: true });
    await this.checkVisibility(this.errorIcon, expected.selfIcon);
    await this.checkClass(this.nextButton, DISABLED_CLASS, expected.selfIcon);

    // Шаг 6: иконка (!).
    await this.openErrorTip();
    await this.checkVisibility(this.errorTip, expected.selfTip);
    await this.checkText(this.errorTip, buildExactText(data.tips.self), expected.selfTip);

    // Шаг 7: корректный Email без техника.
    await this.fillTechnicianEmail(data.buildNoneEmail());
    await this.checkClass(this.nextButton, ENABLED_CLASS, expected.noneEnabled);
    await this.checkElementCount(this.autocompleteItems, 0, expected.noneEnabled);

    // Шаг 8: "Next".
    await this.submitNextStep('GET', data.api.companyId);
    await this.checkText(
      this.activeBreadcrumb,
      buildExactText(data.stepTitles.technician),
      expected.noneRejected,
    );
    await this.checkClass(this.nextButton, DISABLED_CLASS, expected.noneRejected);
    await this.checkVisibility(this.errorIcon, expected.noneRejected);

    // Шаг 9: иконка (!).
    await this.openErrorTip();
    await this.checkVisibility(this.errorTip, expected.noneTip);
    await this.checkText(this.errorTip, buildExactText(data.tips.noTechnician), expected.noneTip);

    // Шаг 10: первые символы Email получателя.
    await this.fillTechnicianEmail(data.buildAutocompletePrefix());
    const recipientItem = this.autocompleteItems.filter({
      hasText: buildExactText(this.recipientEmail),
    });
    await this.checkVisibility(recipientItem, expected.autocomplete);

    // Шаг 11: Email получателя в дропдауне.
    await this.click(recipientItem);
    await this.checkValue(
      this.technicianEmailInput,
      this.recipientEmail,
      expected.autocompleteSelected,
    );
    await this.checkElementCount(this.autocompleteItems, 0, expected.autocompleteSelected);
    await this.checkClass(this.nextButton, ENABLED_CLASS, expected.autocompleteSelected);
  }

  /**
   * Шаги 12–17: шаг "2. CHOOSE CAL ID" и список шага "3. SELECT PROFILES".
   */
  async checkCalIdAndProfilesSteps(): Promise<void> {
    const { expected } = data;
    // Шаг 12: "Next".
    await this.submitNextStep('GET', data.api.availableCalIds);
    await this.checkText(
      this.activeBreadcrumb,
      buildExactText(data.stepTitles.calId),
      expected.calIdStep,
    );
    const source = this.getCalIdItem(data.calId);
    await this.checkVisibility(
      source.locator('.state-choose-calId-item__name'),
      expected.calIdList,
    );
    await this.checkText(
      source.locator('.state-choose-calId-item__user-name'),
      /\d{4}.*\S+.*\d\.\dL/,
      expected.calIdList,
    );
    await this.checkVisibility(source.locator('.wizard-row__checkmark img'), expected.calIdList);
    await this.checkElementCount(this.calIdCheckmarks, 1, expected.calIdList);

    // Шаг 13: прокрутка списка Cal ID до R672350BCA.
    const other = this.getCalIdItem(data.otherCalId);
    await this.checkEqual(
      await this.readVerticalScroll(this.shareStep, this.calIdItems),
      true,
      'вертикальный скролл списка Cal ID',
      expected.calIdScroll,
    );
    await this.scrollToRow(other);

    // Шаг 14: другой Cal ID.
    await this.click(other);
    await this.checkVisibility(other.locator('.wizard-row__checkmark img'), expected.otherCalId);
    await this.checkElementCount(this.calIdCheckmarks, 1, expected.otherCalId);

    // Шаг 15: снова исходный Cal ID.
    await this.scrollToRow(source);
    await this.click(source);
    await this.checkVisibility(source.locator('.wizard-row__checkmark img'), expected.sourceCalId);
    await this.checkElementCount(this.calIdCheckmarks, 1, expected.sourceCalId);

    // Шаг 16: "Next".
    const profiles = await this.submitProfilesStep();
    await this.checkText(
      this.activeBreadcrumb,
      buildExactText(data.stepTitles.profiles),
      expected.profilesStep,
    );
    const sourceRow = this.getTreeProfile(data.sourceProfile.name);
    await this.checkVisibility(sourceRow, expected.sourceChecked);
    await this.checkClass(sourceRow, CHECKED_CLASS, expected.sourceChecked);
    for (const name of this.rootFolders)
      await this.checkElementCount(this.getTreeFolder(name), 1, expected.profilesContent);
    await this.checkElementCount(
      this.getTreeProfile(data.previousShareProfile.name),
      0,
      expected.profilesContent,
    );
    await this.checkElementCount(
      this.getTreeProfile(data.foreignProfileName),
      0,
      expected.profilesContent,
    );
    await this.checkMinimum(profiles.length, 1, 'профили для шаринга', expected.profilesContent);
    const emptyFolder = this.getTreeFolder(this.emptyFolderName);
    await this.checkAttribute(
      this.getTreeCheckboxInput(emptyFolder),
      'disabled',
      /.*/,
      {},
      expected.profilesControls,
    );
    for (const name of new Set(profiles.map((profile) => profile.name)))
      await this.checkElementCount(
        this.getTierControl(name),
        profiles.filter((profile) => profile.name === name && profile.availableTiers?.length)
          .length,
        expected.profilesControls,
      );

    // Шаг 17: прокрутка списка до папки "AA-900488 folder".
    const folder = this.getTreeFolder(this.folderName);
    await this.checkEqual(
      await this.readVerticalScroll(
        this.shareStep,
        this.shareStep.locator('li.ecu-profiles-and-folders-tree__row'),
      ),
      true,
      'вертикальный скролл списка профилей и папок',
      expected.profilesScroll,
    );
    await this.scrollToRow(folder);
  }

  /**
   * Шаги 18–25: тир профиля, папка, шаг "4. ADD USES" и создание шары.
   * @returns Итоговое значение "Uses left:" шага "4. ADD USES".
   */
  async checkTierUsesAndShare(): Promise<number> {
    const { expected } = data;
    const tierControl = this.getTierControl(data.sourceProfile.name);
    const options = this.getTierOptions(data.sourceProfile.name);

    // Шаг 18: контрол тира исходного профиля.
    await this.scrollToRow(tierControl);
    await this.click(tierControl);
    for (const name of [data.basicTier, data.defaultTier, data.customTier])
      await this.checkElementCount(
        options.filter({ hasText: buildExactText(name) }),
        1,
        expected.tierOptions,
      );
    await this.checkVisibility(
      options.filter({ hasText: buildExactText(data.defaultTier) }).locator('.icon-column img'),
      expected.tierOptions,
    );
    await this.checkElementCount(options.locator('.icon-column img'), 1, expected.tierOptions);

    // Шаг 19: "Tier #1".
    await this.click(options.filter({ hasText: buildExactText(data.customTier) }));
    await this.checkElementCount(options, 0, expected.tierSelected);
    await this.checkText(
      tierControl.locator('app-dropdown-match .content'),
      buildExactText(data.customTier),
      expected.tierSelected,
    );

    // Шаг 20: чекбокс папки "AA-900488 folder"; папка раскрывается, чтобы увидеть её профили.
    const folder = this.getTreeFolder(this.folderName);
    await this.scrollToRow(folder);
    await this.click(this.getTreeCheckbox(folder));
    await this.checkClass(folder, CHECKED_CLASS, expected.folderChecked);
    await this.checkCheckbox(this.getTreeCheckboxInput(folder), {}, expected.folderChecked);
    await this.expandTreeFolder(folder);
    const nestedProfile = this.getNestedProfiles(folder).and(
      this.page.locator(`[title="${data.folderProfileName}"]`),
    );
    await this.checkVisibility(nestedProfile, expected.folderChecked);
    await this.checkClass(nestedProfile, CHECKED_CLASS, expected.folderChecked);
    await this.checkElementCount(
      this.getNestedProfiles(folder).and(this.page.locator(':not(._checked)')),
      0,
      expected.folderChecked,
    );

    // Шаг 21: "Next".
    const usesResponse = await this.submitNextStep('POST', data.api.uses);
    const usesItems = ((await usesResponse.json()) as UsesList).items ?? [];
    await this.checkText(
      this.activeBreadcrumb,
      buildExactText(data.stepTitles.uses),
      expected.usesStep,
    );
    await this.checkMinimum(usesItems.length, 1, 'рейт-теги шага ADD USES', expected.usesRows);
    for (const item of usesItems) {
      const tag = item.ecuProfileRate?.name ?? '';
      const count = item.ecuProfileCount ?? 0;
      const usesRow = this.getUsesRow(tag);
      await this.checkVisibility(usesRow.locator('app-rate-label-description'), expected.usesRows);
      await this.checkText(
        usesRow.locator('.state-add-uses-item__profile-group-count'),
        buildExactText(`${count} ${count === 1 ? 'profile' : 'profiles'}`),
        expected.usesRows,
      );
      await this.checkTextContains(usesRow, data.usesLeftLabel, expected.usesRows);
      await this.checkElementCount(
        usesRow.locator('.state-add-uses-item__uses-left input'),
        0,
        expected.usesRows,
      );
      await this.checkTextContains(usesRow, data.addUsesLabel, expected.usesRows);
      const input = this.getAddUsesInput(tag);
      const shown =
        (await this.getInputValue(input)) || (await this.getAttribute(input, 'placeholder'));
      await this.checkEqual(shown, '0', `значение поля Add uses [${tag}]`, expected.usesRows);
    }
    const addUses = this.getAddUsesInput(data.rateTag);
    const initialUses = await this.readUsesLeft(data.rateTag);

    // Шаг 22: отрицательное число, по модулю на 1 больше "Uses left:".
    await this.fill(addUses, String(-(initialUses + 1)));
    await this.checkText(
      this.getUsesLeft(data.rateTag),
      buildExactText('-1'),
      expected.negativeUsesLeft,
    );

    // Шаг 23: "Share".
    this.trackRequests(this.page, { method: 'POST', pathname: data.api.share });
    await this.submitShare();
    await this.checkText(
      this.footerError,
      buildExactText(data.negativeUsesError),
      expected.negativeRejected,
    );
    await this.checkVisibility([this.wizard, this.shareButton], expected.negativeRejected);
    await this.checkRequestCount(
      this.page,
      { method: 'POST', pathname: data.api.share },
      0,
      expected.negativeRejected,
    );

    // Шаг 24: "Add uses:" 2.
    await this.fill(addUses, String(data.finalAddUses));
    await this.checkText(
      this.getUsesLeft(data.rateTag),
      buildExactText(String(initialUses + data.finalAddUses)),
      expected.positiveUsesLeft,
    );

    // Шаг 25: "Share".
    const knownMails = await this.readShareMailKeys();
    const shared = await this.submitShareCreation();
    // 25.1 по решению заказчика 07.12.2026 проверяется по поведению стенда: уведомление
    // "Share with … was created successfully" стенд не показывает; создание шары подтверждается
    // ответом POST 200 и закрытием визарда (получатель проверяется в 25.2–26.2).
    await this.checkElementCount(this.wizard, 0, expected.shareCreated);
    await this.checkDeepEqual(
      { status: shared.status(), wizardOpen: (await this.wizard.count()) > 0 },
      { status: 200, wizardOpen: false },
      'создание шары и закрытие визарда',
      expected.shareCreated,
    );
    await this.checkMinimum(
      await this.waitForShareMails(knownMails),
      1,
      'письма о шаре получателю',
      expected.shareMail,
    );
    return initialUses + data.finalAddUses;
  }

  /**
   * Шаг 26: корневая Public-папка Cal ID получателя.
   * @param recipient Сессия техника-получателя.
   * @param finalUses Итоговое значение "Uses left:" шага "4. ADD USES".
   */
  async checkRecipientView(recipient: ShareRecipientTechnician, finalUses: number): Promise<void> {
    const { expected } = data;
    const list = await recipient.openCalIdRoot();
    for (const name of [data.sourceProfile.name, data.folderProfileName])
      await recipient.checkVisibility(recipient.getProfileRow(name), expected.recipientRoot);
    await recipient.checkElementCount(
      recipient.getFolderRow(this.folderName),
      0,
      expected.recipientRoot,
    );
    await recipient.checkEqual(
      (list.folders ?? []).some((folder) => folder.name === this.folderName),
      false,
      'папка отправителя в списке получателя',
      expected.recipientRoot,
    );
    for (const name of [data.sourceProfile.name, data.folderProfileName]) {
      await recipient.checkText(
        recipient.getOwnerName(name),
        buildExactText(data.senderCompanyName),
        expected.recipientOwner,
      );
      await recipient.checkText(
        recipient.getOwnerUsesLeft(name),
        buildExactText(`${data.usesLeftLabel} ${finalUses}`),
        expected.recipientOwner,
      );
    }
  }

  /**
   * Сценарий AA-900488-001: визард "NEW SHARE" с кастомным тиром, папкой и uses; проверка у получателя.
   * @param fixtures Вкладка "INFO" исходного профиля техника A, сессия получателя и текст пункта 27.1.
   */
  static async checkNewShareCreated({
    newSharePage: page,
    shareRecipient: recipient,
    expectedResult,
  }: NewShareFixtures): Promise<void> {
    await page.checkTechnicianStep();
    await page.checkCalIdAndProfilesSteps();
    const finalUses = await page.checkTierUsesAndShare();
    await page.checkRecipientView(recipient, finalUses);

    // Шаг 27: исходный профиль в ECU Editor получателя.
    const tierMapIds = await page.readTierMapIds();
    await recipient.openProfileInEditor(data.sourceProfile.name);
    const shownMapIds = await recipient.readEditorMapIds();
    await page.checkMinimum(
      shownMapIds.length,
      1,
      'мапы в левой части ECU Editor',
      data.expected.editorTier,
    );
    await page.checkDeepEqual(
      shownMapIds.filter((id) => !tierMapIds.includes(id)),
      [],
      'мапы ECU Editor вне тира',
      expectedResult,
    );
  }
}
