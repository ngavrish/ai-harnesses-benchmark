import { test, type Locator, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_TO_DRAFTS_ROOT as data } from '../testdata/ecuProfileToDraftsRoot.js';
import { EcuProfileCreationPage } from './EcuProfileCreationPage.w2.js';
import { ProfileFolderCreationPage } from './ProfileFolderCreationPage.w2.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type ToDraftsRootFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileToDraftsRootFixtures.js').test>[2]
>[0];

type FolderListBody = {
  folders?: Array<{ id: number; name: string; parentId: number | null }>;
  profiles?: Array<{ id: number; name: string }>;
};

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Таблица исходной PUBLIC-подпапки с public ECU-профилем, меню 3dot строки, окно "SELECT A DRAFT FOLDER"
 * и корень Cal ID на вкладке DRAFT; подготовка и уборка кейса AA-900472-001.
 */
export class EcuProfileToDraftsRootPage extends EcuProfileCreationPage {
  /** Папки раздела ECU Profiles: создание, открытие и удаление подпапки PUBLIC. */
  readonly folders: ProfileFolderCreationPage;

  /** Идентификатор профиля кейса (копия шаблона; после публикации и перевода в Draft id не меняется). */
  private caseProfileId: number | undefined;

  /** Идентификатор исходной PUBLIC-подпапки профиля кейса. */
  private sourceFolderId: number | undefined;

  /**
   * Связывает страницу кейса с браузерной страницей техника и страницей папок.
   * @param page Браузерная страница теста.
   */
  constructor(page: ConstructorParameters<typeof EcuProfileCreationPage>[0]) {
    super(page);
    this.folders = new ProfileFolderCreationPage(page);
  }

  /**
   * Возвращает идентификатор профиля кейса.
   * @returns Идентификатор профиля.
   */
  get caseId(): number {
    if (this.caseProfileId === undefined) throw new Error('Профиль кейса не создан');
    return this.caseProfileId;
  }

  /**
   * Возвращает идентификатор исходной PUBLIC-подпапки.
   * @returns Идентификатор подпапки.
   */
  get folderId(): number {
    if (this.sourceFolderId === undefined) throw new Error('Исходная подпапка не создана');
    return this.sourceFolderId;
  }

  /**
   * Находит строку профиля кейса в таблице текущей папки.
   * @returns Локатор строки таблицы.
   */
  get caseRow(): Locator {
    return this.getProfileRowById(this.caseProfileId ?? 0);
  }

