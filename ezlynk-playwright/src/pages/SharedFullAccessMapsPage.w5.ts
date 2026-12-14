import { test, type Locator, type Response } from '@playwright/test';
import { cleanUpAll } from '../testdata/cleanup.js';
import { isRunName } from '../testdata/runData.js';
import { SHARED_FULL_ACCESS_MAPS as data } from '../testdata/sharedFullAccessMaps.js';
import { EcuProfileReplacePage, formatExactText } from './EcuProfileReplacePage.js';
import { selectTechnicianPortal } from './SharedFullAccessMapsRecipient.w5.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type SharedFullAccessFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedFullAccessMapsFixtures.js').test>[2]
>[0];

/** Профиль из ответа списка папки Cal ID. */
type ListedProfile = { id: number; name: string };

/** Запись техника из ответа списка "SHARED BY ME". */
type SharedByMeRecord = { companyId?: number; companyEmail?: string };

/** Группа каталога мап: подгруппы — узлы дерева, группы параметров — строки внутри мапы. */
type CatalogGroup = {
  id: number;
  subGroups?: CatalogGroup[];
  parameterGroups?: Array<{ id: number }>;
};

/** Каталог мап профиля: тиры с id мап и корни каталога модулей. */
type ProfileMapsBody = {
  tiers?: Array<{ name: string; mapCatalogIds: number[] }>;
  ecuProfileMaps?: { ecm?: CatalogGroup | null; tcm?: CatalogGroup | null };
};

/**
 * Техник A кейса AA-900684-001: собственная public-копия "AAT-REAL ECMTCM 1", её шара технику B
 * и тир шары в окне "MY SHARED ECU PROFILES", полный каталог мап профиля; подготовка и уборка кейса.
 */
export class SharedFullAccessMapsPage extends EcuProfileReplacePage {
  private caseProfileId: number | undefined;

  private recipientCompanyId: number | undefined;

  /** Вход техником A выполнен: Cleanup может работать со стендом. */
  private loggedIn = false;

  /** Профиль мог быть расшарен технику B: Cleanup выбирает тир "Tier #3". */
  private shareStarted = false;

  /** Полный каталог мап профиля владельца (тир "Full access" без строк параметров). */
  fullCatalog: number[] = [];

