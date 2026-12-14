import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import { SHARED_SHARE_ALL as data } from '../testdata/sharedShareAll.js';
import { SharedFolderLevelsPage } from './SharedFolderLevelsPage.w2.js';

type SharedShareAllFixtures = Parameters<
  Parameters<typeof import('../testdata/sharedShareAllFixtures.js').test>[2]
>[0];

/** Профиль из ответа списка окна "My shared ECU profiles". */
type ShareListProfile = { id: number; name: string; selectedTierId?: number | null };

/** Ответ списка окна "My shared ECU profiles" для одного уровня дерева секции. */
type ShareListBody = {
  fullScopeEcuProfileCount?: number;
  folders?: { id: number; name: string }[];
  ecuProfiles?: ShareListProfile[];
};

/** Профиль секции окна с папкой, в которой он лежит. */
type SectionProfile = {
  id: number;
  name: string;
  selectedTierId: number | null;
  folderId: number | null;
  path: string;
};

/** Полное дерево секции окна: ответ корня и профили всех подпапок. */
type SectionTree = { root: ShareListBody; profiles: SectionProfile[] };

/** Ответ списка шар записи техника: Cal ID и число расшаренных профилей. */
type RecipientSharesBody = { records?: { name?: string; ecuProfileCount?: number }[] };

/** Профили окна, записанные перед шагом 1. */
type RecordedProfiles = {
  alreadyShared: SectionProfile[];
  available: SectionProfile[];
  ids: number[];
};

/**
 * Сортирует id профилей по возрастанию.
 * @param profiles Профили секции.
 * @returns Отсортированные id.
 */
function sortProfileIds(profiles: SectionProfile[]): number[] {
  return profiles.map((profile) => profile.id).sort((left, right) => left - right);
}

/**
 * Отбирает из профилей секций те, что записаны перед шагом 1.
 * @param recorded Записанные профили.
 * @param profiles Профили секций.
 * @returns Отсортированные id записанных профилей среди profiles.
 */
function selectRecorded(recorded: RecordedProfiles, profiles: SectionProfile[]): number[] {
  const ids = new Set(recorded.ids);
  return [...new Set(sortProfileIds(profiles).filter((id) => ids.has(id)))];
}

/**
 * Окно "MY SHARED ECU PROFILES" техника A для записи Cal ID F_SUPERDUTY_1112_67LCA свежего
 * техника B (шара Preconditions — "AAT-REAL ECM only"): "Share all" / "Unshare all", "Done"
 * и состав обеих секций во всех подпапках по API окна.
 */
export class SharedShareAllPage extends SharedFolderLevelsPage {
  /** Ответы корневых списков последнего открытого окна по признаку isShared. */
  private readonly modalRoots = new Map<boolean, ShareListBody>();

  /**
   * Возвращает имя техника B кейса для названий шагов.
   * @returns "Name displayed" техника B.
   */
  protected override get recipientName(): string {
    return data.recipientForm.name;
  }

  /**
   * Находит заголовок секции окна " TITLE (N) ".
   * @param isShared true — "ALREADY SHARED", false — "AVAILABLE FOR SHARING".
   * @returns Локатор заголовка.
   */
  findSectionTitle(isShared: boolean): Locator {
    return this.findSection(isShared).locator('.shared-by-me-ecu-profiles-list__title');
  }

  /**
   * Находит кнопку "Share all" / "Unshare all" секции окна в нужном состоянии.
   * @param isShared true — "ALREADY SHARED", false — "AVAILABLE FOR SHARING".
   * @param toShare true — состояние "_to-share", false — "_to-unshare".
   * @returns Локатор кнопки.
   */
  findShareAllButton(isShared: boolean, toShare: boolean): Locator {
    return this.findSection(isShared).locator(
      `.shared-by-me-ecu-profiles-list__share-all.${toShare ? '_to-share' : '_to-unshare'}`,
    );
  }

