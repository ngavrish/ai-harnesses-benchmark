import { test, type Locator, type Page, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { COPY_TIER_AFTER_CHANGE as data } from '../testdata/copyTierAfterChange.js';
import { isRunName } from '../testdata/runData.js';
import { expect } from '../ui/failureEvidence.js';
import {
  formatExactText,
  selectTechnicianPortal,
  waitForEditorHeader,
} from './CopyTierAfterChangeRecipient.js';
import { EcuProfileReplacePage } from './EcuProfileReplacePage.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type CopyTierFixtures = Parameters<
  Parameters<typeof import('../testdata/copyTierAfterChangeFixtures.js').test>[2]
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
 * Техник A кейса AA-900689-002: собственная public-копия "AAT-REAL ECMTCM 1" (профиль-оригинал кейса),
 * мапы её тира "Tier #3" на экране "Manage tiers" ECU Editor, шара технику B и смена тира шары в окне
 * "MY SHARED ECU PROFILES"; подготовка и уборка кейса.
 */
export class CopyTierAfterChangePage extends EcuProfileReplacePage {
  private caseProfileId: number | undefined;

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
    await this.scrollToListRow(locator);
    await test.step(`Дождаться состояния элемента [локатор=${locator}, тайм-аут=${data.slowResponseTimeoutMs}]`, () =>
      locator.waitFor({ state: 'visible', timeout: data.slowResponseTimeoutMs }));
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
    // Под нагрузкой переход прерывается (ERR_ABORTED) или зависает: он повторяется.
    await test.step(`Открыть страницу стенда [путь=${path}]`, () =>
      expect(async () => {
        await this.page.goto(new URL(path, data.recipientCredentials.baseUrl).href, {
          timeout: data.slowResponseTimeoutMs / 2,
          waitUntil: 'domcontentloaded',
        });
      }).toPass({ timeout: data.slowResponseTimeoutMs * 2 }));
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
   * Читает профили корня папки Cal ID в UI: папка открывается, и таблица догружает порции
   * прокруткой (нужный профиль может не попасть в первую порцию).
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @returns Профили корня папки Cal ID.
   */
  async readFolderProfiles(folder: 'public' | 'draft'): Promise<ListedProfile[]> {
    return (await this.openFolder(folder)).profiles ?? [];
  }

  /**
   * Открывает вкладку INFO профиля и дожидается меню 3dot. Под нагрузкой стенд иногда навсегда
   * зависает на спиннере загрузки: тогда страница открывается заново.
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @param id Идентификатор профиля.
   */
  override async openProfileInfo(folder: 'public' | 'draft', id: number): Promise<void> {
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
   * Удаляет профили этого прогона с именем профиля-оригинала из PUBLIC и DRAFT папки Cal ID.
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
   * Открывает профиль-оригинал в ECU Editor владельца: вкладка INFO → 3dot → "Open in Editor".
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
    await waitForEditorHeader(this.editorPage, this.editorProfileName, data.profileName);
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
    let requestedMapId: number | undefined;
    // check() не подходит: состояние поля меняется асинхронно после ответа стенда.
    // Под нагрузкой стенд иногда отклоняет сохранение (5xx): клик повторяется, пока мапа не отмечена.
    await test.step(`Нажать чекбокс мапы в тире [тир=${data.caseTier}, мапа=${name}]`, () =>
      expect(async () => {
        if (await checkbox.isChecked()) return;
        const saved = this.editorPage.waitForResponse(
          (response) =>
            response.request().method() === 'PUT' &&
            data.api.addCatalogs.test(new URL(response.url()).pathname),
          { timeout: data.slowResponseTimeoutMs / 2 },
        );
        saved.catch(() => undefined);
        await checkbox.click({ timeout: data.slowResponseTimeoutMs / 4 });
        const response = await saved;
        requestedMapId = (response.request().postDataJSON() as { mapCatalogId: number })
          .mapCatalogId;
        if (!response.ok()) throw new Error(`PUT addCatalogs: HTTP ${response.status()}`);
      }).toPass({ timeout: data.slowResponseTimeoutMs * 2 }));
    if (requestedMapId !== undefined)
      await this.checkEqual(requestedMapId, mapId, `мапа "${name}" в запросе доступа тира`);
    await this.checkCheckbox(checkbox);
  }

  /**
   * Добавляет мапы кейса в тир "Tier #3" профиля-оригинала на экране "Manage tiers" и закрывает редактор.
   */
  async fillCaseTier(): Promise<void> {
    await this.openOwnerEditor();
    const tiers = await this.openManageTiers();
    const tier = tiers.find((item) => item.name === data.caseTier);
    if (!tier) throw new Error(`Предусловие не выполнено: у профиля нет тира ${data.caseTier}`);
    for (const name of data.tierMaps) await this.selectTierMap(tier.id, name);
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
    await this.openUntilVisible(
      () => this.openRoute(`${data.routes.sharedByMe}/${companyId}`),
      this.calIdCountCell,
    );
    const lists = this.startApiWait('POST', data.api.sharedByMeProfiles);
    await this.click(this.calIdCountCell);
    await lists();
    await this.waitForSlowElement(this.profilesModal);
    await this.loadLazyListRow(
      this.availableList,
      this.findModalProfile(this.alreadySharedList).or(this.findModalProfile(this.availableList)),
    );
    await this.waitForSlowElement(
      this.findModalProfile(this.alreadySharedList).or(this.findModalProfile(this.availableList)),
    );
  }

  /**
   * Нажимает "Done" окна, дожидается сохранения шары и закрытия окна.
   */
  async submitDone(): Promise<void> {
    await this.submitUntilAccepted(
      this.doneButton,
      () => this.startApiWait('PUT', data.api.share),
      'изменение шары принято стендом',
    );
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
   * Шаги 1–2: владелец меняет тир шары оригинала с "Tier #3" на "Full access" и нажимает "Done".
   */
  async updateSharedTier(): Promise<void> {
    const current = await this.selectSharedTierOption(data.newTier);
    await this.checkEqual(current, data.caseTier, 'тир шары до смены');
    await this.confirmSharedTier(true);
  }

  /**
   * Читает каталог мап профиля-оригинала и его тиры через API стенда (запрос требует xsrf-заголовок).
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
   * Preconditions техника A: вход, уборка остатков прогона, профиль-оригинал (public-копия
   * "AAT-REAL ECMTCM 1"), мапы кейса в его "Tier #3", шара технику B, тир "Tier #3" + "Done",
   * каталоги "Tier #3" и "Full access".
   */
  async prepareOwnerShare(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
    await this.deleteRunProfiles();
    const source = findSeededProfile(data.sourceProfileName);
    if (!source) throw new Error(`Нет профиля ${data.sourceProfileName} в PUBLIC ${data.calId}`);
    this.caseProfileId = await this.createPublicProfile(source.id, data.profileName);
    await this.fillCaseTier();
    await this.submitRecipientShare();
    this.shared = true;
    await this.selectSharedTier(data.caseTier);
    const maps = await this.readProfileMaps();
    this.tierCatalog = this.getTierCatalog(maps, data.caseTier);
    this.fullCatalog = this.getTierCatalog(maps, data.newTier);
  }

  /**
   * Cleanup техника A: тир шары возвращается на "Tier #3" + "Done", затем редактор владельца
   * закрывается и профиль-оригинал этого прогона удаляется (удаление снимает шару с получателя).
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
   * Сценарий AA-900689-002: владелец меняет тир шары оригинала с "Tier #3" на "Full access", техник B
   * создаёт копию оригинала, и в ECU Editor копии доступны мапы "Full access", а не только "Tier #3".
   * @param fixtures Техник A и техник B после Preconditions и текст пункта 4.1.
   */
  static async checkCopyGetsNewTierMaps({
    copyTierPage: page,
    copyTierRecipient: recipient,
    expectedResult,
  }: CopyTierFixtures): Promise<void> {
    const { expected, fullAccessMap } = data;
    const tierCatalog = page.tierCatalog;
    const fullCatalog = page.fullCatalog;
    // Тир без мап кейса или "Full access" не шире "Tier #3" сделали бы проверку бессмысленной.
    for (const name of data.tierMaps)
      await page.checkContains(
        tierCatalog,
        page.tierMapIds.get(name),
        `мапа "${name}" в тире владельца`,
      );
    await page.checkBelow(
      tierCatalog.length,
      fullCatalog.length,
      'узлы "Tier #3" против "Full access"',
    );

    // Шаги 1–2: владелец меняет тир оригинала с "Tier #3" на "Full access" и нажимает "Done".
    await page.updateSharedTier();

    // Шаг 3: техник B открывает оригинал в ECU Editor и создаёт копию "AA-900689 copy FA".
    await recipient.createCaseCopy();

    // Шаг 4: техник B открывает копию в ECU Editor и просматривает дерево мап.
    await recipient.openCopyInEditor();
    const tree = await recipient.readTreeNodeIds(fullCatalog.length);

    // 4.1 — набор мап не ограничен "Tier #3": в дереве копии узлов больше, чем в "Tier #3",
    // и мапа "Full access" вне "Tier #3" видна в дереве и открывается.
    await recipient.checkBelow(
      tierCatalog.length,
      tree.length,
      'узлы "Tier #3" против узлов дерева копии',
      expected.fullAccessMaps,
    );
    await recipient.expandMapRoot(fullAccessMap.root);
    const outsideTitle = recipient.getTreeMapTitle(fullAccessMap.name, fullAccessMap.root);
    await recipient.checkVisibility(outsideTitle, expected.fullAccessMaps);
    const outsideId = await recipient.readTreeMapId(fullAccessMap.name, fullAccessMap.root);
    await recipient.checkEqual(
      tierCatalog.includes(outsideId),
      false,
      `мапа "${fullAccessMap.name}" вне "Tier #3"`,
      expected.fullAccessMaps,
    );
    await recipient.checkContains(
      fullCatalog,
      outsideId,
      `мапа "${fullAccessMap.name}" в "Full access"`,
      expected.fullAccessMaps,
    );
    await recipient.selectTreeMap(fullAccessMap.name, outsideId, fullAccessMap.root);
    await recipient.checkMinimum(
      await recipient.parameterRows.count(),
      1,
      `строки параметров мапы "${fullAccessMap.name}"`,
      expected.fullAccessMaps,
    );

    // 4.1 — дерево копии = мапы "Full access", тира на момент создания копии.
    await recipient.checkDeepEqual(tree, fullCatalog, 'узлы дерева мап копии', expectedResult);
  }
}
