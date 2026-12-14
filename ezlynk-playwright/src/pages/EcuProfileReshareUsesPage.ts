import { test, type Locator, type Response } from '@playwright/test';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import { ECU_PROFILE_RESHARE_USES as data } from '../testdata/ecuProfileReshareUses.js';
import { EcuProfileShareUsesPage } from './EcuProfileShareUsesPage.w2.js';

type ReshareUsesFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileReshareUsesFixtures.js').test>[2]
>[0];

/** Запись техника-получателя в ответе списка "SHARED BY ME". */
type TechnicianRecord = { companyId: number; companyName?: string; companyEmail?: string };

/** Шара одного Cal ID в списке шар техника B. */
type CalIdShareRecord = { name: string; id: number; type: number };

/** Профиль шары "Unrated" и путь папок к нему от корня Cal ID. */
type SharedProfile = { name: string; folders: string[] };

/** Ответ дерева шары для одного уровня папок. */
type SharedFolderBody = {
  folders?: { id: number; name: string }[];
  ecuProfiles?: { name: string; ecuProfileRate?: { name?: string } }[];
};

/** Тело запроса создания шары: группы рейт-тегов с добавляемыми uses. */
type ShareRequest = { shareGroups?: { ecuProfileRateId?: number; count?: number }[] };

/** Класс отмеченной строки дерева шага "3. SELECT PROFILES". */
const CHECKED_CLASS = /(^|\s)_checked(\s|$)/;

/** Класс иконки свёрнутой папки дерева. */
const COLLAPSED_CLASS = /(^|\s)_collapsed(\s|$)/;

/** Иконка сворачивания собственной строки папки дерева (без иконок вложенных папок). */
const OWN_COLLAPSER_ICON =
  ':scope > .ecu-profiles-and-folders-tree__body > .ecu-profiles-and-folders-tree__line ' +
  '.ecu-profiles-and-folders-tree__collapser-icon';

/** Строки содержимого папки дерева: дочерние строки её собственного блока. */
const OWN_CHILD_ROWS =
  ':scope > .ecu-profiles-and-folders-tree__body > .ecu-profiles-and-folders-tree__children ' +
  'li.ecu-profiles-and-folders-tree__row';

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Вкладка "SHARED BY ME" техника A (кейс AA-900889-001): запись техника B, экран шары Cal ID
 * F_SUPERDUTY_1112_67LCA, uses и "Delete share" рейт-тега "Unrated", окно "DELETE SHARE" и визард
 * "NEW SHARE", которым шара пересоздаётся с "Add uses:" 0.
 */
export class EcuProfileReshareUsesPage extends EcuProfileShareUsesPage {
  /** Запись техника B из списка "SHARED BY ME", прочитанная при подготовке. */
  private technicianRecord: TechnicianRecord | undefined;
  /** Шара Cal ID кейса в списке шар техника B. */
  private calIdShare: CalIdShareRecord | undefined;
  /** Профили шары "Unrated" до удаления с путями папок. */
  private sharedProfiles: SharedProfile[] = [];
  /** Признак нажатия "Delete" в окне "DELETE SHARE": после него Cleanup проверяет шару. */
  private shareDeleteStarted = false;
  /** Признак успешного пересоздания шары визардом "NEW SHARE". */
  private shareRestored = false;

  /**
   * Находит ячейку имени техника B на вкладке "SHARED BY ME".
   * @returns Локатор кликабельной ячейки.
   */
  get technicianNameCell(): Locator {
    return this.page
      .locator('app-table-body-row app-table-body-cell.pointer')
      .filter({ hasText: buildExactText(data.technicianBName) });
  }

  /**
   * Находит ячейку Cal ID кейса в списке шар техника B.
   * @returns Локатор ячейки Cal ID.
   */
  get calIdCell(): Locator {
    return this.page
      .locator('app-sharing-cal-id-list app-table-body-row .calid')
      .filter({ hasText: buildExactText(data.calId) });
  }

  /**
   * Находит строку рейт-тега "Unrated" на экране шары Cal ID.
   * @returns Локатор строки таблицы.
   */
  get rateRow(): Locator {
    return this.page.locator('app-sharing-profiles-list app-table-body-row').filter({
      has: this.page.locator('app-rate-label-name', { hasText: buildExactText(data.rateName) }),
    });
  }

