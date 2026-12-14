import { test, type Locator, type Page, type Response } from '@playwright/test';
import { ECU_PROFILE_NEW_SHARE as newShareData } from '../testdata/ecuProfileNewShare.w5-1.js';
import { ECU_PROFILE_RESHARE_USES as shareData } from '../testdata/ecuProfileReshareUses.w7.js';
import { ECU_PROFILE_SHARE_USES as usesData } from '../testdata/ecuProfileShareUses.w5.js';
import { RATE_SHARE_DELETE_REVOKE as data } from '../testdata/rateShareDeleteRevoke.w7.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w2.w7-1.js';
import type { RateShareDeleteRecipient } from './RateShareDeleteRecipient.w7.js';

type RateShareDeleteFixtures = Parameters<
  Parameters<typeof import('../testdata/rateShareDeleteRevokeFixtures.w7.js').test>[2]
>[0];

/** Запись техника-получателя в ответе списка "SHARED BY ME", который запрашивает приложение. */
type TechnicianRecord = { companyId: number; companyName?: string; companyEmail?: string };

/** Шара одного Cal ID в ответе списка шар техника B, который запрашивает приложение. */
type CalIdShareRecord = { name: string; id: number; type: number };

/** Профиль шары "Unrated" и путь папок к нему от корня Cal ID. */
type SharedProfile = { name: string; folders: string[] };

/**
 * Ответ уровня дерева окна "My shared ECU profiles", который запросило окно: по нему ждём отрисовки
 * строк уровня и узнаём рейт-тег профилей.
 */
type SharedLevelBody = {
  folders?: unknown[];
  ecuProfiles?: { name: string; ecuProfileRate?: { id?: number; name?: string } | null }[];
};

/** Тело запроса уровня дерева окна "My shared ECU profiles". */
type SharedLevelRequest = { isShared?: boolean; folderId?: number | null };

/** Тело запроса создания шары: группы рейт-тегов с добавляемыми uses. */
type ShareRequest = { shareGroups?: { ecuProfileRateId?: number; count?: number }[] };

/** Класс отмеченной строки дерева шага "3. SELECT PROFILES". */
const CHECKED_CLASS = /(^|\s)_checked(\s|$)/;

/** Класс иконки свёрнутой папки дерева. */
const COLLAPSED_CLASS = /(^|\s)_collapsed(\s|$)/;

/** Иконка сворачивания собственной строки папки дерева визарда (без иконок вложенных папок). */
const OWN_COLLAPSER_ICON =
  ':scope > .ecu-profiles-and-folders-tree__body > .ecu-profiles-and-folders-tree__line ' +
  '.ecu-profiles-and-folders-tree__collapser-icon';

/** Строки содержимого папки дерева визарда: дочерние строки её собственного блока. */
const OWN_CHILD_ROWS =
  ':scope > .ecu-profiles-and-folders-tree__body > .ecu-profiles-and-folders-tree__children ' +
  'li.ecu-profiles-and-folders-tree__row';

/** Блок дерева окна "My shared ECU profiles" (корень секции или содержимое папки). */
const MODAL_TREE = 'app-share-ecu-profiles-and-folders-tree';

/** Строка дерева окна "My shared ECU profiles" (папка или профиль). */
const MODAL_ROW = 'li.share-ecu-profiles-and-folders-tree__row';

/** Собственная строка (имя в title) строки дерева окна относительно её li. */
const MODAL_OWN_LINE =
  ':scope > .share-ecu-profiles-and-folders-tree__body > .share-ecu-profiles-and-folders-tree__line';

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Экран шары Cal ID F_SUPERDUTY_1112_67LCA техника B у техника A (кейс AA-900881-001): "Delete share"
 * рейт-тега "Unrated", окно "DELETE SHARE", состав шары в окне "My shared ECU profiles" и
 * восстановление шары визардом "NEW SHARE" в Cleanup. Всё — через UI техника A.
 */
export class RateShareDeletePage extends EcuProfileBinaryDownloadPage {
  /** Запись техника B из ответа списка "SHARED BY ME", который приложение запросило при открытии. */
  private technicianRecord: TechnicianRecord | undefined;
  /** Профили шары "Unrated" до удаления с путями папок. */
  private sharedProfiles: SharedProfile[] = [];
  /** Признак нажатия "Delete" в окне "DELETE SHARE": после него Cleanup проверяет шару. */
  private rateShareDeleted = false;

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   */
  constructor(page: Page) {
    super(page);
  }

  /**
   * Находит глобальный спиннер приложения: пока он виден, клики перехватываются.
   * @returns Локатор спиннера.
   */
  get globalSpinner(): Locator {
    return this.page.locator('#scripts-loading-spinner-id .loading-spinner-container-new');
  }