  /**
   * Выполняет вход техником A и дожидается загруженного портала техника (боковое меню):
   * переход по прямому адресу до входа в портал возвращает на выбор портала.
   */
  override async logIn(): Promise<void> {
    await super.logIn();
    await this.waitFor(this.page.locator('.sidebar-menu'));
    await this.waitFor(this.globalSpinner, 'hidden');
  }

  /**
   * Создаёт шару Preconditions: "New share", Email техника B, "Next", Cal ID, "AAT-REAL ECM only"
   * из корня Cal ID (тир по умолчанию), uses и "Share".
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
    await this.selectTreeProfile(data.preconditionProfile);
    await this.submitNextStep('POST', shareData.api.uses);
    await this.fillAllUses();
    // Шара может создаться, даже если ответ не дождались: Cleanup должен её удалить.
    this.sharesCreated = true;
    await this.submitShareWithUses();
    await this.checkElementCount(this.wizard, 0);
  }

  /**
   * Preconditions на стороне техника A: вход, удаление остатков шар технику B, шара
   * "AAT-REAL ECM only", запись техника B со счётчиком "1 profile" и стартовое окно
   * "MY SHARED ECU PROFILES" записи Cal ID.
   * @param recipientEmail Email подготовленного техника B.
   */
  override async prepareRecipientShare(recipientEmail: string): Promise<void> {
    await super.prepareRecipientShare(recipientEmail);
    await this.openShareAllModal();
  }

  /**
   * Нажимает "[N] profiles" записи Cal ID, запоминает корневые запросы и ответы обеих секций окна
   * и дожидается заголовков секций (секция может быть пустой).
   */
  async openShareAllModal(): Promise<void> {
    const shared = this.startFolderListWait(true, null);
    const available = this.startFolderListWait(false, null);
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.click(this.profileCountCell);
    const responses =
      await test.step(`Дождаться списков окна [путь=${data.api.sharedByMeProfiles}, cal_id=${data.calId}]`, () =>
        Promise.all([shared, available]));
    for (const response of responses) {
      const request = this.readFolderListRequest(response);
      if (typeof request?.isShared !== 'boolean')
        throw new Error('В запросе списка окна нет признака isShared');
      this.rootRequests.set(request.isShared, request);
      this.modalRoots.set(request.isShared, (await response.json()) as ShareListBody);
    }
    await this.waitFor(this.profilesModal);
    await this.waitFor(this.globalSpinner, 'hidden');
    for (const isShared of [true, false]) await this.waitFor(this.findSectionTitle(isShared));
  }

  /**
   * Читает уровень дерева секции через API тем же запросом, что отправляет окно, одной порцией
   * data.levelTake: порции по очереди сдвигаются, когда параллельный тест удаляет запись, и теряют строки.
   * @param isShared true — "ALREADY SHARED", false — "AVAILABLE FOR SHARING".
   * @param folderId Id папки; null — корень секции.
   * @returns Ответ стенда для уровня.
   */
  readSectionLevel(isShared: boolean, folderId: number | null): Promise<ShareListBody> {
    const path = data.api.sharedByMeProfiles;
    return test.step(`Прочитать уровень секции через API [путь=${path}, isShared=${isShared}, folderId=${folderId}]`, async () => {
      const request = this.rootRequests.get(isShared);
      if (!request) throw new Error('Корневые списки окна не загружены');
      const response = await this.page.request.post(new URL(path, this.page.url()).toString(), {
        data: { ...request, folderId, paging: { skip: 0, take: data.levelTake } },
      });
      if (!response.ok())
        throw new Error(
          `Уровень ${folderId} секции isShared=${isShared} не прочитан: HTTP ${response.status()}`,
        );
      const body = (await response.json()) as ShareListBody;
      if ((body.folders?.length ?? 0) + (body.ecuProfiles?.length ?? 0) >= data.levelTake)
        throw new Error(`Уровень ${folderId} секции не уместился в порцию ${data.levelTake}`);
      return body;
    });
  }

