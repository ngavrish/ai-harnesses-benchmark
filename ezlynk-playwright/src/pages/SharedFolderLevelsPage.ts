import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import { SHARED_FOLDER_LEVELS as data } from '../testdata/sharedFolderLevels.js';
import { NewShareProfilesAddPage } from './NewShareProfilesAddPage.js';

type SharedFolderLevelsFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedFolderLevelsFixtures.js').test>[2]
>[0];

/** Ответ списка окна "My shared ECU profiles" для одного уровня дерева. */
type FolderListBody = {
  folders?: { id: number; name: string }[];
  ecuProfiles?: { id: number; name: string; ecuProfileRate?: { id?: number } | null }[];
};

/** Запись техника из ответа списка "SHARED BY ME". */
type SharedByMeRecord = { companyId?: number; companyEmail?: string };

/** Тело запроса списка окна "My shared ECU profiles". */
type FolderListRequest = { folderId?: number | null; isShared?: boolean } & Record<string, unknown>;

/** Уровень дерева секции окна: блок строк уровня и ответ стенда для него. */
type FolderLevel = { tree: Locator; body: FolderListBody };

/** Ожидаемое содержимое уровня дерева; profiles undefined — профили уровня не проверяются. */
type LevelContent = { folders: string[]; profiles?: string[] };

/** Рейт-тег профиля окна: текст метки, её подсказка (описание рейта) и id рейта из ответа стенда. */
type RateTag = { text: string; title: string; rateId: number | undefined };

/** Непустой текст. */
const NON_EMPTY = /\S/;

/** Класс иконки свёрнутой папки дерева окна. */
const COLLAPSED_CLASS = /(^|\s)_collapsed(\s|$)/;

/** Блок дерева окна (корень секции или содержимое папки). */
const TREE = 'app-share-ecu-profiles-and-folders-tree';

/** Строка дерева окна (папка или профиль). */
const ROW = 'li.share-ecu-profiles-and-folders-tree__row';

/** Собственная строка (имя в title) строки дерева окна относительно её li. */
const OWN_LINE =
  ':scope > .share-ecu-profiles-and-folders-tree__body > .share-ecu-profiles-and-folders-tree__line';

/**
 * Экранирует спецсимволы регулярного выражения.
 * @param text Исходный текст.
 * @returns Текст для вставки в регулярное выражение.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactText(text: string): RegExp {
  return new RegExp(`^\\s*${formatRegExpLiteral(text)}\\s*$`);
}

/**
 * Сортирует копию списка имён.
 * @param names Имена.
 * @returns Отсортированная копия.
 */
function sortNames(names: string[]): string[] {
  return [...names].sort();
}

/**
 * Запись техника B на вкладке "SHARED BY ME" техника A с шарой Preconditions "AAT-REAL pub 3"
 * (AAT-REAL Target folder / AAT-REAL Folder with content) и окно "My shared ECU profiles"
 * Cal ID F_SUPERDUTY_1112_67LCA с деревьями папок секций "ALREADY SHARED" и
 * "AVAILABLE FOR SHARING".
 */
export class SharedFolderLevelsPage extends NewShareProfilesAddPage {
  /** Тела запросов корневых списков окна по признаку isShared. */
  protected readonly rootRequests = new Map<boolean, FolderListRequest>();

  /** Ответы корневых списков окна по признаку isShared. */
  private readonly rootBodies = new Map<boolean, FolderListBody>();