  /**
   * Находит значение uses в строке рейт-тега.
   * @returns Локатор числа uses.
   */
  get rateUses(): Locator {
    return this.rateRow.locator('.uses');
  }

  /**
   * Находит кнопку "Delete share" в строке рейт-тега.
   * @returns Локатор кнопки.
   */
  get deleteShareButton(): Locator {
    return this.rateRow.locator('.delete-shares-link');
  }

  /**
   * Находит заголовок окна "DELETE SHARE".
   * @returns Локатор заголовка.
   */
  get confirmModalTitle(): Locator {
    return this.confirmModal.locator('app-modal-title .title');
  }

  /**
   * Находит кнопку "Delete" окна "DELETE SHARE".
   * @returns Локатор кнопки.
   */
  get confirmDeleteButton(): Locator {
    return this.confirmModal
      .locator('app-button')
      .filter({ hasText: buildExactText(data.deleteText) });
  }

  /**
   * Находит поля "Add uses:" шага "4. ADD USES".
   * @returns Локатор полей ввода.
   */
  get usesInputs(): Locator {
    return this.shareStep.locator('li.state-add-uses-item input[formcontrolname="usesToAdd"]');
  }

  /**
   * Находит строку папки дерева "3. SELECT PROFILES" по её собственной строке (не по строкам
   * вложенных папок).
   * @param name Имя папки.
   * @returns Локатор строки папки.
   */
  findDirectTreeFolder(name: string): Locator {
    return this.shareStep.locator(
      `li.ecu-profiles-and-folders-tree__row._folder:has(> .ecu-profiles-and-folders-tree__body > .ecu-profiles-and-folders-tree__line[title="${name}"])`,
    );
  }