  /**
   * Читает профили секции во всех подпапках, обходя дерево через API окна.
   * @param isShared true — "ALREADY SHARED", false — "AVAILABLE FOR SHARING".
   * @returns Ответ корня и профили всех уровней.
   */
  async readSectionTree(isShared: boolean): Promise<SectionTree> {
    const profiles: SectionProfile[] = [];
    const pending: { folderId: number | null; path: string[] }[] = [];
    const root = await this.readSectionLevel(isShared, null);
    let level: { folderId: number | null; path: string[] } | undefined = {
      folderId: null,
      path: [],
    };
    let body = root;
    while (level) {
      for (const profile of body.ecuProfiles ?? [])
        profiles.push({
          id: profile.id,
          name: profile.name,
          selectedTierId: profile.selectedTierId ?? null,
          folderId: level.folderId,
          path: level.path.join(' / '),
        });
      for (const folder of body.folders ?? [])
        pending.push({ folderId: folder.id, path: [...level.path, folder.name] });
      level = pending.shift();
      if (level) body = await this.readSectionLevel(isShared, level.folderId);
    }
    return { root, profiles };
  }

  /**
   * Перед шагом 1 записывает профили "ALREADY SHARED" с тирами (selectedTierId) и полный состав
   * обеих секций во всех подпапках; проверяет, что профили "AVAILABLE FOR SHARING" лежат
   * в нескольких подпапках.
   * @returns Записанные профили и отсортированные id всех профилей.
   */
  async recordSections(): Promise<RecordedProfiles> {
    const shared = await this.readSectionTree(true);
    const available = await this.readSectionTree(false);
    return test.step(`Запомнить профили секций окна [cal_id=${data.calId}, техник=${this.recipientName}]`, async () => {
      const recorded: RecordedProfiles = {
        alreadyShared: shared.profiles,
        available: available.profiles,
        ids: sortProfileIds([...shared.profiles, ...available.profiles]),
      };
      await test.info().attach(`Профили окна ${data.calId} перед шагом 1`, {
        body: JSON.stringify(recorded, null, 2),
        contentType: 'application/json',
      });
      if (shared.profiles.map((profile) => profile.name).join() !== data.preconditionProfile)
        throw new Error(
          `Предусловие не выполнено: в ALREADY SHARED должен быть только ${data.preconditionProfile}`,
        );
      for (const tree of [shared, available])
        if (tree.profiles.length !== tree.root.fullScopeEcuProfileCount)
          throw new Error(
            `Обход подпапок неполон: ${tree.profiles.length} профилей, ` +
              `fullScopeEcuProfileCount=${tree.root.fullScopeEcuProfileCount}`,
          );
      const subfolders = new Set(available.profiles.map((profile) => profile.folderId));
      subfolders.delete(null);
      if (subfolders.size < data.minAvailableSubfolders)
        throw new Error(
          `Предусловие не выполнено: профили AVAILABLE FOR SHARING лежат в ${subfolders.size} ` +
            `подпапках, нужно не меньше ${data.minAvailableSubfolders}`,
        );
      return recorded;
    });
  }

  /**
   * Шаги 1 и 4: нажимает "Share all" ("AVAILABLE FOR SHARING") или "Unshare all"
   * ("ALREADY SHARED") и дожидается переключения кнопки (локальное действие без запроса).
   * @param isShared true — "Unshare all" в "ALREADY SHARED", false — "Share all"
   * в "AVAILABLE FOR SHARING".
   */
  async toggleSectionAll(isShared: boolean): Promise<void> {
    const text = isShared ? data.buttons.unshareAll : data.buttons.shareAll;
    const button = this.findShareAllButton(isShared, !isShared);
    await this.waitFor(button.filter({ hasText: data.buildButtonText(text) }));
    await this.click(button);
    await this.waitFor(this.findShareAllButton(isShared, isShared));
  }