  /**
   * Находит кнопку "New share" вкладки "SHARED BY ME".
   * @returns Локатор кнопки.
   */
  get newShareButton(): Locator {
    return this.page
      .locator('.new-share-button app-button-icon')
      .filter({ hasText: usesData.newShareButtonText });
  }

  /**
   * Находит ячейку имени техника B на вкладке "SHARED BY ME".
   * @returns Локатор кликабельной ячейки.
   */
  get technicianNameCell(): Locator {
    return this.page
      .locator('app-table-body-row app-table-body-cell.pointer')
      .filter({ hasText: buildExactText(shareData.technicianBName) });
  }

  /**
   * Находит строку Cal ID кейса в списке шар техника B.
   * @returns Локатор строки.
   */
  get calIdRow(): Locator {
    return this.page
      .locator('app-sharing-cal-id-list app-table-body-row')
      .filter({ has: this.page.locator('.calid', { hasText: buildExactText(shareData.calId) }) });
  }

  /**
   * Находит ячейку Cal ID кейса в списке шар техника B: открывает экран шары Cal ID.
   * @returns Локатор ячейки Cal ID.
   */
  get calIdCell(): Locator {
    return this.calIdRow.locator('.calid');
  }

  /**
   * Находит счётчик "[N] profiles" записи Cal ID кейса: открывает окно "My shared ECU profiles".
   * @returns Локатор счётчика.
   */
  get profileCountCell(): Locator {
    return this.calIdRow.locator('.calid-count');
  }

  /**
   * Находит окно "My shared ECU profiles".
   * @returns Локатор содержимого окна.
   */
  get profilesModal(): Locator {
    return this.page.locator('app-ecu-profiles-shared-by-me .modal-adaptive-content-holder');
  }

  /**
   * Находит корневой блок дерева секции "ALREADY SHARED" окна "My shared ECU profiles".
   * @returns Локатор блока дерева.
   */
  get alreadySharedRoot(): Locator {
    return this.profilesModal
      .locator('app-shared-by-me-ecu-profiles-list')
      .filter({ has: this.page.locator('.shared-by-me-ecu-profiles-list__title._shared') })
      .locator(MODAL_TREE)
      .first();
  }