  /**
   * Находит кнопку 3dot на вкладке INFO профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Находит видимый шаг визарда "Publish".
   * @returns Локатор активного шага.
   */
  get publishStep(): Locator {
    return this.page.locator('app-move-to-public-modal app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит шаги визарда "Publish" (для ожидания его закрытия).
   * @returns Локатор шагов визарда.
   */
  get publishWizard(): Locator {
    return this.page.locator('app-move-to-public-modal app-modal-wizard-step');
  }

  /**
   * Находит кнопку видимого шага визарда "Publish" по тексту.
   * @param text Текст кнопки ("Next", "Publish").
   * @returns Локатор кнопки.
   */
  getPublishButton(text: string): Locator {
    return this.publishStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит компонент окна "SELECT A DRAFT FOLDER".
   * @returns Локатор компонента окна.
   */
  get draftFolderHost(): Locator {
    return this.page.locator('app-move-to-draft-modal');
  }

  /**
   * Находит содержимое окна "SELECT A DRAFT FOLDER".
   * @returns Локатор содержимого окна.
   */
  get draftFolderModal(): Locator {
    return this.draftFolderHost.locator('.modal-adaptive-content-holder');
  }

  /**
   * Находит заголовок окна "SELECT A DRAFT FOLDER".
   * @returns Локатор заголовка окна.
   */
  get draftFolderTitle(): Locator {
    return this.draftFolderModal.locator('app-modal-title .title');
  }

  /**
   * Находит папку дерева выбора папки по имени.
   * @param scope Контейнер с деревом папок.
   * @param name Имя папки (для корня — Cal ID).
   * @returns Локатор элемента дерева.
   */
  getTreeItem(scope: Locator, name: string): Locator {
    return scope
      .locator('app-tree .item')
      .filter({ has: this.page.locator(`.item-name[title="${name}"]`) });
  }

  /**
   * Находит иконку галочки выбранной папки дерева.
   * @param item Элемент дерева.
   * @returns Локатор иконки галочки.
   */
  getTreeTick(item: Locator): Locator {
    return item.locator('.item-state img[src*="blue-tick"]');
  }

  /**
   * Находит корневую папку Cal ID в дереве окна "SELECT A DRAFT FOLDER".
   * @returns Локатор элемента дерева.
   */
  get draftRootItem(): Locator {
    return this.draftFolderModal
      .locator('app-tree .item.root')
      .filter({ has: this.page.locator(`.item-name[title="${data.calId}"]`) });
  }

  /**
   * Находит кнопку подвала окна "SELECT A DRAFT FOLDER" по тексту.
   * @param text Текст кнопки ("Cancel", "Confirm").
   * @returns Локатор кнопки.
   */
  getDraftFolderButton(text: string): Locator {
    return this.draftFolderModal.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Ставит ожидание ответа API портала заданного метода и пути до действия, которое его вызывает.
   * @param method HTTP-метод запроса.
   * @param path Точный путь API.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startApiWait(method: string, path: string): () => Promise<Response> {
    return this.startSlowResponseWait(
      path,
      (response) =>
        response.request().method() === method && new URL(response.url()).pathname === path,
      data.apiTimeoutMs,
    );
  }

  /**
   * Дожидается задержки app-button после предыдущего клика: Next и Publish визарда — одна кнопка,
   * и клик раньше clickDelay стенд молча отбрасывает.
   * @param since Время performance.now() страницы сразу после предыдущего клика.
   */
  async waitForButtonClickDelay(since: number): Promise<void> {
    await test.step(`Дождаться задержки кнопки [мс=${data.buttonClickDelayMs}]`, async () => {
      await this.page.waitForFunction(
        ({ start, ms }) => performance.now() - start >= ms,
        { start: since, ms: data.buttonClickDelayMs },
        { timeout: data.apiTimeoutMs },
      );
    });
  }

  /**
   * Открывает 3dot-меню строки профиля в таблице текущей папки.
   * @param row Строка профиля.
   */
  async openRowMenu(row: Locator): Promise<void> {
    await this.hover(row);
    await this.click(row.locator('app-context-menu .dropdown-icon'));
  }

  /**
   * Открывает PUBLIC-подпапку по id и дожидается её списка.
   * @param folderId Идентификатор подпапки.
   * @returns Содержимое подпапки из ответа API.
   */
  async openPublicSubfolder(folderId: number): Promise<FolderListBody> {
    const listed = this.folders.waitForFolderList(folderId);
    await this.openRoute(data.routes.buildPublicSubfolder(folderId));
    const response = await test.step(`Дождаться списка подпапки [id=${folderId}]`, () => listed);
    await this.waitFor(this.folders.newButton);
    return (await response.json()) as FolderListBody;
  }

  /**
   * Удаляет из таблицы текущей папки профили кейса этого варианта и повтора по списку папки.
   * @param profiles Профили текущей папки из ответа API.
   */
  async deleteListedCaseProfiles(profiles: FolderListBody['profiles'] = []): Promise<void> {
    // Точное имя с номером повтора: профили других вариантов и повторов не трогаем.
    for (const profile of profiles.filter((item) => item.name === data.profileName))
      await this.deleteProfileRow(this.getProfileRowById(profile.id));
  }

  /**
   * Удаляет профили и исходные подпапки кейса этого варианта и повтора из PUBLIC и DRAFT Cal ID.
   */
  async deleteCaseData(): Promise<void> {
    if (!this.page.url().startsWith('http')) return;
    const { folders = [] } = await this.folders.openCalIdRoot();
    const caseFolders = folders.filter(
      (folder) => folder.name === data.folderName && folder.parentId === null,
    );
    for (const folder of caseFolders)
      await this.deleteListedCaseProfiles((await this.openPublicSubfolder(folder.id)).profiles);
    if (caseFolders.length) {
      await this.folders.openCalIdRoot();
      // Строки таблицы рисуются после ответа списка: без ожидания счёт дублей в deleteFolder будет 0.
      const rows = this.folders.getFolderRow(data.folderName);
      await this.checkElementCount(rows, caseFolders.length);
    }
    // deleteFolder удаляет одну строку за вызов: дубли от прерванных прогонов убираются по одной.
    for (let index = 0; index < caseFolders.length; index += 1)
      await this.folders.deleteFolder(data.folderName);
    // Профиль кейса мог остаться в корне PUBLIC или DRAFT: удаляем только свой, по id.
    if (this.caseProfileId !== undefined)
      await this.deleteOwnProfileById(this.page, this.caseProfileId);
    this.caseProfileId = undefined;
    this.sourceFolderId = undefined;
  }

  /**
   * Создаёт исходную подпапку кейса в корне Cal ID на вкладке PUBLIC и запоминает её id.
   */
  async createSourceFolder(): Promise<void> {
    await this.folders.openCalIdRoot();
    await this.folders.openCreateFolderModal();
    await this.fill(this.folders.folderNameInput, data.folderName);
    const { folders = [] } = await this.folders.submitFolder();
    await this.waitFor(this.folders.modal, 'detached');
    this.sourceFolderId =
      folders.find((folder) => folder.name === data.folderName && folder.parentId === null)?.id ??
      (await this.readListedFolderId(this.page, data.folderName));
    if (this.sourceFolderId === undefined) throw new Error(`Нет подпапки ${data.folderName}`);
  }

  /**
   * Создаёт черновую копию PUBLIC-шаблона через 3dot → "Copy" без открытия редактора (копия ложится в DRAFT).
   */
  async copyTemplateProfile(): Promise<void> {
    const template = findSeededProfile(data.templateProfileName);
    if (!template)
      throw new Error(`Нет профиля ${data.templateProfileName} в PUBLIC ${data.calId}`);
    await this.openRoute(`${data.routes.publicFolder}/profile/${template.id}/info`);
    const copyName = this.startApiWait('PUT', data.api.copyName);
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.options.copy));
    await copyName();
    await this.fill(this.copyNameInput, data.profileName);
    await this.checkValue(this.copyNameInput, data.profileName);
    const checkedIcon = this.openInEditorCheckbox.locator('.icon.checked');
    await this.waitFor(this.openInEditorCheckbox.locator('.icon'));
    if (await checkedIcon.count()) await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(checkedIcon, 0);
    this.caseProfileId = await this.submitProfileCopy(data.profileName);
  }

  /**
   * Публикует профиль кейса из корня DRAFT в исходную подпапку: 3dot строки → "Publish" → подпапка →
   * "Next" → "Publish".
   */
  async publishToSourceFolder(): Promise<void> {
    await this.openFolderAtRow('draft', this.caseRow);
    await this.openRowMenu(this.caseRow);
    await this.click(this.getMenuItem(data.options.publish));
    await this.checkText(
      this.publishStep.locator('app-modal-title .title'),
      data.titles.publishSelectFolder,
    );
    const subfolder = this.getTreeItem(this.publishStep, data.folderName);
    await this.click(subfolder);
    await this.waitFor(this.getTreeTick(subfolder));
    await this.click(this.getPublishButton(data.buttons.next));
    const nextClickedAt = await this.page.evaluate(() => performance.now());
    await this.checkText(
      this.publishStep.locator('app-modal-title .title'),
      data.titles.publishConfirm,
    );
    // Чекбоксы файлов шага подтверждения рисуются позже заголовка; до них "Publish" не реагирует.
    await this.waitFor(this.publishStep.locator('app-check-box input').first(), 'attached');
    await this.waitForButtonClickDelay(nextClickedAt);
    const publishPath = data.api.buildPublish(this.caseId);
    const published = this.startApiWait('POST', publishPath);
    await this.submitPublish(publishPath);
    const response = await published();
    await this.checkEqual(response.ok(), true, 'публикация профиля принята стендом');
    await this.checkEqual(
      new URL(response.request().url()).searchParams.get('folderId'),
      String(this.folderId),
      'публикация в исходную подпапку (folderId)',
    );
    await this.waitFor(this.publishWizard.first(), 'detached');
  }

  /**
   * Нажимает "Publish" на шаге подтверждения и убеждается, что запрос публикации ушёл; клик, который
   * стенд молча отбросил, повторяется после задержки кнопки.
   * @param publishPath Путь API публикации профиля кейса.
   */
  async submitPublish(publishPath: string): Promise<void> {
    for (let attempt = 1; attempt <= data.publishClickAttempts; attempt += 1) {
      const sent = this.page
        .waitForRequest(
          (request) =>
            request.method() === 'POST' && new URL(request.url()).pathname === publishPath,
          { timeout: data.publishRequestTimeoutMs },
        )
        .then(
          () => true,
          () => false,
        );
      await this.click(this.getPublishButton(data.buttons.publish));
      const isSent = await test.step(`Дождаться запроса публикации [попытка=${attempt}]`, () =>
        sent);
      if (isSent) return;
    }
    throw new Error(
      `Запрос ${publishPath} не отправлен после ${data.publishClickAttempts} нажатий`,
    );
  }

  /**
   * Открывает исходную подпапку и дожидается строки профиля кейса (стартовая страница сценария).
   */
  async openSourceFolder(): Promise<void> {
    await this.openPublicSubfolder(this.folderId);
    await this.waitFor(this.caseRow);
  }

  /**
   * Закрывает окно "SELECT A DRAFT FOLDER" кнопкой "Cancel" без подтверждения, если окно открыто.
   */
  async closeDraftFolderModal(): Promise<void> {
    if (!(await this.draftFolderModal.count())) return;
    await this.click(this.getDraftFolderButton(data.buttons.cancel));
    await this.waitFor(this.draftFolderHost, 'detached');
  }

  /**
   * Cleanup кейса: если профиль в корне DRAFT, публикует его обратно в исходную подпапку.
   */
  async publishBackIfDrafted(): Promise<void> {
    if (this.caseProfileId === undefined || this.sourceFolderId === undefined) return;
    await this.openFolderAtRow('draft', this.caseRow);
    if ((await this.caseRow.count()) === 0) return;
    await this.publishToSourceFolder();
  }

  /**
   * Выполняет Preconditions: вход техником A, уборка остатков, исходная PUBLIC-подпапка, копия шаблона,
   * опубликованная в неё, и открытая таблица подпапки.
   */
  async prepareToDraftsRootCase(): Promise<void> {
    await this.logIn();
    await this.deleteCaseData();
    await this.createSourceFolder();
    await this.copyTemplateProfile();
    await this.publishToSourceFolder();
    await this.openSourceFolder();
  }

  /**
   * Выполняет Cleanup: закрывает окно без подтверждения, публикует профиль обратно из DRAFT,
   * удаляет профиль и подпапку кейса.
   */
  async cleanUpToDraftsRootCase(): Promise<void> {
    // Отдельные шаги: ошибка одного не должна пропустить остальные.
    await cleanUpAll([
      () => this.closeDraftFolderModal(),
      () => this.publishBackIfDrafted(),
      () => this.deleteCaseData(),
    ]);
  }

  /**
   * Сценарий AA-900472-001: 3dot строки public-профиля → "To drafts" → "Confirm" с корнем Cal ID;
   * профиль уходит из исходной PUBLIC-подпапки в корень Cal ID на вкладке DRAFT.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkMoveToDraftRoot({
    toDraftsRootPage: page,
    expectedResult,
  }: ToDraftsRootFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: кнопка 3dot в строке профиля.
    await page.openRowMenu(page.caseRow);
    await page.checkVisibility(page.getMenuItem(data.options.toDrafts), expected.dropdown);

    // Шаг 2: опция "To drafts"; корень Cal ID выбран и отмечен галочкой.
    await page.click(page.getMenuItem(data.options.toDrafts));
    await page.checkText(page.draftFolderTitle, data.titles.draftFolderModal, expected.modal);
    await page.checkClass(page.draftRootItem, /\bselected\b/, expected.modal);
    await page.checkVisibility(page.getTreeTick(page.draftRootItem), expected.modal);
    await page.checkElementCount(page.getTreeTick(page.draftFolderModal), 1, expected.modal);

    // Шаг 3: "Confirm" при выбранном корне Cal ID.
    const returned = page.startApiWait('POST', data.api.buildReturnToDraft(page.caseId));
    await page.click(page.getDraftFolderButton(data.buttons.confirm));
    const response = await returned();
    await page.checkEqual(
      response.ok(),
      true,
      'перевод профиля в Draft принят стендом',
      expected.modalClosed,
    );
    await page.checkEqual(
      new URL(response.request().url()).searchParams.get('folderId'),
      'null',
      'перевод в корень Cal ID (folderId=null)',
      expected.modalClosed,
    );
    await page.checkElementCount(page.draftFolderHost, 0, expected.modalClosed);

    // Проверка 3.2: строки нет в исходной подпапке (UI и список API), профиль в корне Cal ID на DRAFT.
    await test.step(`Дождаться ухода строки из подпапки [id=${page.caseId}]`, () =>
      page.caseRow.waitFor({ state: 'detached', timeout: data.apiTimeoutMs }));
    await page.checkElementCount(page.caseRow, 0, expected.moved);
    // Корень DRAFT грузится порциями: открываем его с догрузкой до строки профиля кейса.
    await page.openFolderAtRow('draft', page.caseRow);
    await page.checkElementCount(page.caseRow, 1, expected.moved);
    await page.checkText(page.breadcrumbItems.first(), data.draftRootBreadcrumb, expected.moved);
    await page.checkText(page.breadcrumbLast, formatExactText(data.calId), expected.moved);
    await page.checkText(
      page.caseRow.locator('.profile-name-link'),
      formatExactText(data.profileName),
      expectedResult,
    );
  }
}