  /**
   * Шаги 2 и 5: нажимает "Done" и дожидается сохранения шары, перезагрузки списка шар техника B
   * и закрытия окна.
   * @returns Ответ перезагруженного списка шар техника B.
   */
  async submitDoneWithReload(): Promise<RecipientSharesBody> {
    const path = `${data.api.sharedByMe}/${this.recipientId}`;
    const saved = this.startApiWait('PUT', data.api.share);
    const reloaded = this.startApiWait('GET', path);
    await this.click(this.doneButton);
    await test.step(`Дождаться сохранения шары [путь=${data.api.share}]`, () => saved);
    const body = await test.step(`Дождаться списка шар техника B [путь=${path}]`, async () =>
      (await (await reloaded).json()) as RecipientSharesBody);
    await this.waitFor(this.profilesModal, 'detached');
    await this.waitFor(this.globalSpinner, 'hidden');
    return body;
  }

  /**
   * 2.1 после "Done": запись Cal ID техника B и счётчик "N profiles" равны числу записанных
   * профилей, дерево "ALREADY SHARED" по API содержит ровно их, "AVAILABLE FOR SHARING" пусто.
   * @param reload Ответ перезагруженного списка шар техника B.
   * @param recorded Профили, записанные перед шагом 1.
   * @param expectedResult Текст пункта 2.1.
   */
  async checkAllShared(
    reload: RecipientSharesBody,
    recorded: RecordedProfiles,
    expectedResult: string,
  ): Promise<void> {
    const shared = await this.readSectionTree(true);
    const available = await this.readSectionTree(false);
    // Параллельные тесты создают и удаляют свои профили в той же папке, пока идёт кейс: счётчик
    // записи сверяется с деревом "ALREADY SHARED", а состав — с записанными и существующими сейчас.
    const total = shared.profiles.length;
    const record = (reload.records ?? []).find((item) => item.name === data.calId);
    await this.checkEqual(
      record?.ecuProfileCount,
      total,
      `число профилей записи ${data.calId} в ответе списка шар техника B`,
      expectedResult,
    );
    await this.checkText(this.profileCountCell, data.buildProfileCountText(total), expectedResult);
    const existing = selectRecorded(recorded, [...shared.profiles, ...available.profiles]);
    await this.checkDeepEqual(
      selectRecorded(recorded, shared.profiles),
      existing,
      'id записанных профилей в ALREADY SHARED во всех подпапках = все записанные профили',
      expectedResult,
    );
    await this.checkDeepEqual(
      selectRecorded(recorded, available.profiles),
      [],
      'id записанных профилей в AVAILABLE FOR SHARING во всех подпапках',
      expectedResult,
    );
  }

  /**
   * Читает деревья обеих секций повторно открытого окна.
   * @param recorded Профили, записанные перед шагом 1.
   * @returns Число профилей "ALREADY SHARED" и число профилей "AVAILABLE FOR SHARING", которых не было
   * среди записанных (их создали параллельные тесты после шага 1).
   */
  async readReopenedCounts(recorded: RecordedProfiles): Promise<{ shared: number; added: number }> {
    const shared = await this.readSectionTree(true);
    const available = await this.readSectionTree(false);
    const ids = new Set(recorded.ids);
    return {
      shared: shared.profiles.length,
      added: available.profiles.filter((profile) => !ids.has(profile.id)).length,
    };
  }