  /**
   * Возвращает id собственной копии профиля, созданной в Preconditions.
   * @returns Идентификатор профиля.
   */
  get caseId(): number {
    if (this.caseProfileId === undefined) throw new Error('Профиль кейса не создан');
    return this.caseProfileId;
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
   * Ставит ожидание ответа API с тайм-аутом медленного стенда: под параллельной нагрузкой
   * шары и удаление профиля отвечают дольше минуты.
   * @param method HTTP-метод запроса.
   * @param path Путь API или его начало.
   * @param prefix Сравнивать только начало пути.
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
   * Ожидает видимость элемента с увеличенным тайм-аутом для медленных загрузок стенда.
   * @param locator Локатор ожидаемого элемента.
   */
  async waitForSlowElement(locator: Locator): Promise<void> {
    await this.scrollToListRow(locator);
    await test.step(`Дождаться состояния элемента [локатор=${locator}, тайм-аут=${data.slowResponseTimeoutMs}]`, () =>
      locator.waitFor({ state: 'visible', timeout: data.slowResponseTimeoutMs }));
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
   * Читает профили корня папки Cal ID в UI: папка открывается, и таблица догружает порции
   * прокруткой (нужный профиль может не попасть в первую порцию).
   * @param folder Вкладка раздела ECU Profiles: PUBLIC или DRAFT.
   * @returns Профили корня папки Cal ID.
   */
  async readFolderProfiles(folder: 'public' | 'draft'): Promise<ListedProfile[]> {
    return (await this.openFolder(folder)).profiles ?? [];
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
   * Удаляет профили этого прогона с именем кейса из PUBLIC и DRAFT папки Cal ID.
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
    this.shareStarted = true;
    await this.click(this.findModalShareButton(this.availableList, '_to-share'));
    await this.waitFor(this.findModalShareButton(this.availableList, '_to-unshare'));
    await this.submitDone();
  }

  /**
   * Выбирает тир профиля кейса в секции "ALREADY SHARED" окна "MY SHARED ECU PROFILES" и нажимает "Done".
   * @param tier Название тира.
   * @param skipUnshared Для Cleanup: ничего не делать, если профиля нет в "ALREADY SHARED".
   */
  async selectSharedTier(tier: string, skipUnshared = false): Promise<void> {
    await this.openProfilesModal();
    if (skipUnshared && !(await this.findModalProfile(this.alreadySharedList).count())) return;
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
    if (current !== tier) {
      await this.submitDone();
      return;
    }
    // Тир не изменился: стенду нечего сохранять, окно просто закрывается.
    await this.click(this.doneButton);
    await this.waitFor(this.profilesModal, 'detached');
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
   * Вычисляет полный каталог мап профиля: id мап тира "Full access" без строк параметров.
   * @param body Каталог мап профиля.
   * @returns Отсортированные id узлов, которые должны быть в дереве.
   */
  getFullCatalog(body: ProfileMapsBody): number[] {
    const tier = (body.tiers ?? []).find((item) => item.name === data.fullAccessTier);
    const parameters = new Set<number>();
    this.collectParameterIds(body.ecuProfileMaps?.ecm, parameters);
    this.collectParameterIds(body.ecuProfileMaps?.tcm, parameters);
    return (tier?.mapCatalogIds ?? []).filter((id) => !parameters.has(id)).sort((a, b) => a - b);
  }

  /**
   * Preconditions техника A: вход, уборка остатков прогона, public-копия "AAT-REAL ECMTCM 1",
   * шара технику B, тир "Full access" + "Done" и полный каталог мап профиля.
   */
  async prepareOwnerShare(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
    await this.deleteRunProfiles();
    const source = findSeededProfile(data.sourceProfileName);
    if (!source) throw new Error(`Нет профиля ${data.sourceProfileName} в PUBLIC ${data.calId}`);
    this.caseProfileId = await this.createPublicProfile(source.id, data.profileName);
    await this.submitRecipientShare();
    this.shareStarted = true;
    await this.selectSharedTier(data.fullAccessTier);
    this.fullCatalog = this.getFullCatalog(await this.readProfileMaps());
  }

  /**
   * Cleanup техника A: тир "Tier #3" + "Done" в окне "MY SHARED ECU PROFILES", затем удаление копии
   * этого прогона (удаление снимает шару с получателя).
   */
  async cleanUpOwnerShare(): Promise<void> {
    if (!this.loggedIn || this.page.isClosed()) return;
    await cleanUpAll([
      async () => {
        if (!this.shareStarted || this.caseProfileId === undefined) return;
        await this.selectSharedTier(data.cleanupTier, true);
      },
      () => this.deleteRunProfiles(),
    ]);
    this.caseProfileId = undefined;
    this.shareStarted = false;
  }

  /**
   * Сценарий AA-900684-001: техник B открывает в ECU Editor чужой профиль, расшаренный с "Full access",
   * и видит в дереве все мапы профиля.
   * @param fixtures Техник A после Preconditions, техник B в отдельной сессии и текст пункта 1.1.
   */
  static async checkAllMapsAvailable({
    sharedFullAccessPage: page,
    sharedFullAccessRecipient: recipient,
    expectedResult,
  }: SharedFullAccessFixtures): Promise<void> {
    const { expected } = data;
    const catalog = page.fullCatalog;
    // Пустой каталог сделал бы сравнение с деревом бессмысленным.
    await page.checkMinimum(catalog.length, 1, `мапы тира "${data.fullAccessTier}"`);

    // Шаг 1: техник B открывает профиль в ECU Editor и просматривает дерево мап.
    await recipient.openProfileInEditor();
    const tree = await recipient.readTreeNodeIds(catalog.length);

    // 1.1 — доступны все мапы: дерево получателя совпадает с полным каталогом мап профиля.
    const treeIds = new Set(tree);
    const catalogIds = new Set(catalog);
    await recipient.checkDeepEqual(
      catalog.filter((id) => !treeIds.has(id)),
      [],
      'мапы профиля, отсутствующие в дереве получателя',
      expected.allMaps,
    );
    await recipient.checkDeepEqual(
      tree.filter((id) => !catalogIds.has(id)),
      [],
      'узлы дерева получателя вне каталога профиля',
      expected.allMaps,
    );
    for (const root of data.mapRoots)
      await recipient.checkVisibility(recipient.getMapRoot(root), expected.allMaps);
    await recipient.openSampleMap();
    await recipient.checkMinimum(
      await recipient.parameterRows.count(),
      1,
      `строки параметров мапы "${data.sampleMap.name}"`,
      expected.allMaps,
    );
    await recipient.checkEqual(tree.length, catalog.length, 'узлов дерева мап', expectedResult);
  }
}
