import { test, type Locator, type Page, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { isRunName } from '../testdata/runData.js';
import { TIER_CHANGE_MAPS as data } from '../testdata/tierChangeMaps.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileReplacePage } from './EcuProfileReplacePage.js';
import { formatExactText, selectTechnicianPortal } from './TierChangeMapsRecipient.w5.js';

type TierChangeFixtures = Parameters<
  Parameters<typeof import('../testdata/tierChangeMapsFixtures.js').test>[2]
>[0];

/** Профиль из ответа списка папки Cal ID. */
type ListedProfile = { id: number; name: string };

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
 * Техник A кейса AA-900687-001: собственная public-копия "AAT-REAL ECMTCM 1" (профиль кейса), мапы её
 * тиров "Tier #3" и "Tier #1" на экране "Manage tiers" ECU Editor, шара технику B и смена тира шары
 * в окне "MY SHARED ECU PROFILES"; подготовка, уборка и сценарий кейса.
 */
export class TierChangeMapsPage extends EcuProfileReplacePage {
  private caseProfileId: number | undefined;

  /** Шара технику B создана: Cleanup возвращает её тир на "Tier #3". */
  private shared = false;

  /** Узлы дерева, которые даёт новый тир "Tier #1" (tier2) профиля кейса. */
  newTierCatalog: number[] = [];

  private recipientCompanyId: number | undefined;

  /** Вкладка ECU Editor владельца для экрана "Manage tiers". */
  private ownerEditor: Page | undefined;

  /** Вход техником A выполнен: Cleanup может работать со стендом. */
  private loggedIn = false;

  /** Id мап обоих тиров кейса по названию (из дерева экрана "Manage tiers"). */
  readonly tierMapIds = new Map<string, number>();

  /** Узлы дерева, которые даёт прежний тир "Tier #3" (tier1): мапы тира без строк параметров. */
  tierCatalog: number[] = [];

  /**
   * Возвращает id профиля кейса, созданного в Preconditions.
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
   * Находит заголовок секции "ALREADY SHARED" окна.
   * @returns Локатор заголовка секции.
   */
  get alreadySharedTitle(): Locator {
    return this.profilesModal.locator('.shared-by-me-ecu-profiles-list__title._shared');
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
    await this.scrollToListRow(locator);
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
  override startApiWait(method: string, path: string, prefix = false): () => Promise<Response> {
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
  override async openRoute(path: string): Promise<void> {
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
  override async logIn(): Promise<void> {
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
   * Читает профили корня папки Cal ID через API списка с параметрами UI: таблица подгружает строки
   * порциями, и нужный профиль может не попасть в первую порцию.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @returns Профили корня папки Cal ID.
   */
  async readFolderProfiles(folder: 'public' | 'draft'): Promise<ListedProfile[]> {
    const path = `${data.api.listBase}${folder}/${data.calId}?${data.api.listQuery}`;
    return test.step(`Прочитать список папки [путь=${path}]`, async () => {
      const response = await this.page.request.get(
        new URL(path, data.recipientCredentials.baseUrl).href,
        { timeout: data.slowResponseTimeoutMs },
      );
      if (!response.ok()) throw new Error(`GET ${path}: HTTP ${response.status()}`);
      return ((await response.json()) as { profiles?: ListedProfile[] }).profiles ?? [];
    });
  }

  /**
   * Удаляет профиль через вкладку INFO: 3dot → "Delete" → "Delete" окна "DELETE 1 ITEM".
   * @param folder Вкладка раздела ECU Profiles, где лежит профиль.
   * @param id Идентификатор профиля.
   */
  async deleteProfileById(folder: 'public' | 'draft', id: number): Promise<void> {
    await this.openProfileInfo(folder, id);
    await this.selectProfileOption(data.menu.delete);
    const deleted = this.startApiWait('DELETE', data.api.deleteItems);
    await this.click(this.getModalButton('app-delete-ecu-item-modal', data.menu.delete));
    const response = await deleted();
    await this.checkEqual(response.ok(), true, 'удаление профиля принято стендом');
  }

  /**
   * Удаляет профили этого прогона с именем профиля кейса из PUBLIC и DRAFT папки Cal ID.
   */
  async deleteRunProfiles(): Promise<void> {
    for (const folder of ['public', 'draft'] as const) {
      const leftovers = (await this.readFolderProfiles(folder)).filter(
        (item) => item.name === data.profileName && isRunName(item.name),
      );
      for (const leftover of leftovers) await this.deleteProfileById(folder, leftover.id);
    }
  }

  /**
   * Открывает профиль кейса в ECU Editor владельца: вкладка INFO → 3dot → "Open in Editor".
   */
  async openOwnerEditor(): Promise<void> {
    await this.closeOwnerEditor();
    await this.openProfileInfo('public', this.caseId);
    await this.click(this.profileMenuButton);
    const opened = this.page.context().waitForEvent('page', { timeout: data.editorTimeoutMs });
    opened.catch(() => undefined);
    await this.click(this.getMenuItem(data.menu.openInEditor));
    this.ownerEditor =
      await test.step(`Дождаться вкладки ECU Editor [профиль=${data.profileName}]`, () => opened);
    await test.step(`Дождаться шапки ECU Editor [профиль=${data.profileName}]`, () =>
      this.editorProfileName.waitFor({ timeout: data.editorTimeoutMs }));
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
   * Добавляет на экране "Manage tiers" мапы tier1 в "Tier #3" и мапы tier2 в "Tier #1" профиля кейса
   * и закрывает редактор.
   */
  async fillCaseTiers(): Promise<void> {
    await this.openOwnerEditor();
    const tiers = await this.openManageTiers();
    const plan = [
      { tierName: data.caseTier, maps: data.tierMaps },
      { tierName: data.newTier, maps: data.newTierMaps },
    ];
    for (const { tierName, maps } of plan) {
      const tier = tiers.find((item) => item.name === tierName);
      if (!tier) throw new Error(`Предусловие не выполнено: у профиля нет тира ${tierName}`);
      for (const name of maps) await this.selectTierMap(tier.id, name);
    }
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
    await this.waitForSlowElement(
      this.findModalProfile(this.alreadySharedList).or(this.findModalProfile(this.availableList)),
    );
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
   * Выбирает тир профиля кейса в секции "ALREADY SHARED" открытого окна "MY SHARED ECU PROFILES".
   * @param tier Название тира.
   * @returns Тир шары до выбора.
   */
  async selectSharedTierOption(tier: string): Promise<string> {
    await this.waitForSlowElement(this.sharedTierValue);
    const current = await test.step(`Прочитать тир шары [профиль=${data.profileName}]`, async () =>
      ((await this.sharedTierValue.textContent()) ?? '').trim());
    const option = this.sharedTierControl
      .locator('app-dropdown-item:visible')
      .filter({ hasText: formatExactText(tier) });
    await this.click(this.sharedTierControl);
    await this.waitFor(option);
    await this.click(option);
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
    await this.openProfilesModal();
    const current = await this.selectSharedTierOption(tier);
    await this.checkText(this.sharedTierValue, formatExactText(tier));
    await this.confirmSharedTier(current !== tier);
  }

  /**
   * Читает каталог мап профиля кейса и его тиры через API стенда (запрос требует xsrf-заголовок).
   * @returns Каталог мап профиля.
   */
  async readProfileMaps(): Promise<ProfileMapsBody> {
    const path = `${data.api.profileMaps}${this.caseId}`;
    return test.step(`Прочитать каталог мап профиля [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const token = /(?:^|;\s*)XSRF-TOKEN=([^;]+)/.exec(document.cookie)?.[1] ?? '';
        const response = await fetch(url, {
          headers: { 'x-xsrf-token': decodeURIComponent(token) },
        });
        if (!response.ok) throw new Error(`Каталог мап: HTTP ${response.status}`);
        const body = (await response.json()) as ProfileMapsBody;
        return { tiers: body.tiers, ecuProfileMaps: body.ecuProfileMaps };
      }, path));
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
   * Preconditions техника A: вход, уборка остатков прогона, профиль кейса (public-копия
   * "AAT-REAL ECMTCM 1"), мапы tier1 в "Tier #3" и tier2 в "Tier #1", шара технику B с тиром
   * "Tier #3" + "Done", каталоги обоих тиров.
   */
  async prepareOwnerShare(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
    await this.deleteRunProfiles();
    const profiles = await this.readFolderProfiles('public');
    const source = profiles.find((item) => item.name === data.sourceProfileName);
    if (!source) throw new Error(`Нет профиля ${data.sourceProfileName} в PUBLIC ${data.calId}`);
    this.caseProfileId = await this.createPublicProfile(source.id, data.profileName);
    await this.fillCaseTiers();
    await this.submitRecipientShare();
    this.shared = true;
    await this.selectSharedTier(data.caseTier);
    const maps = await this.readProfileMaps();
    this.tierCatalog = this.getTierCatalog(maps, data.caseTier);
    this.newTierCatalog = this.getTierCatalog(maps, data.newTier);
  }

  /**
   * Cleanup техника A: тир шары возвращается на "Tier #3" + "Done", затем редактор владельца
   * закрывается и профиль кейса этого прогона удаляется (удаление снимает шару с получателя).
   */
  async cleanUpOwnerShare(): Promise<void> {
    if (!this.loggedIn || this.page.isClosed()) return;
    await cleanUpAll([
      async () => {
        if (this.shared && this.caseProfileId !== undefined)
          await this.selectSharedTier(data.caseTier);
      },
      () => this.closeOwnerEditor(),
      () => this.deleteRunProfiles(),
    ]);
    this.shared = false;
    this.caseProfileId = undefined;
  }

  /**
   * Сценарий AA-900687-001: владелец меняет тир шары профиля с "Tier #3" (tier1) на "Tier #1" (tier2)
   * и нажимает "Done"; получатель в ECU Editor видит мапы "Tier #1" и не видит мап "Tier #3".
   * @param fixtures Техник A и техник B после Preconditions и текст пункта 4.2.
   */
  static async checkTierChangeMaps({
    tierChangePage: page,
    tierChangeRecipient: recipient,
    expectedResult,
  }: TierChangeFixtures): Promise<void> {
    const { expected } = data;
    const newCatalog = page.newTierCatalog;
    const newIds = new Set(newCatalog);
    const oldOnly = page.tierCatalog.filter((id) => !newIds.has(id));
    // Подготовка: в tier1 и tier2 есть свои мапы, и мапы tier1 не входят в tier2 (иначе 4.2 пуст).
    for (const name of data.tierMaps) {
      await page.checkContains(oldOnly, page.tierMapIds.get(name), `мапа "${name}" только в tier1`);
    }
    for (const name of data.newTierMaps) {
      await page.checkContains(newCatalog, page.tierMapIds.get(name), `мапа "${name}" в tier2`);
    }

    // Шаг 1: владелец открывает окно "MY SHARED ECU PROFILES".
    await page.openProfilesModal();
    await page.checkVisibility(page.profilesModal, expected.modalOpened);
    await page.checkText(
      page.alreadySharedTitle,
      new RegExp(data.alreadySharedTitle, 'i'),
      expected.modalOpened,
    );
    await page.checkVisibility(page.findModalProfile(page.alreadySharedList), expected.modalOpened);

    // Шаг 2: в секции "ALREADY SHARED" владелец выбирает "Tier #1" вместо "Tier #3".
    const previous = await page.selectSharedTierOption(data.newTier);
    await page.checkEqual(previous, data.caseTier, 'тир шары до смены');
    await page.checkText(
      page.sharedTierValue,
      formatExactText(data.newTier),
      expected.tierSelected,
    );

    // Шаг 3: владелец нажимает "Done".
    await page.submitDone();
    await page.checkElementCount(page.profilesModal, 0, expected.modalClosed);

    // Шаг 4: получатель открывает профиль в ECU Editor и просматривает дерево мап.
    await recipient.openSharedInEditor();
    const tree = await recipient.readTreeNodeIds(newCatalog.length);
    const treeIds = new Set(tree);

    // 4.1 — мапы "Tier #1" видны в дереве получателя и открываются; дерево = мапы "Tier #1".
    for (const name of data.newTierMaps) {
      const mapId = page.tierMapIds.get(name) ?? 0;
      await recipient.expandMapRoot();
      await recipient.checkContains(tree, mapId, `мапа "${name}" в дереве`, expected.newTierMaps);
      await recipient.checkVisibility(recipient.getTreeMapTitle(name), expected.newTierMaps);
      await recipient.selectTreeMap(name, mapId);
      await recipient.checkMinimum(
        await recipient.parameterRows.count(),
        1,
        `строки параметров мапы "${name}"`,
        expected.newTierMaps,
      );
    }
    await recipient.checkDeepEqual(
      tree,
      newCatalog,
      'узлы дерева мап получателя',
      expected.newTierMaps,
    );

    // 4.2 — мап, доступных только в "Tier #3", в дереве получателя нет.
    await recipient.expandMapRoot();
    for (const name of data.tierMaps) {
      await recipient.checkElementCount(recipient.getTreeMapTitle(name), 0, expected.oldTierMaps);
    }
    await recipient.checkDeepEqual(
      oldOnly.filter((id) => treeIds.has(id)),
      [],
      'мапы только из "Tier #3" в дереве получателя',
      expectedResult,
    );
  }
}