  /**
   * Проверяет заголовки секций открытого окна "TITLE (N)" и число профилей корневых ответов.
   * @param sharedCount Ожидаемое число профилей "ALREADY SHARED".
   * @param availableCount Ожидаемое число профилей "AVAILABLE FOR SHARING".
   * @param expectedResult Текст пункта Expected results.
   */
  async checkSectionTitles(
    sharedCount: number,
    availableCount: number,
    expectedResult: string,
  ): Promise<void> {
    const sections = [
      { isShared: true, title: data.titles.alreadyShared, count: sharedCount },
      { isShared: false, title: data.titles.availableForSharing, count: availableCount },
    ];
    for (const { isShared, title, count } of sections) {
      await this.checkEqual(
        this.modalRoots.get(isShared)?.fullScopeEcuProfileCount,
        count,
        `fullScopeEcuProfileCount корня ${title} при открытии окна`,
        expectedResult,
      );
      await this.checkText(
        this.findSectionTitle(isShared),
        data.buildSectionTitle(title, count),
        expectedResult,
      );
    }
  }

  /**
   * 5.1 после "Done": у техника B нет записи Cal ID (ни в ответе, ни в UI), дерево
   * "ALREADY SHARED" по API пусто, "AVAILABLE FOR SHARING" содержит все записанные профили.
   * @param reload Ответ перезагруженного списка шар техника B.
   * @param recorded Профили, записанные перед шагом 1.
   * @param expectedResult Текст пункта 5.1.
   */
  async checkAllUnshared(
    reload: RecipientSharesBody,
    recorded: RecordedProfiles,
    expectedResult: string,
  ): Promise<void> {
    await this.checkEqual(
      (reload.records ?? []).some((item) => item.name === data.calId),
      false,
      `запись ${data.calId} в ответе списка шар техника B`,
      expectedResult,
    );
    await this.checkElementCount(this.profileCountCell, 0, expectedResult);
    const shared = await this.readSectionTree(true);
    await this.checkDeepEqual(
      sortProfileIds(shared.profiles),
      [],
      'id профилей ALREADY SHARED во всех подпапках',
      expectedResult,
    );
    const available = await this.readSectionTree(false);
    // Профили, удалённые параллельными тестами после шага 1, в секциях больше не появятся.
    await this.checkDeepEqual(
      selectRecorded(recorded, available.profiles),
      selectRecorded(recorded, [...shared.profiles, ...available.profiles]),
      'id записанных профилей в AVAILABLE FOR SHARING во всех подпапках = все оставшиеся записанные',
      expectedResult,
    );
  }

  /**
   * Сценарий AA-900871-001: "Share all" и "Done" расшаривают технику B все профили всех подпапок
   * (2.1); после повторного открытия окна "Unshare all" и "Done" отменяют шару для всех (5.1).
   * @param fixtures Стартовое окно "MY SHARED ECU PROFILES" техника A и текст пункта 5.1.
   */
  static async checkShareAllUnshareAll({
    sharedShareAllPage: page,
    expectedResult,
  }: SharedShareAllFixtures): Promise<void> {
    // Перед шагом 1: профили "ALREADY SHARED" с тирами и полный состав обеих секций.
    const recorded = await page.recordSections();

    // Шаг 1: "Share all" в "AVAILABLE FOR SHARING".
    await page.toggleSectionAll(false);

    // Шаг 2 и 2.1: "Done"; расшарены все профили всех подпапок.
    const afterShare = await page.submitDoneWithReload();
    await page.checkAllShared(afterShare, recorded, data.expected.sharedAll);

    // Шаг 3 и 2.1: повторно открытое окно — все профили в "ALREADY SHARED"; в "AVAILABLE FOR
    // SHARING" могут быть только профили, созданные параллельными тестами после шага 1.
    await page.openShareAllModal();
    const { shared, added } = await page.readReopenedCounts(recorded);
    await page.checkSectionTitles(shared, added, data.expected.sharedAll);

    // Шаг 4: "Unshare all" в "ALREADY SHARED".
    await page.toggleSectionAll(true);

    // Шаг 5 и 5.1: "Done"; шара отменена для всех профилей всех подпапок.
    const afterUnshare = await page.submitDoneWithReload();
    await page.checkAllUnshared(afterUnshare, recorded, expectedResult);
  }
}
