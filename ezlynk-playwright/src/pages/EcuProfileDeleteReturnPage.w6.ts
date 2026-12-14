import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_DELETE_RETURN as data } from '../testdata/ecuProfileDeleteReturn.w6.js';
import { expect } from '../ui/failureEvidence.js';
import { ProfileFolderCreationPage } from './ProfileFolderCreationPage.w6.js';

type DeleteReturnFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileDeleteReturnFixtures.w6.js').test>[2]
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
 * Удаление ECU-профиля из таблицы вложенной Public-папки и с вкладки INFO (кейс AA-900541-001) только через UI:
 * свои строки ищутся прокруткой таблицы с догрузкой порций, id берутся из test-id строк и ответов стенда
 * на действия приложения, уборка удаляет созданное этим прогоном по id.
 */
export class EcuProfileDeleteReturnPage extends ProfileFolderCreationPage {
  /** Id своей папки parent в корне PUBLIC (для Cleanup: удаляется вместе с вложенной папкой). */
  private caseParentId: number | undefined;
  /** Id вложенной Public-папки. */
  private nestedId = 0;
  /** Id первого профиля (во вложенной Public-папке). */
  private firstId = 0;
  /** Id второго профиля (в корне DRAFT). */
  private secondId = 0;
  /** Свои копии, которые могут остаться вне папки parent (для Cleanup). */
  private readonly ownProfileIds = new Set<number>();

  /**
   * Находит заголовок окна удаления профиля.
   * @returns Локатор заголовка "DELETE 1 ITEM".
   */
  get deleteModalTitle(): Locator {
    return this.page.locator('app-delete-ecu-item-modal app-modal-title .title');
  }

  /**
   * Находит кнопку "Delete" окна удаления профиля.
   * @returns Локатор кнопки.
   */
  get deleteModalButton(): Locator {
    return this.getModalButton('app-delete-ecu-item-modal', data.deleteOption);
  }

  /**
   * Находит последнюю крошку breadcrumbs.
   * @returns Локатор последней крошки.
   */
  get lastCrumb(): Locator {
    return this.page.locator('app-breadcrumbs .breadcrumb-item-last');
  }