  /**
   * Подключает ожидание ответа стенда с собственным тайм-аутом.
   * @param method HTTP-метод.
   * @param isPath Проверка пути запроса.
   * @param timeout Тайм-аут ожидания.
   * @returns Ожидание ответа.
   */
  trackResponse(
    method: string,
    isPath: (url: URL) => boolean,
    timeout: number = data.loadTimeoutMs,
  ): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) => response.request().method() === method && isPath(new URL(response.url())),
      { timeout },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Возвращает запись техника B, прочитанную при подготовке.
   * @returns Запись техника B.
   */
  getTechnicianRecord(): TechnicianRecord {
    if (!this.technicianRecord) throw new Error('Запись техника B не прочитана при подготовке');
    return this.technicianRecord;
  }

  /**
   * Возвращает шару Cal ID кейса, прочитанную при подготовке.
   * @returns Шара Cal ID.
   */
  getCalIdShare(): CalIdShareRecord {
    if (!this.calIdShare) throw new Error(`Шара Cal ID ${data.calId} не прочитана`);
    return this.calIdShare;
  }

  /**
   * Открывает вкладку "SHARED BY ME" и запоминает запись техника B из ответа списка.
   * Отсутствие техника B или расхождение имени с Test Data — невыполненное предусловие.
   */
  async openSharedByMeWithRecord(): Promise<void> {
    const listed = this.trackResponse('GET', (url) => url.pathname === data.api.sharedByMe);
    await this.openRoute(data.routes.sharedByMe);
    await test.step(`Запомнить запись техника B [api=${data.api.sharedByMe}, учётная_запись=${'TECH_B_EMAIL'}]`, async () => {
      const response = await listed;
      if (!response.ok()) throw new Error(`Список SHARED BY ME: HTTP ${response.status()}`);
      const records = ((await response.json()) as { records?: TechnicianRecord[] }).records ?? [];
      const email = data.readTechnicianBEmail().toLowerCase();
      const record = records.find((item) => item.companyEmail?.toLowerCase() === email);
      if (!record) throw new Error('Предусловие не выполнено: техника B нет в SHARED BY ME');
      const sameName = records.filter((item) => item.companyName === data.technicianBName);
      if (record.companyName !== data.technicianBName || sameName.length !== 1)
        throw new Error(`Предусловие не выполнено: запись "${data.technicianBName}" не уникальна`);
      this.technicianRecord = record;
    });
    await this.waitFor(this.newShareButton);
    await this.waitFor(this.globalSpinner, 'hidden');
  }

  /**
   * Читает через API шару Cal ID кейса в списке шар техника B.
   * @returns Шара Cal ID.
   */
  readCalIdShare(): Promise<CalIdShareRecord> {
    const path = data.api.buildTechnicianShares(this.getTechnicianRecord().companyId);
    return test.step(`Прочитать шару Cal ID техника B [api=${path}, cal_id=${data.calId}]`, async () => {
      const response = await this.page.request.get(new URL(path, this.page.url()).href);
      if (!response.ok()) throw new Error(`Список шар техника B: HTTP ${response.status()}`);
      const records = ((await response.json()) as { records?: CalIdShareRecord[] }).records ?? [];
      const share = records.find((record) => record.name === data.calId);
      if (!share) throw new Error(`Предусловие не выполнено: нет шары Cal ID ${data.calId}`);
      return share;
    });
  }

  /**
   * Читает через API один уровень дерева шары рейт-тега "Unrated".
   * @param folderId Id папки; null — корень Cal ID.
   * @returns Папки и профили уровня.
   */
  readSharedFolder(folderId: number | null): Promise<SharedFolderBody> {
    const { companyId } = this.getTechnicianRecord();
    const { id, type } = this.getCalIdShare();
    return test.step(`Прочитать уровень шары [api=${data.api.sharedProfiles}, папка=${folderId}]`, async () => {
      const response = await this.page.request.post(
        new URL(data.api.sharedProfiles, this.page.url()).href,
        {
          data: {
            ecuProfileRateId: data.unratedRateId,
            calibrationIdentification: { id: String(id), type: String(type) },
            paging: { skip: 0, take: data.sharedTreePageSize },
            receiverCompanyId: String(companyId),
            folderId,
            isShared: true,
          },
        },
      );
      if (!response.ok()) throw new Error(`Уровень шары ${folderId}: HTTP ${response.status()}`);
      return (await response.json()) as SharedFolderBody;
    });
  }

  /**
   * Обходит дерево шары рейт-тега "Unrated" от корня Cal ID через все вложенные папки.
   * @returns Профили "Unrated" с путями папок.
   */
  async readSharedProfiles(): Promise<SharedProfile[]> {
    const profiles: SharedProfile[] = [];
    const queue: { id: number | null; path: string[] }[] = [{ id: null, path: [] }];
    for (let folder = queue.shift(); folder; folder = queue.shift()) {
      const body = await this.readSharedFolder(folder.id);
      for (const profile of body.ecuProfiles ?? [])
        if (profile.ecuProfileRate?.name === data.rateName)
          profiles.push({ name: profile.name, folders: folder.path });
      for (const child of body.folders ?? [])
        queue.push({ id: child.id, path: [...folder.path, child.name] });
    }
    return profiles;
  }

  /**
   * Находит профили, запомненные до удаления, которых сейчас нет в шаре "Unrated".
   * @returns Имена отсутствующих профилей.
   */
  async findMissingProfiles(): Promise<string[]> {
    const names = (await this.readSharedProfiles()).map((profile) => profile.name);
    return this.readRememberedNames().filter((name) => !names.includes(name));
  }

  /**
   * Возвращает имена профилей шары "Unrated", запомненных до удаления.
   * @returns Имена профилей.
   */
  readRememberedNames(): string[] {
    return this.sharedProfiles.map((profile) => profile.name);
  }

  /**
   * Preconditions: вход техником A, вкладка "SHARED BY ME" с записью техника B; запоминает профили
   * шары "Unrated" Cal ID кейса и проверяет, что среди них все профили Test Data.
   */
  async prepareReshareCase(): Promise<void> {
    await this.logIn();
    this.loggedIn = true;
    await this.openSharedByMeWithRecord();
    this.calIdShare = await this.readCalIdShare();
    this.sharedProfiles = await this.readSharedProfiles();
    let missing = data.caseProfiles.filter((name) => !this.readRememberedNames().includes(name));
    if (missing.length > 0) {
      // Общую шару технику B меняют и другие кейсы: недостающие профили Test Data дошариваются
      // тем же визардом "NEW SHARE" с "Add uses:" 0, что и в Cleanup кейса.
      await this.submitReshareWizard(
        missing.map((name) => ({ name, folders: data.profileFolders[name] ?? [] })),
      );
      this.shareRestored = false;
      this.calIdShare = await this.readCalIdShare();
      this.sharedProfiles = await this.readSharedProfiles();
      missing = data.caseProfiles.filter((name) => !this.readRememberedNames().includes(name));
    }
    if (missing.length > 0)
      throw new Error(`Предусловие не выполнено: в шаре нет профилей ${missing.join(', ')}`);
  }

  /**
   * Открывает запись техника B и экран шары Cal ID кейса.
   */
  async openCalIdShareScreen(): Promise<void> {
    const { companyId } = this.getTechnicianRecord();
    const sharesPath = data.api.buildTechnicianShares(companyId);
    const shares = this.trackResponse('GET', (url) => url.pathname === sharesPath);
    await this.click(this.technicianNameCell);
    await test.step(`Дождаться списка шар техника B [api=${sharesPath}]`, () => shares);
    await this.waitFor(this.globalSpinner, 'hidden');
    const calIdPath = data.api.buildCalIdShare(companyId);
    const shareId = String(this.getCalIdShare().id);
    const screen = this.trackResponse(
      'GET',
      (url) => url.pathname === calIdPath && url.searchParams.get('id') === shareId,
    );
    await this.click(this.calIdCell);
    await test.step(`Дождаться экрана шары Cal ID [api=${calIdPath}, cal_id=${data.calId}]`, () =>
      screen);
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.waitFor(this.rateUses);
  }

  /**
   * Читает значение uses в строке рейт-тега.
   * @returns Число uses.
   */
  async readRateUses(): Promise<number> {
    return test.step(`Прочитать uses строки рейт-тега [рейт-тег=${data.rateName}]`, async () => {
      const text = (await this.rateUses.textContent()) ?? '';
      const match = /^\s*(-?\d+)\s*$/.exec(text);
      if (!match) throw new Error(`Значение uses "${data.rateName}" не число: "${text}"`);
      return Number(match[1]);
    });
  }

  /**
   * Шаг 2: "Delete share" в строке рейт-тега и "Delete" в окне "DELETE SHARE".
   */
  async deleteRateShare(): Promise<void> {
    await this.hover(this.rateRow);
    await this.click(this.deleteShareButton);
    await this.checkText(this.confirmModalTitle, data.deleteShareModalTitle);
    const deleted = this.trackResponse(
      'DELETE',
      (url) => url.pathname === data.api.deleteShare,
      data.operationTimeoutMs,
    );
    // Шара может удалиться, даже если ответ не дождались: Cleanup проверит её и пересоздаст.
    this.shareDeleteStarted = true;
    await this.click(this.confirmDeleteButton);
    const response = await test.step(`Дождаться удаления шары [api=${data.api.deleteShare}]`, () =>
      deleted);
    await this.checkEqual(response.ok(), true, 'успешный ответ удаления шары рейт-тега');
    await this.waitFor(this.confirmModal, 'detached');
  }

  /**
   * Раскрывает свёрнутую папку дерева и дожидается её содержимого.
   * @param name Имя папки.
   */
  async expandFolder(name: string): Promise<void> {
    const folder = this.findDirectTreeFolder(name);
    await this.scrollToRow(folder);
    const icon = folder.locator(OWN_COLLAPSER_ICON);
    // Клик по раскрытой папке свернул бы её: раскрываем только свёрнутую.
    if (COLLAPSED_CLASS.test((await this.getAttribute(icon, 'class')) ?? '')) {
      const loaded = this.startApiWait('POST', shareData.api.availableProfiles);
      await this.click(icon);
      await test.step(`Дождаться содержимого папки [папка=${name}]`, () => loaded);
      await this.waitFor(this.globalSpinner, 'hidden');
    }
    await this.waitFor(folder.locator(OWN_CHILD_ROWS).first());
  }

  /**
   * Отмечает профиль дерева "3. SELECT PROFILES", если он ещё не отмечен.
   * @param name Имя профиля.
   */
  async selectTreeProfile(name: string): Promise<void> {
    const profile = this.getTreeProfile(name);
    await this.scrollToRow(profile);
    // Клик по отмеченному профилю снял бы отметку.
    if (!CHECKED_CLASS.test((await this.getAttribute(profile, 'class')) ?? ''))
      await this.click(this.getTreeCheckbox(profile));
    await this.checkClass(profile, CHECKED_CLASS);
  }

  /**
   * Шаг 3 (и Cleanup): "SHARED BY ME" → "New share" → Email техника B → "Next" → Cal ID → "Next" →
   * запомненные профили "Unrated" → "Next" → "Add uses:" 0 → "Share".
   * @param profiles Профили с путями папок; по умолчанию — запомненные профили шары.
   */
  async submitReshareWizard(profiles: SharedProfile[] = this.sharedProfiles): Promise<void> {
    await this.openSharedByMeWithRecord();
    await this.click(this.newShareButton);
    await this.waitFor(this.technicianEmailInput);
    await this.fillTechnicianEmail(data.readTechnicianBEmail());
    await this.waitFor(this.nextButton.and(this.page.locator(':not(.disabled)')));
    await this.submitNextStep('GET', shareData.api.availableCalIds);

    await this.click(this.getCalIdItem(data.calId));
    await this.waitFor(this.getCalIdItem(data.calId).locator('.wizard-row__checkmark img'));
    await this.submitNextStep('POST', shareData.api.availableProfiles);
    await this.waitFor(this.globalSpinner, 'hidden');

    // Папки дерева изначально свёрнуты: раскрываются по пути к профилю.
    for (const profile of profiles) {
      for (const folder of profile.folders) await this.expandFolder(folder);
      await this.selectTreeProfile(profile.name);
    }
    await this.submitNextStep('POST', shareData.api.uses);

    // "Add uses:" остаётся 0 (пустое поле).
    await this.waitFor(this.usesInputs.first());
    const inputs = await this.usesInputs.count();
    for (let index = 0; index < inputs; index += 1)
      await this.checkValue(this.usesInputs.nth(index), /^0?$/);
    const shared = this.trackResponse(
      'POST',
      (url) => url.pathname === shareData.api.share,
      data.operationTimeoutMs,
    );
    await this.submitShare();
    const response = await test.step(`Дождаться создания шары [путь=${shareData.api.share}]`, () =>
      shared);
    await this.checkEqual(response.ok(), true, 'успешный ответ создания шары');
    this.shareRestored = true;
    const request = (response.request().postDataJSON() ?? {}) as ShareRequest;
    await this.checkDeepEqual(
      request.shareGroups ?? [],
      [{ ecuProfileRateId: data.unratedRateId, count: 0 }],
      'группы рейт-тегов запроса создания шары (Unrated, uses 0)',
    );
    await this.waitFor(this.wizard, 'detached');
    await this.waitFor(this.globalSpinner, 'hidden');
  }

  /**
   * Cleanup: если шара удалена, а пересоздание не завершилось и профилей в шаре не хватает,
   * пересоздаёт её визардом "NEW SHARE" с "Add uses:" 0.
   */
  async cleanUpReshare(): Promise<void> {
    if (!this.shareDeleteStarted || this.shareRestored) return;
    if ((await this.findMissingProfiles()).length === 0) return;
    await this.submitReshareWizard();
  }

  /**
   * Сценарий AA-900889-001: uses рейт-тега "Unrated" → "Delete share" → "Delete" → "New share" с теми
   * же профилями и "Add uses:" 0 → uses прежнее.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkUsesRestored({
    reshareUsesPage: page,
    expectedResult,
  }: ReshareUsesFixtures): Promise<void> {
    // Шаг 1: запись техника B → экран шары Cal ID; uses рейт-тега "Unrated".
    await page.openCalIdShareScreen();
    const usesBefore = await page.readRateUses();

    // Шаг 2: "Delete share" → "Delete" в окне "DELETE SHARE".
    await page.deleteRateShare();
    // Удаление подействовало: ни одного запомненного профиля "Unrated" в шаре не осталось.
    await page.checkDeepEqual(
      await page.findMissingProfiles(),
      page.readRememberedNames(),
      'профили шары "Unrated" после удаления отсутствуют',
    );

    // Шаг 3: "New share" с теми же профилями и "Add uses:" 0; запись техника B → экран шары Cal ID.
    await page.submitReshareWizard();
    await page.checkDeepEqual(
      await page.findMissingProfiles(),
      [],
      'профили шары "Unrated" после пересоздания',
    );
    await page.openCalIdShareScreen();

    // 3.1: uses рейт-тега равно значению до удаления шары.
    await page.checkText(page.rateUses, buildExactText(String(usesBefore)), expectedResult);
  }
}