  /**
   * Находит строку рейт-тега "Unrated" на экране шары Cal ID.
   * @returns Локатор строки таблицы.
   */
  get rateRow(): Locator {
    return this.page.locator('app-sharing-profiles-list app-table-body-row').filter({
      has: this.page.locator('app-rate-label-name', {
        hasText: buildExactText(shareData.rateName),
      }),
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
   * Находит текст числа профилей в строке рейт-тега "Unrated" ("N profiles" или "No profiles").
   * @returns Локатор текста ячейки профилей.
   */
  get rateProfilesText(): Locator {
    return this.rateRow.locator('app-table-body-cell').nth(1).locator('.truncated-text-inner');
  }

  /**
   * Находит кнопку "Delete share" в строке рейт-тега.
   * @returns Локатор кнопки.
   */
  get deleteShareButton(): Locator {
    return this.rateRow.locator('.delete-shares-link');
  }

  /**
   * Находит окно подтверждения ("DELETE SHARE").
   * @returns Локатор содержимого окна.
   */
  get confirmModal(): Locator {
    return this.page.locator('app-confirm-modal .modal-adaptive-content-holder');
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
      .filter({ hasText: buildExactText(shareData.deleteText) });
  }

  /**
   * Находит окно визарда "NEW SHARE".
   * @returns Локатор окна визарда.
   */
  get wizard(): Locator {
    return this.page.locator('app-ecu-profile-create-share-wizard .modal-adaptive-content-holder');
  }

  /**
   * Находит активный шаг визарда "NEW SHARE".
   * @returns Локатор шага.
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
   * Находит поле "Enter technician email".
   * @returns Локатор поля Email техника.
   */
  get technicianEmailInput(): Locator {
    return this.wizard.locator(`input[placeholder="${newShareData.emailPlaceholder}"]`);
  }

  /**
   * Находит строку Cal ID шага "2. CHOOSE CAL ID" по названию.
   * @param calId Название Cal ID.
   * @returns Локатор строки Cal ID.
   */
  getCalIdItem(calId: string): Locator {
    return this.shareStep.locator('li.state-choose-calId-item').filter({
      has: this.page.locator('.state-choose-calId-item__name', { hasText: buildExactText(calId) }),
    });
  }

  /**
   * Находит строку профиля дерева "3. SELECT PROFILES": при подгрузке страниц дерева стенд иногда
   * рисует одну и ту же строку дважды, поэтому берётся первая.
   * @param name Имя профиля.
   * @returns Локатор первой строки профиля.
   */
  getTreeProfile(name: string): Locator {
    return this.shareStep
      .locator(`li.ecu-profiles-and-folders-tree__row._ecu-profile[title="${name}"]`)
      .first();
  }

  /**
   * Находит строку папки дерева "3. SELECT PROFILES" по её собственной строке (первую, если стенд
   * нарисовал её дважды).
   * @param name Имя папки.
   * @returns Локатор строки папки.
   */
  findDirectTreeFolder(name: string): Locator {
    return this.shareStep
      .locator(
        `li.ecu-profiles-and-folders-tree__row._folder:has(> .ecu-profiles-and-folders-tree__body > .ecu-profiles-and-folders-tree__line[title="${name}"])`,
      )
      .first();
  }

  /**
   * Находит поля "Add uses:" шага "4. ADD USES".
   * @returns Локатор полей ввода.
   */
  get usesInputs(): Locator {
    return this.shareStep.locator('li.state-add-uses-item input[formcontrolname="usesToAdd"]');
  }

  /**
   * Подключает ожидание ответа стенда на запрос, который отправит само приложение.
   * @param method HTTP-метод.
   * @param isPath Проверка адреса запроса.
   * @param timeout Тайм-аут ожидания.
   * @returns Ожидание ответа.
   */
  trackResponse(
    method: string,
    isPath: (url: URL) => boolean,
    timeout: number = shareData.loadTimeoutMs,
  ): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) => response.request().method() === method && isPath(new URL(response.url())),
      { timeout },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Подключает ожидание ответа уровня дерева секции "ALREADY SHARED", который запрашивает окно.
   * @param timeout Тайм-аут ожидания.
   * @returns Ожидание ответа.
   */
  trackSharedLevel(timeout: number = shareData.loadTimeoutMs): Promise<Response> {
    const pending = this.page.waitForResponse(
      (response) => {
        if (response.request().method() !== 'POST') return false;
        if (new URL(response.url()).pathname !== shareData.api.sharedProfiles) return false;
        try {
          return (
            (response.request().postDataJSON() as SharedLevelRequest | null)?.isShared === true
          );
        } catch {
          return false;
        }
      },
      { timeout },
    );
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Возвращает запись техника B, прочитанную при открытии "SHARED BY ME".
   * @returns Запись техника B.
   */
  getTechnicianRecord(): TechnicianRecord {
    if (!this.technicianRecord) throw new Error('Запись техника B не прочитана');
    return this.technicianRecord;
  }

  /**
   * Прокручивает дерево визарда или окна до строки.
   * @param row Строка дерева.
   */
  async scrollToRow(row: Locator): Promise<void> {
    await this.performAction(
      `Прокрутить список до строки [локатор=${row}]`,
      () => row.scrollIntoViewIfNeeded(),
      true,
    );
  }

  /**
   * Открывает вкладку "SHARED BY ME" и запоминает запись техника B из ответа списка, который
   * запросило приложение. Отсутствие техника B или расхождение имени с Test Data — невыполненное
   * предусловие; после удаления шары записи может не быть — тогда required=false.
   * @param required Отсутствие записи техника B — ошибка.
   * @returns Признак, что запись техника B есть в списке.
   */
  async openSharedByMeWithRecord(required = true): Promise<boolean> {
    const listed = this.trackResponse('GET', (url) => url.pathname === shareData.api.sharedByMe);
    await this.openRoute(shareData.routes.sharedByMe);
    const found =
      await test.step(`Запомнить запись техника B [api=${shareData.api.sharedByMe}, учётная_запись=${'TECH_B_EMAIL'}]`, async () => {
        const response = await listed;
        if (!response.ok()) throw new Error(`Список SHARED BY ME: HTTP ${response.status()}`);
        const records = ((await response.json()) as { records?: TechnicianRecord[] }).records ?? [];
        const email = shareData.readTechnicianBEmail().toLowerCase();
        const record = records.find((item) => item.companyEmail?.toLowerCase() === email);
        if (!record) {
          if (!required) return false;
          throw new Error('Предусловие не выполнено: техника B нет в SHARED BY ME');
        }
        const sameName = records.filter((item) => item.companyName === shareData.technicianBName);
        if (record.companyName !== shareData.technicianBName || sameName.length !== 1)
          throw new Error(
            `Предусловие не выполнено: запись "${shareData.technicianBName}" не уникальна`,
          );
        this.technicianRecord = record;
        return true;
      });
    await this.waitFor(this.newShareButton);
    await this.waitFor(this.globalSpinner, 'hidden');
    return found;
  }

  /**
   * Нажимает запись техника B на вкладке "SHARED BY ME" и находит шару Cal ID кейса в ответе
   * списка его шар, который запросило приложение.
   * @returns Шара Cal ID или undefined, если технику B этот Cal ID сейчас не расшарен.
   */
  async openTechnicianShares(): Promise<CalIdShareRecord | undefined> {
    const sharesPath = shareData.api.buildTechnicianShares(this.getTechnicianRecord().companyId);
    const shares = this.trackResponse('GET', (url) => url.pathname === sharesPath);
    await this.click(this.technicianNameCell);
    const share =
      await test.step(`Дождаться списка шар техника B [api=${sharesPath}, cal_id=${shareData.calId}]`, async () => {
        const response = await shares;
        if (!response.ok()) throw new Error(`Список шар техника B: HTTP ${response.status()}`);
        const records = ((await response.json()) as { records?: CalIdShareRecord[] }).records ?? [];
        return records.find((record) => record.name === shareData.calId);
      });
    await this.waitFor(this.globalSpinner, 'hidden');
    if (share) await this.waitFor(this.calIdCell);
    return share;
  }

  /**
   * Дожидается отрисовки строк уровня дерева окна: их столько же, сколько папок и профилей в ответе
   * уровня, который запросило окно.
   * @param tree Блок дерева уровня.
   * @param response Ответ уровня.
   * @returns Тело ответа уровня.
   */
  async waitForSharedLevel(tree: Locator, response: Response): Promise<SharedLevelBody> {
    const body = (await response.json()) as SharedLevelBody;
    let portion = (body.folders ?? []).length + (body.ecuProfiles ?? []).length;
    let count = portion;
    const rows = tree.locator(`:scope > ul > ${MODAL_ROW}`);
    await this.waitFor(this.globalSpinner, 'hidden');
    if (count > 0) await this.waitFor(rows.nth(count - 1));
    // Окно отдаёт уровень порциями: полная порция значит, что прокрутка может догрузить следующую.
    while (portion >= data.modalPortionSize) {
      const next = this.trackSharedLevel(data.treePageWaitMs);
      await this.scrollToRow(rows.nth(count - 1));
      await test.step(`Прокрутить секцию окна колесом мыши [строк=${count}]`, async () => {
        const box = await rows.nth(count - 1).boundingBox();
        if (!box) return;
        await this.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await this.page.mouse.wheel(0, data.treeWheelStepPx);
      });
      const more = await test.step(`Дождаться следующей порции секции окна [строк=${count}]`, () =>
        next.then(
          async (page) => (await page.json()) as SharedLevelBody,
          () => undefined,
        ));
      if (!more) break;
      body.folders = [...(body.folders ?? []), ...(more.folders ?? [])];
      body.ecuProfiles = [...(body.ecuProfiles ?? []), ...(more.ecuProfiles ?? [])];
      portion = (more.folders ?? []).length + (more.ecuProfiles ?? []).length;
      count += portion;
      if (portion > 0) await this.waitFor(rows.nth(count - 1));
    }
    return body;
  }

  /**
   * Читает профили рейт-тега "Unrated" одного уровня дерева секции "ALREADY SHARED": имена строк —
   * с экрана, рейт-тег — из ответа уровня, который запросило окно (метка строки показывает только
   * букву рейт-тега, полное имя ей не соответствует однозначно).
   * @param tree Блок дерева уровня.
   * @param body Ответ уровня.
   * @returns Имена профилей уровня с рейт-тегом "Unrated".
   */
  async readLevelProfiles(tree: Locator, body: SharedLevelBody): Promise<string[]> {
    const rows = tree.locator(`:scope > ul > ${MODAL_ROW}._ecu-profile`);
    const shown = await test.step(`Прочитать профили уровня окна [локатор=${rows}]`, () =>
      rows.evaluateAll((items) => items.map((item) => item.getAttribute('title') ?? '')));
    const unrated = (body.ecuProfiles ?? [])
      .filter(
        (profile) =>
          profile.ecuProfileRate?.id === shareData.unratedRateId ||
          profile.ecuProfileRate?.name === shareData.rateName,
      )
      .map((profile) => profile.name);
    return shown.filter((name) => unrated.includes(name));
  }

  /**
   * Читает с экрана имена папок одного уровня дерева секции "ALREADY SHARED".
   * @param tree Блок дерева уровня.
   * @returns Имена папок уровня.
   */
  async readLevelFolders(tree: Locator): Promise<string[]> {
    const lines = tree
      .locator(`:scope > ul > ${MODAL_ROW}:not(._ecu-profile)`)
      .locator(MODAL_OWN_LINE);
    return test.step(`Прочитать папки уровня окна [локатор=${lines}]`, () =>
      lines.evaluateAll((items) => items.map((item) => item.getAttribute('title') ?? '')));
  }

  /**
   * Раскрывает папку уровня дерева секции "ALREADY SHARED" и дожидается её содержимого.
   * @param tree Блок дерева уровня, на котором лежит папка.
   * @param name Имя папки.
   * @returns Блок дерева с содержимым папки и ответ уровня.
   */
  async expandSharedFolder(
    tree: Locator,
    name: string,
  ): Promise<{ tree: Locator; body: SharedLevelBody }> {
    const folder = tree.locator(`:scope > ul > ${MODAL_ROW}:not(._ecu-profile)`).filter({
      has: this.page.locator(`.share-ecu-profiles-and-folders-tree__line[title="${name}"]`),
    });
    const child = folder.locator(
      `:scope > .share-ecu-profiles-and-folders-tree__body > .share-ecu-profiles-and-folders-tree__children > ${MODAL_TREE}`,
    );
    await this.scrollToRow(folder);
    const icon = folder.locator(
      `${MODAL_OWN_LINE} .share-ecu-profiles-and-folders-tree__collapser-icon`,
    );
    // Раскрытую папку сначала сворачиваем: содержимое и его ответ приходят при раскрытии.
    if (!COLLAPSED_CLASS.test((await this.getAttribute(icon, 'class')) ?? '')) {
      await this.click(icon);
      await this.checkClass(icon, COLLAPSED_CLASS);
    }
    const loaded = this.trackSharedLevel();
    await this.click(icon);
    const response =
      await test.step(`Дождаться содержимого папки окна [папка=${name}, api=${shareData.api.sharedProfiles}]`, () =>
        loaded);
    return { tree: child, body: await this.waitForSharedLevel(child, response) };
  }

  /**
   * Читает состав шары рейт-тега "Unrated" через UI: "SHARED BY ME" → запись техника B →
   * "[N] profiles" записи Cal ID → секция "ALREADY SHARED" окна "My shared ECU profiles" с раскрытием
   * всех папок. Если записи техника B или записи Cal ID у него нет, шара пуста.
   * @returns Профили "Unrated" с путями папок.
   */
  async readSharedProfiles(): Promise<SharedProfile[]> {
    if (!(await this.openSharedByMeWithRecord(false))) return [];
    if (!(await this.openTechnicianShares())) return [];
    const root = this.trackSharedLevel();
    await this.click(this.profileCountCell);
    const response =
      await test.step(`Дождаться секции ALREADY SHARED окна [api=${shareData.api.sharedProfiles}, cal_id=${shareData.calId}]`, () =>
        root);
    await this.waitFor(this.profilesModal);
    const rootBody = await this.waitForSharedLevel(this.alreadySharedRoot, response);
    const profiles: SharedProfile[] = [];
    const queue: { tree: Locator; body: SharedLevelBody; path: string[] }[] = [
      { tree: this.alreadySharedRoot, body: rootBody, path: [] },
    ];
    for (let level = queue.shift(); level; level = queue.shift()) {
      for (const name of await this.readLevelProfiles(level.tree, level.body))
        profiles.push({ name, folders: level.path });
      for (const folder of await this.readLevelFolders(level.tree))
        queue.push({
          ...(await this.expandSharedFolder(level.tree, folder)),
          path: [...level.path, folder],
        });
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
   * Preconditions техника A: вход, профили шары "Unrated" Cal ID кейса из окна "My shared ECU
   * profiles"; недостающие профили Test Data дошариваются визардом "NEW SHARE" с "Add uses:" 0.
   */
  async prepareReshareCase(): Promise<void> {
    await this.logIn();
    // Шару Cal ID могли удалить целиком другие кейсы: тогда все профили Test Data дошариваются.
    this.sharedProfiles = await this.readSharedProfiles();
    let missing = shareData.caseProfiles.filter(
      (name) => !this.readRememberedNames().includes(name),
    );
    if (missing.length > 0) {
      // Общую шару технику B меняют и другие кейсы: недостающие профили Test Data дошариваются
      // тем же визардом "NEW SHARE" с "Add uses:" 0, что и в Cleanup кейса.
      await this.submitReshareWizard(
        missing.map((name) => ({ name, folders: shareData.profileFolders[name] ?? [] })),
      );
      this.sharedProfiles = await this.readSharedProfiles();
      missing = shareData.caseProfiles.filter((name) => !this.readRememberedNames().includes(name));
    }
    if (missing.length > 0)
      throw new Error(`Предусловие не выполнено: в шаре нет профилей ${missing.join(', ')}`);
  }

  /**
   * Открывает стартовую страницу кейса: "SHARED BY ME" → запись техника B → Cal ID кейса.
   */
  async openCaseStartScreen(): Promise<void> {
    await this.openSharedByMeWithRecord();
    const share = await this.openTechnicianShares();
    if (!share) throw new Error(`Предусловие не выполнено: нет шары Cal ID ${shareData.calId}`);
    const calIdPath = shareData.api.buildCalIdShare(this.getTechnicianRecord().companyId);
    const screen = this.trackResponse(
      'GET',
      (url) => url.pathname === calIdPath && url.searchParams.get('id') === String(share.id),
    );
    await this.click(this.calIdCell);
    await test.step(`Дождаться экрана шары Cal ID [api=${calIdPath}, cal_id=${shareData.calId}]`, () =>
      screen);
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.waitFor(this.rateUses);
  }

  /**
   * Перезагружает открытый экран шары Cal ID и дожидается его ответа: после удаления шары Cal ID
   * может пропасть из списка техника B, поэтому экран открывается тем же адресом, а не через список.
   */
  async openCalIdShareScreenAgain(): Promise<void> {
    const calIdPath = shareData.api.buildCalIdShare(this.getTechnicianRecord().companyId);
    const screen = this.trackResponse('GET', (url) => url.pathname === calIdPath);
    await test.step(`Открыть заново экран шары Cal ID [путь=${new URL(this.page.url()).pathname}]`, () =>
      this.page.reload());
    await test.step(`Дождаться экрана шары Cal ID [api=${calIdPath}]`, () => screen);
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.waitFor(this.rateProfilesText);
  }

  /**
   * Preconditions техника A и техника B: шара "Unrated" содержит профили Test Data, техник B создал
   * копии, у техника A открыт экран шары Cal ID с записью "Unrated".
   * @param recipient Техник B в отдельной сессии браузера.
   */
  async prepareRateShareDeleteCase(recipient: RateShareDeleteRecipient): Promise<void> {
    await this.prepareReshareCase();
    await recipient.prepareCaseCopies();
    await this.openCaseStartScreen();
    await this.checkText(this.rateProfilesText, data.profilesCountText);
  }

  /**
   * Нажимает "Next" и дожидается ответа стенда, которым приложение загружает следующий шаг.
   * @param method HTTP-метод запроса следующего шага.
   * @param pathname Путь запроса следующего шага.
   * @returns Ответ стенда.
   */
  async submitNextStep(method: string, pathname: string): Promise<Response> {
    const loaded = this.trackResponse(
      method,
      (url) => url.pathname.toLowerCase() === pathname.toLowerCase(),
    );
    await this.waitFor(this.globalSpinner, 'hidden');
    await this.click(this.nextButton);
    return test.step(`Дождаться ответа шага визарда [путь=${pathname}]`, () => loaded);
  }

  /**
   * Вводит Email в поле "Enter technician email" и дожидается запроса подсказок.
   * @param value Email техника.
   */
  async fillTechnicianEmail(value: string): Promise<void> {
    const suggested = this.trackResponse(
      'GET',
      (url) => url.pathname === newShareData.api.technicianEmails,
    );
    await this.fill(this.technicianEmailInput, value, { sensitive: true });
    await test.step(`Дождаться подсказок Email [путь=${newShareData.api.technicianEmails}]`, () =>
      suggested);
  }

  /**
   * Раскрывает свёрнутую папку дерева "3. SELECT PROFILES" и дожидается её содержимого.
   * @param name Имя папки.
   */
  async expandFolder(name: string): Promise<void> {
    const folder = this.findDirectTreeFolder(name);
    await this.scrollToRow(folder);
    const icon = folder.locator(OWN_COLLAPSER_ICON);
    // Клик по раскрытой папке свернул бы её: раскрываем только свёрнутую.
    if (COLLAPSED_CLASS.test((await this.getAttribute(icon, 'class')) ?? '')) {
      const loaded = this.trackResponse(
        'POST',
        (url) => url.pathname === newShareData.api.availableProfiles,
      );
      await this.click(icon);
      await test.step(`Дождаться содержимого папки [папка=${name}]`, () => loaded);
      await this.waitFor(this.globalSpinner, 'hidden');
    }
    await this.waitFor(folder.locator(OWN_CHILD_ROWS).first());
  }

  /**
   * Подгружает строки дерева "3. SELECT PROFILES", пока в нём не появится профиль: стенд отдаёт
   * дерево страницами и догружает следующую при прокрутке к последней строке.
   * @param name Имя профиля.
   * @returns Признак, что профиль есть в дереве.
   */
  async loadTreeProfile(name: string): Promise<boolean> {
    const row = this.getTreeProfile(name);
    // Папки идут первыми и могут занять всю первую страницу, поэтому считаются все строки дерева.
    const rows = this.shareStep.locator('li.ecu-profiles-and-folders-tree__row');
    // Стенд иногда пропускает первую прокрутку только что открытого дерева: подгрузка считается
    // законченной лишь после нескольких прокруток подряд без новой страницы.
    let misses = 0;
    for (let pageIndex = 0; pageIndex < data.treePageLimit; pageIndex += 1) {
      if ((await row.count()) > 0) return true;
      const total = await rows.count();
      if (total === 0) return false;
      const next = this.trackResponse(
        'POST',
        (url) => url.pathname === newShareData.api.availableProfiles,
        data.treePageWaitMs,
      ).then(
        () => true,
        () => false,
      );
      await this.scrollTreeToEnd(rows.nth(total - 1));
      const loaded =
        await test.step(`Дождаться следующей страницы дерева [путь=${newShareData.api.availableProfiles}, профиль=${name}]`, () =>
          next);
      await this.waitFor(this.globalSpinner, 'hidden');
      misses = loaded ? 0 : misses + 1;
      if (misses >= data.treeScrollMissLimit) break;
    }
    await this.waitFor(this.globalSpinner, 'hidden');
    return (await row.count()) > 0;
  }

  /**
   * Прокручивает дерево "3. SELECT PROFILES" к последней строке и колесом мыши над ней, чтобы
   * стенд запросил следующую страницу дерева.
   * @param last Последняя загруженная строка дерева.
   */
  async scrollTreeToEnd(last: Locator): Promise<void> {
    await this.scrollToRow(last);
    await test.step(`Прокрутить дерево колесом мыши [строка=${last}]`, async () => {
      const box = await last.boundingBox();
      if (!box) return;
      await this.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await this.page.mouse.wheel(0, data.treeWheelStepPx);
    });
  }

  /**
   * Отмечает профиль дерева "3. SELECT PROFILES", подгрузив его страницу. Профиль другого кейса,
   * удалённый со стенда после чтения шары, пропускается; профиль Test Data обязан быть в дереве.
   * @param name Имя профиля.
   */
  async selectTreeProfile(name: string): Promise<void> {
    if (!(await this.loadTreeProfile(name))) {
      if (shareData.caseProfiles.includes(name))
        throw new Error(`Профиля "${name}" нет в дереве "3. SELECT PROFILES"`);
      test.info().annotations.push({
        type: 'cleanup-note',
        description: `Профиль "${name}" другого кейса уже удалён со стенда и не пересоздаётся в шаре.`,
      });
      return;
    }
    const profile = this.getTreeProfile(name);
    await this.scrollToRow(profile);
    // Клик по отмеченному профилю снял бы отметку.
    if (!CHECKED_CLASS.test((await this.getAttribute(profile, 'class')) ?? ''))
      await this.click(profile.locator('app-check-box label').first());
    await this.checkClass(profile, CHECKED_CLASS);
  }

  /**
   * Preconditions и Cleanup: "SHARED BY ME" → "New share" → Email техника B → "Next" → Cal ID →
   * "Next" → профили "Unrated" → "Next" → "Add uses:" 0 → "Share".
   * @param profiles Профили с путями папок; по умолчанию — запомненные профили шары.
   */
  async submitReshareWizard(profiles: SharedProfile[] = this.sharedProfiles): Promise<void> {
    await this.openSharedByMeWithRecord();
    await this.click(this.newShareButton);
    await this.waitFor(this.technicianEmailInput);
    await this.fillTechnicianEmail(shareData.readTechnicianBEmail());
    await this.waitFor(this.nextButton.and(this.page.locator(':not(.disabled)')));
    await this.submitNextStep('GET', newShareData.api.availableCalIds);

    await this.click(this.getCalIdItem(shareData.calId));
    await this.waitFor(this.getCalIdItem(shareData.calId).locator('.wizard-row__checkmark img'));
    await this.submitNextStep('POST', newShareData.api.availableProfiles);
    await this.waitFor(this.globalSpinner, 'hidden');

    // Папки дерева изначально свёрнуты: раскрываются по пути к профилю.
    for (const profile of profiles) {
      for (const folder of profile.folders) await this.expandFolder(folder);
      await this.selectTreeProfile(profile.name);
    }
    await this.submitNextStep('POST', newShareData.api.uses);

    // "Add uses:" остаётся 0 (пустое поле).
    await this.waitFor(this.usesInputs.first());
    const inputs = await this.usesInputs.count();
    for (let index = 0; index < inputs; index += 1)
      await this.checkValue(this.usesInputs.nth(index), /^0?$/);
    const shared = this.trackResponse(
      'POST',
      (url) => url.pathname === newShareData.api.share,
      shareData.operationTimeoutMs,
    );
    await this.click(this.shareButton);
    const response =
      await test.step(`Дождаться создания шары [путь=${newShareData.api.share}]`, () => shared);
    await this.checkEqual(response.ok(), true, 'успешный ответ создания шары');
    const request = (response.request().postDataJSON() ?? {}) as ShareRequest;
    await this.checkDeepEqual(
      request.shareGroups ?? [],
      [{ ecuProfileRateId: shareData.unratedRateId, count: 0 }],
      'группы рейт-тегов запроса создания шары (Unrated, uses 0)',
    );
    await this.waitFor(this.wizard, 'detached');
    await this.waitFor(this.globalSpinner, 'hidden');
  }

  /**
   * Cleanup: если шара удалена и профилей в ней не хватает, пересоздаёт её визардом "NEW SHARE"
   * со всеми профилями, запомненными до удаления, и "Add uses:" 0.
   */
  async restoreRateShare(): Promise<void> {
    if (!this.rateShareDeleted) return;
    // Общая шара должна вернуться, даже если стенд сорвал проход визарда: он повторяется.
    for (let attempt = 1; attempt <= data.restoreAttempts; attempt += 1) {
      if ((await this.findMissingProfiles()).length === 0) return;
      try {
        await this.submitReshareWizard();
        return;
      } catch (error) {
        if (attempt === data.restoreAttempts) throw error;
      }
    }
  }

  /**
   * Сценарий AA-900881-001: "Delete share" рейт-тега "Unrated" → "Delete" → у техника B нет профилей
   * "Unrated" из Test Data и их копий.
   * @param fixtures Фикстуры кейса: экран шары техника A, сессия техника B и ожидаемый результат.
   */
  static async checkRateShareDeleted({
    rateShareDeletePage: page,
    rateShareDeleteRecipient: recipient,
    expectedResult,
  }: RateShareDeleteFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: "Delete share" в записи рейт-тега "Unrated".
    await page.hover(page.rateRow);
    await page.click(page.deleteShareButton);
    await page.checkText(page.confirmModalTitle, shareData.deleteShareModalTitle, expected.modal);

    // Шаг 2: "Delete" в окне "DELETE SHARE".
    const deleted = page.trackResponse(
      'DELETE',
      (url) => url.pathname === shareData.api.deleteShare,
      shareData.operationTimeoutMs,
    );
    page.rateShareDeleted = true;
    await page.click(page.confirmDeleteButton);
    const response =
      await test.step(`Дождаться удаления шары [api=${shareData.api.deleteShare}]`, () => deleted);
    await page.checkEqual(response.ok(), true, 'успешный ответ удаления шары', expected.deleted);
    await page.checkElementCount(page.confirmModal, 0, expected.deleted);
    await page.openCalIdShareScreenAgain();
    await page.checkText(page.rateProfilesText, data.noProfilesText, expected.deleted);
    await page.checkDeepEqual(
      await page.findMissingProfiles(),
      page.readRememberedNames(),
      'профили шары "Unrated" после удаления отсутствуют в окне "My shared ECU profiles"',
      expected.deleted,
    );

    // Шаг 3: корневая папка Cal ID F_SUPERDUTY_1112_67LCA в сессии техника B.
    const publicNames = await recipient.openRootWithAllRows('public');
    for (const name of recipient.revokedNames)
      await recipient.checkElementCount(recipient.getProfileRow(name), 0, expected.revoked);
    await recipient.checkDeepEqual(
      recipient.findRevokedProfiles(publicNames),
      [],
      'профили "Unrated" и копии на вкладке PUBLIC техника B',
      expected.revoked,
    );
    const draftNames = await recipient.openRootWithAllRows('draft');
    for (const name of Object.values(data.copyNames))
      await recipient.checkElementCount(recipient.getProfileRow(name), 0, expected.revoked);
    await recipient.checkDeepEqual(
      recipient.findRevokedProfiles(draftNames),
      [],
      'копии профиля "AAT-REAL ECMTCM public" на вкладке DRAFT техника B',
      expectedResult,
    );
  }
}