  /**
   * Находит общий индикатор загрузки страницы.
   * @returns Локатор спиннера загрузки.
   */
  get loadingSpinner(): Locator {
    return this.page.locator('#scripts-loading-spinner-id .loading-spinner-container-new');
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
   * Находит поле "ECU Profile name" окна копирования.
   * @returns Локатор поля имени копии.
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
   * Находит содержимое окна "PROFILE CREATED".
   * @returns Локатор содержимого информационного окна.
   */
  get infoModalContent(): Locator {
    return this.page.locator('app-info-modal .app-modal__content');
  }

  /**
   * Находит видимый шаг визарда "Publish".
   * @returns Локатор активного шага.
   */
  get publishStep(): Locator {
    return this.page.locator('app-move-to-public-modal app-modal-wizard-step:not(.hidden-step)');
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
   * Находит строку профиля в таблице текущей папки по точному имени.
   * @param name Имя ECU-профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRow(name: string): Locator {
    return this.tableRows.filter({
      has: this.page.locator('.profile-name-link', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит строку профиля в таблице текущей папки по id.
   * @param id Id профиля.
   * @returns Локатор строки таблицы.
   */
  getProfileRowById(id: number): Locator {
    return this.page.locator(
      `app-table-body app-table-body-row[test-id="${data.profileRowIdPrefix}${id}"]`,
    );
  }

  /**
   * Находит кнопку 3dot в строке профиля таблицы.
   * @param name Имя профиля.
   * @returns Локатор кнопки 3dot.
   */
  getProfileMenuButton(name: string): Locator {
    return this.getProfileRow(name).locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Находит папку в дереве визарда "Publish" по имени.
   * @param name Имя папки.
   * @returns Локатор узла дерева.
   */
  getPublishTreeItem(name: string): Locator {
    return this.publishStep
      .locator('app-tree .item')
      .filter({ has: this.page.locator(`.item-name[title="${name}"]`) });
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
   * Запускает ожидание ответа стенда на запрос, который отправит само приложение, с увеличенным тайм-аутом.
   * @param path Путь API для названия шага.
   * @param predicate Условие выбора ответа.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startSlowResponseWait(
    path: string,
    predicate: (response: Response) => boolean,
  ): () => Promise<Response> {
    const pending = this.page.waitForResponse(predicate, { timeout: data.slowRequestTimeoutMs });
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа [путь=${path}]`, () => pending);
  }

  /**
   * Запускает ожидание GET порции списка папки Cal ID, которую запросит приложение.
   * @param pathname Путь API списка (public или draft).
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startListWait(pathname: string): () => Promise<Response> {
    return this.startSlowResponseWait(
      pathname,
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === pathname &&
        response.ok(),
    );
  }

  /**
   * Запускает ожидание DELETE /api/ecuProfileItems/delete, который отправит приложение.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startDeleteWait(): () => Promise<Response> {
    return this.startSlowResponseWait(
      data.api.deleteItems,
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === data.api.deleteItems,
    );
  }

  /**
   * Дожидается, пока страница догрузит данные: общий индикатор загрузки скрыт.
   */
  async waitForPageLoaded(): Promise<void> {
    await test.step(`Дождаться загрузки страницы [url=${this.page.url()}]`, () =>
      expect(this.loadingSpinner).toBeHidden({ timeout: data.slowRequestTimeoutMs }));
  }

  /**
   * Догружает порции таблицы прокруткой колёсиком над последней строкой, как пользователь, пока строка
   * не появится или порции не закончатся. Последняя строка сначала прокручивается в видимую область:
   * в длинном корне DRAFT наведение на таблицу без этого сбрасывает прокрутку.
   * @param row Строка таблицы.
   */
  override async scrollToListRow(row: Locator): Promise<void> {
    const listTimeoutMs = 60_000;
    const scrollAttempts = 3;
    for (let portion = 0; portion < 10; portion += 1) {
      if ((await row.count()) > 0) return;
      const shown = await this.tableRows.count();
      if (shown === 0) return;
      let grown = false;
      for (let attempt = 1; attempt <= scrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить таблицу [строк=${shown}, попытка=${attempt}]`, async () => {
          const lastRow = this.tableRows.last();
          await lastRow.scrollIntoViewIfNeeded();
          await lastRow.hover();
          await this.page.mouse.wheel(0, 2000);
        });
        grown = await expect(this.tableRows)
          .not.toHaveCount(shown, { timeout: listTimeoutMs / scrollAttempts })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) return;
    }
  }

  /**
   * Открывает корень DRAFT Cal ID с сортировкой по имени по убыванию и догружает порции до строки профиля;
   * если порция не пришла и строки нет, корень открывается заново.
   * @param row Строка профиля.
   */
  async openDraftRootAtRow(row: Locator): Promise<void> {
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      const listed = this.startListWait(data.api.draftList);
      await this.openRoute(data.routes.draftRootByNameDesc);
      await listed();
      await this.waitFor(this.tableRows.first());
      await this.scrollToListRow(row);
      if ((await row.count()) > 0) return;
    }
  }

  /**
   * Открывает вкладку INFO профиля и меню 3dot его панели действий.
   * @param folder Вкладка Cal ID профиля: public или draft.
   * @param id Id профиля.
   */
  async openProfileInfoMenu(folder: 'public' | 'draft', id: number): Promise<void> {
    await this.openRoute(data.routes.buildProfileInfo(folder, id));
    await this.waitFor(this.infoMenuButton);
    // Кнопка 3dot игнорирует клик, пока страница профиля догружает данные.
    await test.step(`Дождаться загрузки страницы профиля [состояние=${'networkidle'}]`, () =>
      this.page.waitForLoadState('networkidle', { timeout: data.slowRequestTimeoutMs }));
    await this.click(this.infoMenuButton);
  }

  /**
   * Копирует общий профиль "AAT-REAL pub 5" без открытия редактора; копия попадает в DRAFT.
   * Id копии берётся из ответа стенда на запрос создания, отправленный приложением.
   * @param name Имя копии с меткой прогона.
   * @returns Id draft-копии.
   */
  async createProfileCopy(name: string): Promise<number> {
    const copyNamed = this.startSlowResponseWait(
      data.api.copyName,
      (response) => new URL(response.url()).pathname === data.api.copyName,
    );
    await this.openProfileInfoMenu('public', data.sourceProfileId);
    await this.click(this.getMenuItem(data.copyOption));
    // Стенд подставляет имя копии по ответу CopyName; ввод до ответа перезаписывается.
    await copyNamed();
    await this.fill(this.copyNameInput, name);
    if (await this.openInEditorCheckbox.locator('.icon.checked').count())
      await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const created = this.startSlowResponseWait(
      data.api.copyProfile,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.copyProfile,
    );
    await this.click(this.getModalButton('app-modal-footer', 'Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'копирование профиля принято стендом');
    const { id } = (await response.json()) as { id: number };
    this.ownProfileIds.add(id);
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitFor(this.infoModalContent, 'detached');
    return id;
  }

  /**
   * Публикует draft-копию в свою папку: 3dot → "Publish" → папка в дереве → "Next" → "Publish".
   * @param id Id draft-копии.
   * @param folderPath Путь до папки публикации от корня Cal ID (родители раскрываются в дереве).
   * @param folderId Id папки публикации.
   */
  async publishToFolder(id: number, folderPath: string[], folderId: number): Promise<void> {
    await this.openProfileInfoMenu('draft', id);
    await this.click(this.getMenuItem(data.publishOption));
    for (const parent of folderPath.slice(0, -1))
      await this.click(this.getPublishTreeItem(parent).locator('.item-state .icon-dropdown-icon'));
    const folder = this.getPublishTreeItem(folderPath.at(-1) ?? '');
    await this.click(folder.locator('.item-name'));
    await this.waitFor(folder.locator('.item-state img[src*="blue-tick"]'));
    await this.click(this.getPublishButton('Next'));
    await this.checkText(
      this.publishStep.locator('app-modal-title .title'),
      data.confirmPublishingTitle,
    );
    const publishPath = data.api.buildPublish(id);
    const published = this.startSlowResponseWait(
      publishPath,
      (response) =>
        response.request().method() === 'POST' && new URL(response.url()).pathname === publishPath,
    );
    await this.click(this.getPublishButton('Publish'));
    const response = await published();
    await this.checkEqual(response.ok(), true, 'публикация копии принята стендом');
    await this.checkEqual(
      new URL(response.url()).searchParams.get('folderId'),
      String(folderId),
      'папка публикации',
    );
    await this.waitFor(this.publishStep, 'detached');
  }

  /**
   * Создаёт папку в таблице текущей папки через "+ New" → "Create folder" и читает её id из строки.
   * @param name Имя папки.
   * @returns Id созданной папки.
   */
  async createFolderInCurrent(name: string): Promise<number> {
    await this.openCreateFolderModal();
    await this.fill(this.folderNameInput, name);
    await this.submitFolder();
    await this.waitFor(this.modal, 'detached');
    const row = await this.waitForFolderRow(name);
    return this.readFolderId(row.first());
  }

  /**
   * Удаляет свой профиль по id с его вкладки INFO: 3dot → "Delete" → "Delete". Профиль ищется на вкладках
   * PUBLIC и DRAFT; если его нет ни там, ни там (уже удалён), ничего не делает.
   * @param id Идентификатор профиля, созданного этим прогоном.
   */
  async deleteOwnProfileById(id: number): Promise<void> {
    for (const folder of ['public', 'draft'] as const) {
      await this.openRoute(data.routes.buildProfileInfo(folder, id));
      const isFound = await Promise.race([
        this.infoMenuButton.waitFor({ timeout: data.slowRequestTimeoutMs }).then(() => true),
        this.page
          .waitForURL(/\/wp\/notFound/, { timeout: data.slowRequestTimeoutMs })
          .then(() => false),
      ]).catch(() => false);
      if (!isFound) continue;
      await this.waitForPageLoaded();
      await this.click(this.infoMenuButton);
      await this.click(this.getMenuItem(data.deleteOption));
      const deleted = this.startDeleteWait();
      await this.click(this.deleteModalButton);
      const response = await deleted();
      if (!response.ok()) throw new Error(`Удаление профиля ${id}: HTTP ${response.status()}`);
      return;
    }
  }

  /**
   * Выполняет Preconditions: вход техником A; своя папка parent → nested в PUBLIC Cal ID; первый профиль
   * (копия "AAT-REAL pub 5") опубликован в nested; второй профиль (копия) в корне DRAFT;
   * стартовая страница — таблица nested с первым профилем.
   */
  async prepareDeleteProfiles(): Promise<void> {
    await this.logIn();
    await this.openCalIdRoot();
    this.caseParentId = await this.createFolderInCurrent(data.parentFolderName);
    await this.openSubfolder(data.parentFolderName);
    this.nestedId = await this.createFolderInCurrent(data.nestedFolderName);

    this.firstId = await this.createProfileCopy(data.firstProfileName);
    await this.publishToFolder(
      this.firstId,
      [data.parentFolderName, data.nestedFolderName],
      this.nestedId,
    );
    // Опубликованный первый профиль удаляется вместе с папкой parent.
    this.ownProfileIds.delete(this.firstId);
    this.secondId = await this.createProfileCopy(data.secondProfileName);

    const listed = this.startListWait(data.api.publicList);
    await this.openRoute(data.routes.buildFolderRoute(this.nestedId));
    await listed();
    await this.waitFor(this.getProfileRow(data.firstProfileName));
    // Кнопки строк игнорируют клик, пока таблица догружает данные.
    await this.waitForPageLoaded();
  }

  /**
   * Выполняет Cleanup: удаляет по id свою папку parent (с содержимым) и оставшиеся свои копии.
   */
  async deleteCaseData(): Promise<void> {
    if (this.page.isClosed()) return;
    if (this.caseParentId !== undefined) {
      await this.deleteOwnFolderById(this.caseParentId);
      this.caseParentId = undefined;
    }
    for (const id of [...this.ownProfileIds]) {
      await this.deleteOwnProfileById(id);
      this.ownProfileIds.delete(id);
    }
  }

  /**
   * Сценарий AA-900541-001: удаление первого профиля из таблицы вложенной Public-папки и второго — с его
   * вкладки INFO, открытой из таблицы корня DRAFT.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkDeleteReturn({
    profilePage: page,
    expectedResult,
  }: DeleteReturnFixtures): Promise<void> {
    const { expected } = data;
    const firstRow = page.getProfileRow(data.firstProfileName);
    const secondRow = page.getProfileRow(data.secondProfileName);
    const deleteItem = page.getMenuItem(data.deleteOption);

    // Шаг 1: 3dot в строке первого профиля.
    await page.hover(firstRow);
    await page.click(page.getProfileMenuButton(data.firstProfileName));
    await page.checkVisibility(deleteItem, expected.firstMenu);

    // Шаг 2: опция "Delete".
    await page.click(deleteItem);
    await page.checkText(page.deleteModalTitle, data.deleteModalTitle, expected.firstModal);

    // Шаг 3: "Delete" в окне "DELETE 1 ITEM".
    const firstDeleted = page.startDeleteWait();
    await page.click(page.deleteModalButton);
    await page.checkEqual(
      (await firstDeleted()).ok(),
      true,
      'удаление первого профиля',
      expected.tableUpdated,
    );
    await page.checkElementCount(page.deleteModalTitle, 0, expected.tableUpdated);
    await page.checkUrl(
      page.page,
      data.routes.buildFolderUrl(page.nestedId),
      {},
      expected.tableUpdated,
    );
    await page.checkText(page.lastCrumb, data.nestedFolderName, expected.tableUpdated);
    await page.checkElementCount(firstRow, 0, expected.tableUpdated);
    // Таблица папки, открытая заново, тоже без первого профиля: удаление сохранено стендом.
    const nestedListed = page.startListWait(data.api.publicList);
    await page.openRoute(data.routes.buildFolderRoute(page.nestedId));
    await nestedListed();
    await page.waitForPageLoaded();
    await page.checkText(page.lastCrumb, data.nestedFolderName, expected.tableUpdated);
    await page.scrollToListRow(page.getProfileRowById(page.firstId));
    await page.checkElementCount(page.getProfileRowById(page.firstId), 0, expected.tableUpdated);

    // Шаг 4: вкладка INFO второго профиля из таблицы корня DRAFT.
    await page.openDraftRootAtRow(secondRow);
    await page.click(secondRow.locator('.profile-name-link'));
    await page.checkUrl(
      page.page,
      data.routes.buildDraftInfoUrl(page.secondId),
      {},
      expected.infoOpened,
    );
    await page.checkText(page.activeProfileTab, data.infoTabText, expected.infoOpened);
    await page.checkText(page.lastCrumb, data.secondProfileName, expected.infoOpened);

    // Шаг 5: 3dot вкладки INFO.
    await page.waitFor(page.infoMenuButton);
    // Кнопка 3dot игнорирует клик, пока страница профиля догружает данные.
    await page.waitForPageLoaded();
    await page.click(page.infoMenuButton);
    await page.checkVisibility(deleteItem, expected.secondMenu);

    // Шаг 6: опция "Delete".
    await page.click(deleteItem);
    await page.checkText(page.deleteModalTitle, data.deleteModalTitle, expected.secondModal);

    // Шаг 7: "Delete" в окне "DELETE 1 ITEM".
    const secondDeleted = page.startDeleteWait();
    const draftListed = page.startListWait(data.api.draftList);
    await page.click(page.deleteModalButton);
    await page.checkEqual(
      (await secondDeleted()).ok(),
      true,
      'удаление второго профиля',
      expected.draftRootOpened,
    );
    page.ownProfileIds.delete(page.secondId);
    await draftListed();
    await page.checkElementCount(page.deleteModalTitle, 0, expected.draftRootOpened);
    await page.checkUrl(page.page, data.routes.draftRootUrl, {}, expected.draftRootOpened);
    await page.checkText(page.lastCrumb, data.calId, expected.draftRootOpened);
    await page.checkVisibility(page.tableRows.first(), expected.draftRootOpened);
    await page.checkElementCount(secondRow, 0, expected.draftRootOpened);
    // Догруженные прокруткой порции открытой таблицы корня DRAFT тоже без второго профиля.
    await page.scrollToListRow(page.getProfileRowById(page.secondId));
    await page.checkElementCount(page.getProfileRowById(page.secondId), 0, expectedResult);
  }
}
