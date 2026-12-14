import { test, type Locator, type Page, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { COPY_TIER_BEFORE_CHANGE as data } from '../testdata/copyTierBeforeChange.w5.js';
import { expect } from '../ui/failureEvidence.js';
import {
  deleteOwnProfileById,
  findProfileRowByName,
  formatExactText,
  openFolderAtRow,
  readRowProfileId,
  selectTechnicianPortal,
} from './CopyTierBeforeChangeRecipient.w5-1.js';
import { WebPageObject } from './WebPageObject.w5-1.js';

type CopyTierFixtures = Parameters<
  Parameters<typeof import('../testdata/copyTierBeforeChangeFixtures.w5.js').test>[2]
>[0];

/** Запись техника из ответа списка "SHARED BY ME". */
type SharedByMeRecord = { companyId?: number; companyEmail?: string };

/** Тир профиля из ответа стенда. */
type TierRecord = { id: number; name: string; mapCatalogIds?: number[] };

/** Группа каталога мап: подгруппы — узлы дерева, группы параметров — строки внутри мапы. */
type CatalogGroup = {
  id: number;
  subGroups?: CatalogGroup[];
  parameterGroups?: Array<{ id: number }>;
};

/** Каталог мап профиля: тиры с id мап и корни каталога модулей. */
type ProfileMapsBody = {
  tiers?: TierRecord[];
  ecuProfileMaps?: { ecm?: CatalogGroup | null; tcm?: CatalogGroup | null };
};

/**
 * Техник A кейса AA-900689-001: собственная public-копия "AAT-REAL ECMTCM 1" (профиль-оригинал кейса),
 * мапы её тира "Tier #3" на экране "Manage tiers" ECU Editor, шара технику B и смена тира шары в окне
 * "MY SHARED ECU PROFILES"; подготовка и уборка кейса.
 */
export class CopyTierBeforeChangePage extends WebPageObject {
  private caseProfileId: number | undefined;

  /**
   * Связывает страницу техника A с браузерной страницей теста.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит кнопку 3dot на вкладке INFO профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Находит поле имени окна "Copy".
   * @returns Локатор поля.
   */
  get copyNameInput(): Locator {
    return this.page.locator('input[formcontrolname="name"]');
  }

  /**
   * Находит чекбокс "Open in editor" окна "Copy".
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
   * Находит видимый шаг открытого визарда.
   * @returns Локатор активного шага.
   */
  get wizardStep(): Locator {
    return this.page.locator('app-modal-wizard-step:not(.hidden-step)');
  }

  /**
   * Находит заголовок видимого шага визарда.
   * @returns Локатор заголовка шага.
   */
  get wizardTitle(): Locator {
    return this.wizardStep.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку видимого шага визарда по тексту.
   * @param text Текст кнопки.
   * @returns Локатор кнопки.
   */
  getWizardButton(text: string): Locator {
    return this.wizardStep.locator('app-button').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит пункт открытого контекстного меню.
   * @param text Текст пункта.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: formatExactText(text) });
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
   * Ставит ожидание ответа, который отправит само приложение.
   * @param description Описание запроса для отчёта.
   * @param predicate Условие ответа.
   * @param timeout Тайм-аут ожидания.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startSlowResponseWait(
    description: string,
    predicate: (response: Response) => boolean,
    timeout: number,
  ): () => Promise<Response> {
    const pending = this.page.waitForResponse(predicate, { timeout });
    pending.catch(() => undefined);
    return () => test.step(`Дождаться HTTP-ответа [путь=${description}]`, () => pending);
  }

  /** Шара технику B создана: Cleanup возвращает её тир на "Tier #3". */
  private shared = false;

  /** Узлы дерева, которые даёт тир "Full access" профиля-оригинала. */
  fullCatalog: number[] = [];

  private recipientCompanyId: number | undefined;

  /** Вкладка ECU Editor владельца для экрана "Manage tiers". */
  private ownerEditor: Page | undefined;

  /** Вход техником A выполнен: Cleanup может работать со стендом. */
  private loggedIn = false;

  /** Id мап тира кейса по названию (из дерева экрана "Manage tiers"). */
  readonly tierMapIds = new Map<string, number>();

  /** Узлы дерева, которые даёт тир кейса владельца (мапы тира без строк параметров). */
  tierCatalog: number[] = [];

  /**
   * Возвращает id профиля-оригинала, созданного в Preconditions.
   * @returns Идентификатор профиля.
   */
  get caseId(): number {
    if (this.caseProfileId === undefined) throw new Error('Профиль кейса не создан');
    return this.caseProfileId;
  }

  /**
   * Возвращает открытую вкладку ECU Editor владельца.
   * @returns Страница редактора.
   */
  get editorPage(): Page {
    if (!this.ownerEditor) throw new Error('ECU Editor владельца не открыт');
    return this.ownerEditor;
  }

  /**
   * Находит кнопку с именем профиля в шапке ECU Editor владельца.
   * @returns Локатор кнопки меню профиля.
   */
  get editorProfileName(): Locator {
    return this.editorPage.locator('.dropdown-toggle .ecu-profile-name');
  }

  /**
   * Находит опцию "Manage tiers" меню профиля в шапке ECU Editor.
   * @returns Локатор опции.
   */
  get manageTiersOption(): Locator {
    return this.editorPage
      .locator('ul.dropdown-menu-header-right li')
      .filter({ hasText: formatExactText(data.menu.manageTiers) });
  }

  /**
   * Находит столбцы тиров экрана "Manage tiers".
   * @returns Локатор столбцов.
   */
  get tierColumns(): Locator {
    return this.editorPage.locator('.tier-tree');
  }

  /**
   * Находит заголовок корня дерева экрана "Manage tiers" (тот же заголовок есть в левом меню).
   * @returns Локатор заголовка корня.
   */
  get tierTreeRootHeader(): Locator {
    return this.editorPage
      .locator('[id^="tiers_menu_"][id$="_title"] .nav-menu-header')
      .filter({ hasText: formatExactText(data.mapRoot) });
  }

  /**
   * Находит счётчик "N profiles" записи Cal ID кейса в списке шар техника B.
   * @returns Локатор счётчика.
   */
  get calIdCountCell(): Locator {
    return this.page
      .locator('app-sharing-cal-id-list app-table-body-row')
      .filter({ has: this.page.locator('.calid', { hasText: formatExactText(data.calId) }) })
      .locator('.calid-count');
  }

  /**
   * Находит окно "MY SHARED ECU PROFILES".
   * @returns Локатор содержимого окна.
   */
  get profilesModal(): Locator {
    return this.page.locator('app-ecu-profiles-shared-by-me .modal-adaptive-content-holder');
  }

  /**
   * Находит секцию "ALREADY SHARED" окна.
   * @returns Локатор секции.
   */
  get alreadySharedList(): Locator {
    return this.profilesModal.locator('app-shared-by-me-ecu-profiles-list').filter({
      has: this.page.locator('.shared-by-me-ecu-profiles-list__title._shared'),
    });
  }

  /**
   * Находит секцию "AVAILABLE FOR SHARING" окна.
   * @returns Локатор секции.
   */
  get availableList(): Locator {
    return this.profilesModal.locator('app-shared-by-me-ecu-profiles-list').filter({
      has: this.page.locator('.shared-by-me-ecu-profiles-list__title._to-share'),
    });
  }

  /**
   * Находит кнопку "Done" окна.
   * @returns Локатор кнопки.
   */
  get doneButton(): Locator {
    return this.profilesModal.locator('app-button.done-button');
  }

  /**
   * Находит контрол тира профиля кейса в секции "ALREADY SHARED".
   * @returns Локатор дропдауна тира.
   */
  get sharedTierControl(): Locator {
    return this.findModalProfile(this.alreadySharedList).locator(
      'app-ecu-profile-tiers-list-for-sharing app-dropdown',
    );
  }

  /**
   * Находит выбранный тир профиля кейса в секции "ALREADY SHARED".
   * @returns Локатор названия тира.
   */
  get sharedTierValue(): Locator {
    return this.sharedTierControl.locator('app-dropdown-match .content');
  }

  /**
   * Находит строку профиля кейса в секции окна.
   * @param list Секция "ALREADY SHARED" или "AVAILABLE FOR SHARING".
   * @returns Локатор строки профиля.
   */
  findModalProfile(list: Locator): Locator {
    return list.locator(`li._ecu-profile[title="${data.profileName}"]`);
  }

  /**
   * Находит кнопку шаринга строки профиля кейса в заданном состоянии.
   * @param list Секция окна.
   * @param state Класс состояния: "_to-share" ("Share") или "_to-unshare" ("Unshare").
   * @returns Локатор кнопки.
   */
  findModalShareButton(list: Locator, state: '_to-share' | '_to-unshare'): Locator {
    return this.findModalProfile(list).locator(
      `.share-ecu-profiles-and-folders-tree__share-button.${state}`,
    );
  }

  /**
   * Находит строку мапы дерева экрана "Manage tiers" по полному названию (название в строке задвоено).
   * @param name Название мапы.
   * @returns Локатор строки заголовка мапы (id вида tiers_menu_<mapId>_title).
   */
  findTierTreeMap(name: string): Locator {
    return this.editorPage.locator(data.tierTreeTitles).filter({
      has: this.editorPage.locator('.name-fullname', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Ожидает видимость элемента с увеличенным тайм-аутом для медленных загрузок стенда.
   * @param locator Локатор ожидаемого элемента.
   */
  async waitForSlowElement(locator: Locator): Promise<void> {
    await test.step(`Дождаться состояния элемента [локатор=${locator}, тайм-аут=${data.slowResponseTimeoutMs}]`, () =>
      locator.waitFor({ state: 'visible', timeout: data.slowResponseTimeoutMs }));
  }

  /**
   * Ставит ожидание ответа API страницы владельца: списки шар, PUT шары и публикация под нагрузкой
   * стенда отвечают дольше минуты, поэтому тайм-аут — slowResponseTimeoutMs.
   * @param method HTTP-метод запроса.
   * @param path Путь API.
   * @param prefix Сравнивать путь по началу, а не целиком.
   * @returns Функция ожидания ответа внутри шага отчёта.
   */
  startApiWait(method: string, path: string, prefix = false): () => Promise<Response> {
    return this.startSlowResponseWait(
      path,
      (response) => {
        const pathname = new URL(response.url()).pathname;
        return (
          response.request().method() === method &&
          (prefix ? pathname.startsWith(path) : pathname === path)
        );
      },
      data.slowResponseTimeoutMs,
    );
  }

  /**
   * Ставит ожидание ответа API вкладки ECU Editor владельца.
   * @param method HTTP-метод запроса.
   * @param path Шаблон пути API.
   * @returns Функция ожидания успешного ответа внутри шага отчёта.
   */
  startEditorApiWait(method: string, path: RegExp): () => Promise<Response> {
    const pending = this.editorPage.waitForResponse(
      (response) =>
        response.request().method() === method && path.test(new URL(response.url()).pathname),
      { timeout: data.slowResponseTimeoutMs },
    );
    pending.catch(() => undefined);
    return async () => {
      const response =
        await test.step(`Дождаться HTTP-ответа [метод=${method}, путь=${path}]`, () => pending);
      await this.checkEqual(response.ok(), true, `успешный ответ ${method} ${path}`);
      return response;
    };
  }

  /**
   * Открывает путь стенда: полная загрузка страниц стенда под нагрузкой бывает дольше минуты,
   * поэтому ждём только DOM, а нужные элементы и ответы API ждут вызывающие методы.
   * @param path Путь внутри веб-приложения.
   */
  async openRoute(path: string): Promise<void> {
    await test.step(`Открыть страницу стенда [путь=${path}]`, async () => {
      await this.page.goto(new URL(path, data.recipientCredentials.baseUrl).href, {
        timeout: data.slowResponseTimeoutMs,
        waitUntil: 'domcontentloaded',
      });
    });
  }

  /**
   * Выполняет вход техником A и выбирает портал TECHNICIAN; клик "Access now", потерянный стендом,
   * повторяется, а загрузка формы ждёт только DOM (полная загрузка стенда бывает дольше минуты).
   */
  async logIn(): Promise<void> {
    const { email, password } = data.ownerCredentials;
    const emailInput = this.page.locator('input[name="email"]');
    await test.step(`Открыть форму входа [учётная_запись=${'TECH_A_EMAIL'}]`, async () => {
      await this.page.goto(data.recipientCredentials.baseUrl, {
        timeout: data.slowResponseTimeoutMs,
        waitUntil: 'domcontentloaded',
      });
      await emailInput.waitFor({ timeout: data.slowResponseTimeoutMs });
    });
    await this.fill(emailInput, email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, {
        timeout: data.slowResponseTimeoutMs,
        waitUntil: 'commit',
      });
    });
    await selectTechnicianPortal(this.page);
  }

  /**
   * Находит профиль "AAT-REAL ECMTCM 1" в корне PUBLIC (сортировка по имени по убыванию, догрузка
   * порций прокруткой) и читает его id из строки таблицы.
   * @returns Идентификатор профиля из кейса.
   */
  async findSourceProfileId(): Promise<number> {
    const row = findProfileRowByName(this.page, data.sourceProfileName);
    await openFolderAtRow((path) => this.openRoute(path), this.page, 'public', row);
    return readRowProfileId(row);
  }

  /**
   * Выбирает опцию меню 3dot вкладки INFO профиля.
   * @param option Текст опции меню.
   */
  async selectProfileOption(option: string): Promise<void> {
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(option));
  }

  /**
   * Создаёт public-профиль кейса: "Copy" шаблона (копия попадает в DRAFT) и "Publish" в корень PUBLIC.
   * Id копии — из ответа стенда на "Create".
   * @param templateId Идентификатор профиля "AAT-REAL ECMTCM 1".
   * @param name Имя нового профиля.
   * @returns Идентификатор созданного профиля.
   */
  async createPublicProfile(templateId: number, name: string): Promise<number> {
    await this.openProfileInfo('public', templateId);
    const copyName = this.startApiWait('PUT', data.api.copyName);
    await this.selectProfileOption(data.menu.copy);
    await copyName();
    await this.fill(this.copyNameInput, name);
    if (await this.openInEditorCheckbox.locator('.icon.checked').count())
      await this.click(this.openInEditorCheckbox);
    await this.checkElementCount(this.openInEditorCheckbox.locator('.icon.checked'), 0);
    const created = this.startApiWait('POST', data.api.editableCopy);
    await this.click(this.getModalButton('app-modal-footer', 'Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'копирование профиля принято стендом');
    const { id } = (await response.json()) as { id: number };
    this.caseProfileId = id;
    await this.click(this.getModalButton('app-info-modal', 'OK'));
    await this.waitFor(this.infoModalContent, 'detached');

    await this.openProfileInfo('draft', id);
    await this.selectProfileOption(data.menu.publish);
    await this.checkText(this.wizardTitle, data.publishSteps.folder);
    await this.click(this.getWizardButton('Next'));
    await this.checkText(this.wizardTitle, data.publishSteps.confirm);
    const published = this.startApiWait('POST', `/api/ECUProfile/${id}/Publish`);
    await this.click(this.getWizardButton('Publish'));
    await this.checkEqual((await published()).ok(), true, 'публикация профиля принята стендом');
    // После Publish приложение само переходит на INFO public-профиля.
    await this.checkUrl(this.page, new RegExp(`/list/public/${data.calId}/profile/${id}/info`));
    await this.waitFor(this.profileMenuButton);
    return id;
  }

  /**
   * Открывает вкладку INFO профиля и дожидается меню 3dot. Под нагрузкой стенд иногда зависает на
   * спиннере загрузки дольше тайм-аута ожидания: тогда страница открывается заново.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param id Идентификатор профиля.
   */
  async openProfileInfo(folder: 'public' | 'draft', id: number): Promise<void> {
    const route = folder === 'public' ? data.routes.calIdRoot : data.routes.draftRoot;
    const path = `${route}/profile/${id}/info`;
    const url = new URL(path, data.recipientCredentials.baseUrl).href;
    await test.step(`Открыть вкладку INFO профиля [путь=${path}]`, () =>
      expect(async () => {
        await this.page.goto(url, {
          timeout: data.slowResponseTimeoutMs / 2,
          waitUntil: 'domcontentloaded',
        });
        await this.profileMenuButton.waitFor({
          state: 'visible',
          timeout: data.slowResponseTimeoutMs / 2,
        });
      }).toPass({ timeout: data.slowResponseTimeoutMs * 2 }));
  }

  /**
   * Открывает профиль-оригинал в ECU Editor владельца: вкладка INFO → 3dot → "Open in Editor".
   * При открытии редактор сам запрашивает каталог мап и тиры профиля (GET /api/ECUProfileMaps/<id>):
   * этот ответ приложения и возвращается.
   * @returns Каталог мап профиля из ответа на запрос редактора.
   */
  async openOwnerEditor(): Promise<ProfileMapsBody> {
    await this.closeOwnerEditor();
    await this.openProfileInfo('public', this.caseId);
    await this.click(this.profileMenuButton);
    const context = this.page.context();
    const opened = context.waitForEvent('page', { timeout: data.editorTimeoutMs });
    opened.catch(() => undefined);
    const mapsPath = `${data.api.profileMaps}${this.caseId}`;
    // Редактор открывается в новой вкладке: ответ ловится на уровне контекста, до появления вкладки.
    /**
     * Проверяет, что ответ — каталог мап профиля-оригинала, запрошенный редактором.
     * @param response Ответ в контексте браузера владельца.
     * @returns true для GET каталога мап профиля.
     */
    const isMapsResponse = (response: Response) =>
      response.request().method() === 'GET' && new URL(response.url()).pathname === mapsPath;
    const maps = context.waitForEvent('response', {
      predicate: isMapsResponse,
      timeout: data.editorTimeoutMs,
    });
    maps.catch(() => undefined);
    await this.click(this.getMenuItem(data.menu.openInEditor));
    this.ownerEditor =
      await test.step(`Дождаться вкладки ECU Editor [профиль=${data.profileName}]`, () => opened);
    const response = await test.step(`Дождаться каталога мап редактора [путь=${mapsPath}]`, () =>
      maps);
    await this.checkEqual(response.ok(), true, `успешный ответ GET ${mapsPath}`);
    const body = (await response.json()) as ProfileMapsBody;
    await test.step(`Дождаться шапки ECU Editor [профиль=${data.profileName}]`, () =>
      this.editorProfileName.waitFor({ timeout: data.editorTimeoutMs }));
    return { tiers: body.tiers, ecuProfileMaps: body.ecuProfileMaps };
  }

  /**
   * Открывает экран "Manage tiers" из меню профиля в шапке редактора.
   * @returns Тиры профиля из ответа стенда.
   */
  async openManageTiers(): Promise<TierRecord[]> {
    const listed = this.startEditorApiWait('GET', data.api.tiersList);
    await this.click(this.editorProfileName);
    await this.click(this.manageTiersOption);
    const response = await listed();
    await test.step(`Дождаться столбцов тиров [экран=${data.menu.manageTiers}]`, () =>
      this.tierColumns.first().waitFor({ timeout: data.editorTimeoutMs }));
    return (await response.json()) as TierRecord[];
  }

  /**
   * Раскрывает корень дерева "Manage tiers", пока мапа скрыта (клик по раскрытому корню свернул бы его),
   * и читает id мапы из id её строки.
   * @param name Название мапы.
   * @returns Идентификатор каталога мапы.
   */
  async readTierTreeMapId(name: string): Promise<number> {
    const title = this.findTierTreeMap(name);
    const fullName = title.locator('.name-fullname');
    await test.step(`Открыть дерево мап [корень=${data.mapRoot}, мапа=${name}]`, () =>
      expect(async () => {
        if (!(await fullName.isVisible()))
          await this.tierTreeRootHeader.click({ timeout: data.editorTimeoutMs / 8 });
        await fullName.waitFor({ state: 'visible', timeout: data.editorTimeoutMs / 24 });
      }).toPass({ timeout: data.editorTimeoutMs }));
    const id = await this.getAttribute(title, 'id', { required: true });
    const match = /^tiers_menu_(\d+)_title$/.exec(id);
    if (!match) throw new Error(`Неожиданный id узла мапы: ${id}`);
    return Number(match[1]);
  }

  /**
   * Отмечает мапу в столбце тира кейса и дожидается автосохранения доступа.
   * @param tierId Идентификатор тира кейса.
   * @param name Название мапы.
   */
  async selectTierMap(tierId: number, name: string): Promise<void> {
    const mapId = await this.readTierTreeMapId(name);
    this.tierMapIds.set(name, mapId);
    const checkbox = this.editorPage.locator(`#tier_${tierId}_${mapId}_input`);
    if (await checkbox.isChecked()) return;
    const saved = this.startEditorApiWait('PUT', data.api.addCatalogs);
    // check() не подходит: состояние поля меняется асинхронно после ответа стенда.
    await this.click(checkbox);
    const response = await saved();
    const body = response.request().postDataJSON() as { mapCatalogId: number };
    await this.checkEqual(body.mapCatalogId, mapId, `мапа "${name}" в запросе доступа тира`);
    await this.checkCheckbox(checkbox);
  }

  /**
   * Добавляет мапы кейса в тир "Tier #3" профиля-оригинала на экране "Manage tiers", затем открывает
   * редактор заново и запоминает узлы дерева "Tier #3" и "Full access" из каталога мап, который
   * редактор запросил при открытии.
   */
  async fillCaseTier(): Promise<void> {
    await this.openOwnerEditor();
    const tiers = await this.openManageTiers();
    const tier = tiers.find((item) => item.name === data.caseTier);
    if (!tier) throw new Error(`Предусловие не выполнено: у профиля нет тира ${data.caseTier}`);
    for (const name of data.tierMaps) await this.selectTierMap(tier.id, name);
    const maps = await this.openOwnerEditor();
    this.tierCatalog = this.getTierCatalog(maps, data.caseTier);
    this.fullCatalog = this.getTierCatalog(maps, data.newTier);
    await this.closeOwnerEditor();
  }

  /**
   * Закрывает вкладку ECU Editor владельца, если она открыта.
   */
  async closeOwnerEditor(): Promise<void> {
    const editor = this.ownerEditor;
    this.ownerEditor = undefined;
    if (!editor || editor.isClosed()) return;
    await test.step(`Закрыть вкладку ECU Editor [профиль=${data.profileName}]`, () =>
      editor.close());
  }

  /**
   * Открывает вкладку "SHARED BY ME" и запоминает id компании техника B из ответа списка.
   */
  async openSharedByMe(): Promise<void> {
    // Уход со страницы: иначе ожидание списка шар поймает ответ старой страницы.
    await this.openRoute(data.routes.customers);
    const listed = this.startApiWait('GET', data.api.sharedByMe);
    await this.openRoute(data.routes.sharedByMe);
    const body = (await (await listed()).json()) as { records?: SharedByMeRecord[] };
    await test.step(`Запомнить запись техника B [учётная_запись=${'TECH_B_EMAIL'}]`, () => {
      const email = data.recipientCredentials.email.toLowerCase();
      const record = (body.records ?? []).find(
        (item) => item.companyEmail?.toLowerCase() === email,
      );
      if (record?.companyId === undefined)
        throw new Error('Предусловие не выполнено: техника B нет в списке SHARED BY ME');
      this.recipientCompanyId = record.companyId;
    });
  }

  /**
   * Открывает окно "MY SHARED ECU PROFILES" записи Cal ID кейса у техника B и дожидается строки профиля.
   */
  async openProfilesModal(): Promise<void> {
    await this.openSharedByMe();
    const companyId = this.recipientCompanyId;
    if (companyId === undefined) throw new Error('Запись техника B не прочитана');
    await this.openRoute(`${data.routes.sharedByMe}/${companyId}`);
    await this.waitForSlowElement(this.calIdCountCell);
    const lists = this.startApiWait('POST', data.api.sharedByMeProfiles);
    await this.click(this.calIdCountCell);
    await lists();
    await this.waitForSlowElement(this.profilesModal);
    const row = this.findModalProfile(this.alreadySharedList).or(
      this.findModalProfile(this.availableList),
    );
    await this.scrollModalListToRow(row);
    await this.waitForSlowElement(row);
  }

  /**
   * Догружает прокруткой секции окна "MY SHARED ECU PROFILES", пока строка профиля кейса не появится:
   * секции приходят порциями по 30, и при накопленных на стенде профилях строка бывает за пределами
   * первой порции.
   * @param row Строка профиля в окне.
   */
  async scrollModalListToRow(row: Locator): Promise<void> {
    const bars = this.profilesModal.locator('.shared-by-me-ecu-profiles-list__scrollbar');
    const rows = bars.locator('li');
    await test.step(`Дождаться секций окна [локатор=${bars}]`, () =>
      bars
        .first()
        .waitFor({ timeout: data.listPortionTimeoutMs })
        .catch(() => undefined));
    for (let portion = 0; portion < data.modalMaxPortions; portion += 1) {
      if ((await row.filter({ visible: true }).count()) > 0) return;
      const shown = await rows.count();
      if (shown === 0) return;
      let grown = false;
      for (let attempt = 1; attempt <= data.folderOpenAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить секции окна до следующей порции [строк=${shown}, попытка=${attempt}]`, () =>
          bars.evaluateAll((elements, rewind) => {
            for (const element of elements) {
              if (rewind) element.scrollTop = 0;
              element.scrollTop = element.scrollHeight;
            }
          }, attempt > 1));
        grown = await expect(rows)
          .not.toHaveCount(shown, { timeout: data.listPortionTimeoutMs })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) return;
    }
  }

  /**
   * Нажимает "Done" окна, дожидается сохранения шары и закрытия окна.
   */
  async submitDone(): Promise<void> {
    const saved = this.startApiWait('PUT', data.api.share);
    await this.click(this.doneButton);
    const response = await saved();
    await this.checkEqual(response.ok(), true, 'изменение шары принято стендом');
    await this.waitFor(this.profilesModal, 'detached');
  }

  /**
   * Шарит профиль кейса технику B: "AVAILABLE FOR SHARING" → "Share" → "Done".
   */
  async submitRecipientShare(): Promise<void> {
    await this.openProfilesModal();
    if (await this.findModalProfile(this.alreadySharedList).count()) return;
    await this.click(this.findModalShareButton(this.availableList, '_to-share'));
    await this.waitFor(this.findModalShareButton(this.availableList, '_to-unshare'));
    await this.submitDone();
  }

  /**
   * Открывает окно "MY SHARED ECU PROFILES" и выбирает тир профиля кейса в секции "ALREADY SHARED".
   * @param tier Название тира.
   * @returns Тир шары до выбора.
   */
  async selectSharedTierOption(tier: string): Promise<string> {
    await this.openProfilesModal();
    await this.waitForSlowElement(this.sharedTierValue);
    const current = await test.step(`Прочитать тир шары [профиль=${data.profileName}]`, async () =>
      ((await this.sharedTierValue.textContent()) ?? '').trim());
    const option = this.sharedTierControl
      .locator('app-dropdown-item:visible')
      .filter({ hasText: formatExactText(tier) });
    await this.click(this.sharedTierControl);
    await this.waitFor(option);
    await this.click(option);
    await this.checkText(this.sharedTierValue, formatExactText(tier));
    return current;
  }

  /**
   * Нажимает "Done" окна после выбора тира: при смене тира дожидается сохранения шары, иначе —
   * только закрытия окна (стенду нечего сохранять).
   * @param changed Тир шары изменился.
   */
  async confirmSharedTier(changed: boolean): Promise<void> {
    if (changed) {
      await this.submitDone();
      return;
    }
    await this.click(this.doneButton);
    await this.waitFor(this.profilesModal, 'detached');
  }

  /**
   * Выбирает тир профиля кейса в секции "ALREADY SHARED" окна "MY SHARED ECU PROFILES" и нажимает "Done".
   * @param tier Название тира.
   */
  async selectSharedTier(tier: string): Promise<void> {
    const current = await this.selectSharedTierOption(tier);
    await this.confirmSharedTier(current !== tier);
  }

  /**
   * Шаги 2–3: владелец меняет тир шары оригинала с "Tier #3" на "Full access" и нажимает "Done".
   */
  async updateSharedTier(): Promise<void> {
    const current = await this.selectSharedTierOption(data.newTier);
    await this.checkEqual(current, data.caseTier, 'тир шары до смены');
    await this.confirmSharedTier(true);
  }

  /**
   * Собирает id групп параметров каталога: это строки внутри параметрических мап, а не узлы дерева.
   * @param group Группа каталога.
   * @param ids Накопитель id.
   * @returns Накопитель id.
   */
  collectParameterIds(group: CatalogGroup | null | undefined, ids: Set<number>): Set<number> {
    if (!group) return ids;
    for (const parameter of group.parameterGroups ?? []) ids.add(parameter.id);
    for (const child of group.subGroups ?? []) this.collectParameterIds(child, ids);
    return ids;
  }

  /**
   * Вычисляет узлы дерева, которые даёт тир: id мап тира без строк параметров.
   * @param body Каталог мап профиля.
   * @param name Название тира.
   * @returns Отсортированные id узлов дерева.
   */
  getTierCatalog(body: ProfileMapsBody, name: string): number[] {
    const tier = (body.tiers ?? []).find((item) => item.name === name);
    const parameters = new Set<number>();
    this.collectParameterIds(body.ecuProfileMaps?.ecm, parameters);
    this.collectParameterIds(body.ecuProfileMaps?.tcm, parameters);
    return (tier?.mapCatalogIds ?? []).filter((id) => !parameters.has(id)).sort((a, b) => a - b);
  }

  /**
   * Preconditions техника A: вход, профиль-оригинал (public-копия "AAT-REAL ECMTCM 1"), мапы кейса
   * в его "Tier #3" и каталоги "Tier #3" и "Full access", шара технику B, тир "Tier #3" + "Done".
   */
  async prepareOwnerShare(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
    const sourceId = await this.findSourceProfileId();
    await this.createPublicProfile(sourceId, data.profileName);
    await this.fillCaseTier();
    await this.submitRecipientShare();
    this.shared = true;
    await this.selectSharedTier(data.caseTier);
  }

  /**
   * Cleanup техника A: тир шары возвращается на "Tier #3" + "Done", затем редактор владельца
   * закрывается и профиль-оригинал этого прогона удаляется по id (удаление снимает шару с получателя).
   */
  async cleanUpOwnerShare(): Promise<void> {
    if (!this.loggedIn || this.page.isClosed()) return;
    const id = this.caseProfileId;
    await cleanUpAll([
      async () => {
        if (this.shared && id !== undefined) await this.selectSharedTier(data.caseTier);
      },
      () => this.closeOwnerEditor(),
      async () => {
        if (id !== undefined) await deleteOwnProfileById(this, id);
      },
    ]);
    this.shared = false;
    this.caseProfileId = undefined;
  }

  /**
   * Сценарий AA-900689-001: техник B создаёт копию профиля, расшаренного с тиром "Tier #3", владелец
   * меняет тир оригинала на "Full access", а копия в ECU Editor сохраняет мапы "Tier #3".
   * @param fixtures Техник A и техник B после Preconditions и текст пункта 4.1.
   */
  static async checkCopyKeepsTierMaps({
    copyTierPage: page,
    copyTierRecipient: recipient,
    expectedResult,
  }: CopyTierFixtures): Promise<void> {
    const { expected } = data;
    const catalog = page.tierCatalog;
    // Тир без мап кейса или "Full access" не шире "Tier #3" сделали бы проверку бессмысленной.
    for (const name of data.tierMaps)
      await page.checkContains(
        catalog,
        page.tierMapIds.get(name),
        `мапа "${name}" в тире владельца`,
      );
    await page.checkBelow(
      catalog.length,
      page.fullCatalog.length,
      'узлы "Tier #3" против "Full access"',
    );

    // Шаг 1: техник B открывает оригинал в ECU Editor и создаёт копию "AA-900689 copy T3".
    await recipient.createCaseCopy();

    // Шаги 2–3: владелец меняет тир оригинала на "Full access" и нажимает "Done".
    await page.updateSharedTier();

    // Шаг 4: техник B открывает копию в ECU Editor и просматривает дерево мап.
    await recipient.openCopyInEditor();
    const tree = await recipient.readTreeNodeIds(catalog.length);

    // 4.1 — доступны мапы "Tier #3": каждая мапа тира видна в дереве копии и открывается.
    for (const name of data.tierMaps) {
      const mapId = page.tierMapIds.get(name) ?? 0;
      // Перезагрузка редактора при открытии прошлой мапы сворачивает дерево.
      await recipient.expandMapRoot();
      await recipient.checkContains(
        tree,
        mapId,
        `мапа "${name}" в дереве копии`,
        expected.tierMaps,
      );
      await recipient.checkVisibility(recipient.getTreeMapTitle(name), expected.tierMaps);
      await recipient.selectTreeMap(name, mapId);
      await recipient.checkMinimum(
        await recipient.parameterRows.count(),
        1,
        `строки параметров мапы "${name}"`,
        expected.tierMaps,
      );
    }

    // 4.1 — дерево копии = мапы "Tier #3" на момент создания копии, а не мапы "Full access".
    const treeIds = new Set(tree);
    await recipient.checkDeepEqual(
      catalog.filter((id) => !treeIds.has(id)),
      [],
      'мапы "Tier #3", отсутствующие в дереве копии',
      expected.tierMaps,
    );
    await recipient.checkBelow(
      tree.length,
      page.fullCatalog.length,
      'узлы дерева копии против "Full access"',
      expected.tierMaps,
    );
    await recipient.checkDeepEqual(tree, catalog, 'узлы дерева мап копии', expectedResult);
  }
}