  /**
   * Возвращает имя техника B для названий шагов (данные кейса; подклассы переопределяют).
   * @returns "Name displayed" техника B.
   */
  protected get recipientName(): string {
    return data.recipientForm.name;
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
   * Находит секцию окна по признаку isShared.
   * @param isShared true — "ALREADY SHARED", false — "AVAILABLE FOR SHARING".
   * @returns Локатор секции.
   */
  findSection(isShared: boolean): Locator {
    return isShared ? this.alreadySharedList : this.availableForSharingList;
  }

  /**
   * Находит корневой блок дерева секции (первый блок дерева в порядке документа).
   * @param isShared true — "ALREADY SHARED", false — "AVAILABLE FOR SHARING".
   * @returns Локатор блока дерева.
   */
  findRootTree(isShared: boolean): Locator {
    return this.findSection(isShared).locator(TREE).first();
  }

  /**
   * Находит строки папок уровня дерева (без вложенных уровней).
   * @param tree Блок дерева уровня.
   * @returns Локатор строк папок.
   */
  findFolderRows(tree: Locator): Locator {
    return tree.locator(`:scope > ul > ${ROW}:not(._ecu-profile)`);
  }

  /**
   * Находит строки профилей уровня дерева (без вложенных уровней).
   * @param tree Блок дерева уровня.
   * @returns Локатор строк профилей.
   */
  findProfileRows(tree: Locator): Locator {
    return tree.locator(`:scope > ul > ${ROW}._ecu-profile`);
  }

  /**
   * Находит строку папки уровня дерева по её собственной строке.
   * @param tree Блок дерева уровня.
   * @param name Имя папки.
   * @returns Локатор строки папки.
   */
  findLevelFolderRow(tree: Locator, name: string): Locator {
    // Имена папок цепочки различны, поэтому строка с таким title внутри — собственная строка папки.
    return this.findFolderRows(tree).filter({
      has: this.page.locator(`.share-ecu-profiles-and-folders-tree__line[title="${name}"]`),
    });
  }

  /**
   * Находит строку профиля уровня дерева.
   * @param tree Блок дерева уровня.
   * @param name Имя профиля.
   * @returns Локатор строки профиля.
   */
  findProfileRow(tree: Locator, name: string): Locator {
    return tree.locator(`:scope > ul > ${ROW}._ecu-profile[title="${name}"]`);
  }

  /**
   * Находит блок дерева с содержимым папки.
   * @param folder Строка папки.
   * @returns Локатор блока дерева.
   */
  findChildTree(folder: Locator): Locator {
    return folder.locator(
      `:scope > .share-ecu-profiles-and-folders-tree__body > .share-ecu-profiles-and-folders-tree__children > ${TREE}`,
    );
  }

  /**
   * Находит метку рейт-тега строки профиля.
   * @param row Строка профиля.
   * @returns Локатор метки.
   */
  findRateLabel(row: Locator): Locator {
    return row.locator('app-rate-label-name');
  }

  /**
   * Находит собственные строки папки с указанным именем на любом уровне секции.
   * @param isShared true — "ALREADY SHARED", false — "AVAILABLE FOR SHARING".
   * @param name Имя папки.
   * @returns Локатор строк папки.
   */
  findSectionFolderLines(isShared: boolean, name: string): Locator {
    return this.findSection(isShared).locator(
      `.share-ecu-profiles-and-folders-tree__line[title="${name}"]`,
    );
  }

  /**
   * Создаёт шару Preconditions: "New share", Email техника B, "Next", Cal ID, "AAT-REAL pub 3"
   * из папок "AAT-REAL Target folder" / "AAT-REAL Folder with content", uses и "Share".
   */
  override async createPreconditionShare(): Promise<void> {
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.click(this.newShareButton);
    await this.waitFor(this.wizardTitle);
    await this.fillTechnicianEmail(this.recipientEmail);
    await this.waitFor(this.nextButton.and(this.page.locator(':not(.disabled)')));
    await this.submitNextStep('GET', shareData.api.availableCalIds);
    await this.click(this.getCalIdItem(data.calId));
    await this.submitNextStep('POST', shareData.api.availableProfiles);
    for (const folder of data.sharedProfile.folders) await this.expandFolderByName(folder);
    await this.selectTreeProfile(data.sharedProfile.name);
    await this.submitNextStep('POST', shareData.api.uses);
    await this.fillAllUses();
    // Шара может создаться, даже если ответ не дождались: Cleanup должен её удалить.
    this.sharesCreated = true;
    await this.submitShareWithUses();
    await this.checkElementCount(this.wizard, 0);
  }

  /**
   * Открывает вкладку "SHARED BY ME" и запоминает id компании техника B из ответа списка.
   */
  override async openSharedByMeWithRecipient(): Promise<void> {
    // Уход со страницы: иначе ожидание списка шар поймает ответ старой страницы без тела.
    await this.openRoute(data.routes.customers);
    const listed = this.startApiWait('GET', data.api.sharedByMe);
    await this.openRoute(shareData.routes.sharedByMe);
    const body = await test.step(`Дождаться списка шар [путь=${data.api.sharedByMe}]`, async () =>
      (await (await listed).json()) as { records?: SharedByMeRecord[] });
    await test.step(`Запомнить запись техника B [техник=${this.recipientName}]`, () => {
      const email = this.recipientEmail.toLowerCase();
      const record = (body.records ?? []).find(
        (item) => item.companyEmail?.toLowerCase() === email,
      );
      if (record?.companyId === undefined)
        throw new Error('Предусловие не выполнено: техника B нет в списке SHARED BY ME');
      this.recipientCompanyId = record.companyId;
    });
    await this.waitFor(this.newShareButton);
    await this.waitFor(this.globalSpinner, 'hidden');
  }

  /**
   * Открывает запись техника B на вкладке "SHARED BY ME" и дожидается списка его шар.
   * @returns Ответ списка шар техника B.
   */
  override async openRecipientShares(): Promise<Response> {
    const path = `${data.api.sharedByMe}/${this.recipientId}`;
    await this.waitFor(this.globalSpinner, 'hidden');
    const loaded = this.startApiWait('GET', path);
    // Строка ищется по Email из окружения, поэтому в названии шага — имя и id техника B.
    await this.performAction(
      `Нажать запись техника B [техник=${this.recipientName}, id=${this.recipientId}]`,
      () => this.recipientNameCell.click(),
      true,
    );
    const response = await test.step(`Дождаться списка шар техника B [путь=${path}]`, () => loaded);
    await this.waitFor(this.globalSpinner, 'hidden');
    return response;
  }

  /**
   * Preconditions на стороне техника A: вход, удаление остатков шар технику B, шара
   * "AAT-REAL pub 3" и стартовая страница — запись техника B со счётчиком "1 profile".
   * @param recipientEmail Email подготовленного техника B.
   */
  override async prepareRecipientShare(recipientEmail: string): Promise<void> {
    await this.prepareSharedByMe(recipientEmail);
    await this.createPreconditionShare();
    await this.openSharedByMeWithRecipient();
    await this.openRecipientShares();
    await this.waitFor(this.profileCountCell.filter({ hasText: data.buildProfileCountText(1) }));
  }

  /**
   * Разбирает тело запроса списка окна, не прерывая ожидание на теле другого формата.
   * @param response Ответ стенда.
   * @returns Тело запроса или undefined.
   */
  readFolderListRequest(response: Response): FolderListRequest | undefined {
    try {
      return (response.request().postDataJSON() as FolderListRequest | null) ?? undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * Ставит ожидание ответа списка окна для секции и папки.
   * @param isShared true — "ALREADY SHARED", false — "AVAILABLE FOR SHARING".
   * @param folderId Id папки; null — корень секции.
   * @returns Ожидание ответа.
   */
  startFolderListWait(isShared: boolean, folderId: number | null): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) => {
        if (!this.isApiResponse(response, 'POST', data.api.sharedByMeProfiles)) return false;
        const request = this.readFolderListRequest(response);
        return request?.isShared === isShared && (request.folderId ?? null) === folderId;
      },
      { timeout: shareData.pageLoadTimeoutMs },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Шаг 1: нажимает "[N] profiles" записи Cal ID и запоминает корневые списки обеих секций окна.
   */
  async openFolderLevelsModal(): Promise<void> {
    const shared = this.startFolderListWait(true, null);
    const available = this.startFolderListWait(false, null);
    await this.click(this.profileCountCell);
    const responses =
      await test.step(`Дождаться списков окна [путь=${data.api.sharedByMeProfiles}, cal_id=${data.calId}]`, () =>
        Promise.all([shared, available]));
    for (const response of responses) {
      const request = this.readFolderListRequest(response);
      if (typeof request?.isShared !== 'boolean')
        throw new Error('В запросе списка окна нет признака isShared');
      this.rootRequests.set(request.isShared, request);
      this.rootBodies.set(request.isShared, (await response.json()) as FolderListBody);
    }
    await this.waitFor(this.profilesModal);
    await this.waitFor(this.globalSpinner, 'hidden');
    for (const isShared of [true, false])
      await this.waitFor(this.findRootTree(isShared).locator(`:scope > ul > ${ROW}`).first());
  }

  /**
   * Возвращает корневой уровень дерева секции с ответом стенда.
   * @param isShared true — "ALREADY SHARED", false — "AVAILABLE FOR SHARING".
   * @returns Корневой уровень.
   */
  getRootLevel(isShared: boolean): FolderLevel {
    const body = this.rootBodies.get(isShared);
    if (!body) throw new Error('Корневые списки окна не загружены');
    return { tree: this.findRootTree(isShared), body };
  }

  /**
   * Читает содержимое папки секции через API тем же запросом, что отправляет окно.
   * @param isShared true — "ALREADY SHARED", false — "AVAILABLE FOR SHARING".
   * @param folderId Id папки.
   * @returns Ответ стенда для папки.
   */
  readFolderList(isShared: boolean, folderId: number): Promise<FolderListBody> {
    return test.step(`Прочитать содержимое папки через API [путь=${data.api.sharedByMeProfiles}, isShared=${isShared}, folderId=${folderId}]`, async () => {
      const request = this.rootRequests.get(isShared);
      if (!request) throw new Error('Корневые списки окна не загружены');
      const response = await this.page.request.post(
        new URL(data.api.sharedByMeProfiles, this.page.url()).toString(),
        { data: { ...request, folderId, paging: { skip: 0, take: data.folderPageSize } } },
      );
      if (!response.ok())
        throw new Error(`Папка ${folderId} не прочитана: HTTP ${response.status()}`);
      return (await response.json()) as FolderListBody;
    });
  }

  /**
   * Раскрывает папку уровня дерева секции и дожидается её содержимого.
   * @param isShared true — "ALREADY SHARED", false — "AVAILABLE FOR SHARING".
   * @param parent Уровень, на котором лежит папка.
   * @param name Имя папки.
   * @returns Уровень содержимого папки с ответом стенда.
   */
  async expandModalFolder(
    isShared: boolean,
    parent: FolderLevel,
    name: string,
  ): Promise<FolderLevel> {
    const folderId = (parent.body.folders ?? []).find((folder) => folder.name === name)?.id;
    if (folderId === undefined) throw new Error(`Папки ${name} нет в ответе списка окна`);
    const folder = this.findLevelFolderRow(parent.tree, name);
    await this.scrollToRow(folder);
    const icon = folder.locator(`${OWN_LINE} .share-ecu-profiles-and-folders-tree__collapser-icon`);
    let body: FolderListBody;
    // Клик по раскрытой папке свернул бы её: раскрываем только свёрнутую.
    if (COLLAPSED_CLASS.test((await this.getAttribute(icon, 'class')) ?? '')) {
      const loaded = this.startFolderListWait(isShared, folderId);
      await this.click(icon);
      body =
        await test.step(`Дождаться содержимого папки [папка=${name}, isShared=${isShared}, путь=${data.api.sharedByMeProfiles}]`, async () =>
          (await (await loaded).json()) as FolderListBody);
    } else body = await this.readFolderList(isShared, folderId);
    await this.waitFor(this.globalSpinner, 'hidden');
    const tree = this.findChildTree(folder);
    await this.waitFor(tree.locator(`:scope > ul > ${ROW}`).first());
    return { tree, body };
  }

  /**
   * Читает имена папок уровня дерева из title их собственных строк.
   * @param tree Блок дерева уровня.
   * @returns Отсортированные имена папок.
   */
  readFolderNames(tree: Locator): Promise<string[]> {
    const rows = this.findFolderRows(tree);
    return test.step(`Прочитать папки уровня дерева [локатор=${rows}]`, async () =>
      sortNames(
        await rows.evaluateAll((items) =>
          items.map(
            (item) =>
              item
                .querySelector(
                  ':scope > .share-ecu-profiles-and-folders-tree__body > .share-ecu-profiles-and-folders-tree__line',
                )
                ?.getAttribute('title') ?? '',
          ),
        ),
      ));
  }

  /**
   * Читает имена профилей уровня дерева из title их строк.
   * @param tree Блок дерева уровня.
   * @returns Отсортированные имена профилей.
   */
  readProfileNames(tree: Locator): Promise<string[]> {
    const rows = this.findProfileRows(tree);
    return test.step(`Прочитать профили уровня дерева [локатор=${rows}]`, async () =>
      sortNames(
        await rows.evaluateAll((items) => items.map((item) => item.getAttribute('title') ?? '')),
      ));
  }

  /**
   * Находит id рейта профиля в ответе стенда для уровня дерева.
   * @param level Уровень дерева с ответом стенда.
   * @param name Имя профиля.
   * @returns Id рейта или undefined.
   */
  findRateId(level: FolderLevel, name: string): number | undefined {
    return (level.body.ecuProfiles ?? []).find((profile) => profile.name === name)?.ecuProfileRate
      ?.id;
  }

  /**
   * Читает рейт-тег расшаренного профиля в "ALREADY SHARED" — эталон для пункта 1.2: метка
   * и подсказка должны быть непустыми, id рейта — в ответе стенда.
   * @param level Уровень "ALREADY SHARED" с расшаренным профилем.
   * @param expectedResult Текст пункта 1.2.
   * @returns Рейт-тег расшаренного профиля.
   */
  async readSharedRateTag(level: FolderLevel, expectedResult: string): Promise<RateTag> {
    const label = this.findRateLabel(this.findProfileRow(level.tree, data.sharedProfile.name));
    await this.checkText(label, NON_EMPTY, expectedResult);
    await this.checkAttribute(label, 'title', NON_EMPTY, {}, expectedResult);
    const rateId = this.findRateId(level, data.sharedProfile.name);
    await this.checkEqual(
      typeof rateId,
      'number',
      `id рейта ${data.sharedProfile.name} в ответе стенда`,
      expectedResult,
    );
    return test.step(`Прочитать рейт-тег профиля [локатор=${label}]`, async () => ({
      ...(await label.evaluate((element) => ({
        text: (element.textContent ?? '').trim(),
        title: element.getAttribute('title') ?? '',
      }))),
      rateId,
    }));
  }

  /**
   * Проверяет папки и профили уровня дерева: строки UI, ответ стенда и ожидаемый состав.
   * @param level Уровень дерева с ответом стенда.
   * @param expected Ожидаемые папки и (если заданы) профили уровня.
   * @param label Название уровня для сообщений проверок.
   * @param expectedResult Текст пункта Expected results.
   */
  async checkLevelContent(
    level: FolderLevel,
    expected: LevelContent,
    label: string,
    expectedResult: string,
  ): Promise<void> {
    const folders = sortNames(expected.folders);
    await this.checkElementCount(this.findFolderRows(level.tree), folders.length, expectedResult);
    await this.checkDeepEqual(
      await this.readFolderNames(level.tree),
      folders,
      `папки уровня ${label} в окне`,
      expectedResult,
    );
    await this.checkDeepEqual(
      sortNames((level.body.folders ?? []).map((folder) => folder.name)),
      folders,
      `папки уровня ${label} в ответе стенда`,
      expectedResult,
    );
    if (!expected.profiles) return;
    const profiles = sortNames(expected.profiles);
    await this.checkElementCount(this.findProfileRows(level.tree), profiles.length, expectedResult);
    await this.checkDeepEqual(
      await this.readProfileNames(level.tree),
      profiles,
      `профили уровня ${label} в окне`,
      expectedResult,
    );
    await this.checkDeepEqual(
      sortNames((level.body.ecuProfiles ?? []).map((profile) => profile.name)),
      profiles,
      `профили уровня ${label} в ответе стенда`,
      expectedResult,
    );
  }

  /**
   * 1.1: "ALREADY SHARED" — Target folder → Folder with content → только "AAT-REAL pub 3",
   * без папок на уровне профиля и без "AAT-REAL Nested folder".
   * @param expectedResult Текст пункта 1.1.
   * @returns Уровень "ALREADY SHARED" с "AAT-REAL pub 3".
   */
  async checkAlreadySharedLevels(expectedResult: string): Promise<FolderLevel> {
    const { target, content, nested } = data.folders;
    const root = this.getRootLevel(true);
    await this.checkLevelContent(
      root,
      { folders: [target], profiles: [] },
      'корень',
      expectedResult,
    );
    const targetLevel = await this.expandModalFolder(true, root, target);
    await this.checkLevelContent(
      targetLevel,
      { folders: [content], profiles: [] },
      target,
      expectedResult,
    );
    const contentLevel = await this.expandModalFolder(true, targetLevel, content);
    await this.checkLevelContent(
      contentLevel,
      { folders: [], profiles: [data.sharedProfile.name] },
      content,
      expectedResult,
    );
    await this.checkElementCount(this.findSectionFolderLines(true, nested), 0, expectedResult);
    return contentLevel;
  }

  /**
   * 1.2: "AVAILABLE FOR SHARING" — Target folder → Folder with content → Nested folder, уровень
   * которой содержит только профили (среди них "AAT-REAL pub 4") с рейт-тегом "AAT-REAL pub 3".
   * @param sharedRate Рейт-тег "AAT-REAL pub 3" в "ALREADY SHARED".
   * @param expectedResult Текст пункта 1.2.
   */
  async checkAvailableLevels(sharedRate: RateTag, expectedResult: string): Promise<void> {
    const { target, content, nested } = data.folders;
    const root = this.getRootLevel(false);
    // В корне "AVAILABLE FOR SHARING" стенд показывает и другие папки Cal ID с доступными профилями
    // того же рейт-тега (данные других кейсов), поэтому корень проверяется на наличие Target folder.
    await this.checkEqual(
      (await this.readFolderNames(root.tree)).includes(target),
      true,
      `папка ${target} в корне "AVAILABLE FOR SHARING" в окне`,
      expectedResult,
    );
    await this.checkEqual(
      (root.body.folders ?? []).some((folder) => folder.name === target),
      true,
      `папка ${target} в корне "AVAILABLE FOR SHARING" в ответе стенда`,
      expectedResult,
    );
    const targetLevel = await this.expandModalFolder(false, root, target);
    await this.checkLevelContent(
      targetLevel,
      { folders: [content], profiles: [] },
      target,
      expectedResult,
    );
    const contentLevel = await this.expandModalFolder(false, targetLevel, content);
    await this.checkLevelContent(
      contentLevel,
      { folders: [nested], profiles: [] },
      content,
      expectedResult,
    );
    const nestedLevel = await this.expandModalFolder(false, contentLevel, nested);
    const profiles = (nestedLevel.body.ecuProfiles ?? []).map((profile) => profile.name);
    await this.checkContains(
      profiles,
      data.availableProfile,
      `профили ${nested} в ответе стенда`,
      expectedResult,
    );
    await this.checkLevelContent(nestedLevel, { folders: [], profiles }, nested, expectedResult);
    for (const name of profiles) {
      await this.checkEqual(
        this.findRateId(nestedLevel, name),
        sharedRate.rateId,
        `id рейта ${name} в ответе стенда = id рейта ${data.sharedProfile.name}`,
        expectedResult,
      );
      const label = this.findRateLabel(this.findProfileRow(nestedLevel.tree, name));
      await this.checkText(label, buildExactText(sharedRate.text), expectedResult);
      await this.checkAttribute(
        label,
        'title',
        buildExactText(sharedRate.title),
        {},
        expectedResult,
      );
    }
  }

  /**
   * Сценарий AA-900870-001: "[N] profiles" записи Cal ID F_SUPERDUTY_1112_67LCA техника B и деревья
   * папок секций "ALREADY SHARED" (1.1) и "AVAILABLE FOR SHARING" (1.2) окна
   * "My shared ECU profiles".
   * @param fixtures Запись техника B на вкладке "SHARED BY ME" техника A и текст пункта 1.2.
   */
  static async checkSharedFolderLevels({
    sharedFolderLevelsPage: page,
    expectedResult,
  }: SharedFolderLevelsFixtures): Promise<void> {
    // Шаг 1: "[N] profiles" записи Cal ID; цепочки папок раскрываются в обеих секциях.
    await page.openFolderLevelsModal();

    // 1.1: "ALREADY SHARED" — подпапки только до уровня "AAT-REAL pub 3".
    const sharedLevel = await page.checkAlreadySharedLevels(data.expected.alreadyShared);

    // 1.2: "AVAILABLE FOR SHARING" — подпапки до уровня профилей с рейт-тегом "AAT-REAL pub 3".
    const sharedRate = await page.readSharedRateTag(sharedLevel, expectedResult);
    await page.checkAvailableLevels(sharedRate, expectedResult);
  }
}
