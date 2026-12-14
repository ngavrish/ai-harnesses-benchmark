import { test, type Locator, type Page } from '@playwright/test';
import { ECU_PROFILE_RESHARE_USES as shareData } from '../testdata/ecuProfileReshareUses.w7.js';
import { ECU_PROFILE_SHARE_DELETE as deleteData } from '../testdata/ecuProfileShareDelete.w7.js';
import { RATE_SHARE_DELETE_REVOKE as data } from '../testdata/rateShareDeleteRevoke.w7.js';
import { expect } from '../uiFixtures.w7-1.js';
import { ProfileUnshareRecipientTechnician } from './ProfileUnshareRecipientTechnician.w7.js';

/** Вкладка раздела "ECU Profiles". */
type FolderKind = 'public' | 'draft';

/** Строки профилей таблицы раздела "ECU Profiles" (с id профиля в test-id). */
const PROFILE_ROWS = 'app-table-body-row[test-id^="ecu_profile_id_"]';

/**
 * Техник B ("AAT-ECU Tech B", {{TECH_B_EMAIL}}) кейса AA-900881-001 в отдельной сессии браузера:
 * копии профиля "AAT-REAL ECMTCM public" и корневая папка Cal ID F_SUPERDUTY_1112_67LCA. Списки
 * читаются с экрана: папка открывается с сортировкой по имени, порции догружаются прокруткой.
 */
export class RateShareDeleteRecipient extends ProfileUnshareRecipientTechnician {
  /** Id копий, созданных этим прогоном: Cleanup удаляет только их. */
  private readonly createdCopyIds = new Set<number>();
  /** Число записей открытой папки из ответа порции, которую запросило приложение. */
  private listTotal: number | undefined;

  /**
   * Связывает техника B с браузерной страницей и именами профиля и копий кейса AA-900881-001.
   * @param page Браузерная страница отдельного контекста браузера.
   */
  constructor(page: Page) {
    super(page, data);
  }

  /**
   * Имена, которые после удаления шары технику B недоступны: профили "Unrated" из Test Data и копии.
   * @returns Имена профилей и копий кейса.
   */
  get revokedNames(): string[] {
    return [...shareData.caseProfiles, ...Object.values(data.copyNames)];
  }

  /**
   * Находит глобальный спиннер загрузки, который стенд показывает поверх окна "PROFILE CREATED".
   * @returns Локатор спиннера.
   */
  get globalSpinner(): Locator {
    return this.page.locator(
      'body > div:not(.g-hidden) > .loading-spinner-container-new:not(.black)',
    );
  }

  /**
   * Находит строку профиля таблицы по его id.
   * @param id Идентификатор профиля.
   * @returns Локатор строки.
   */
  getProfileRowById(id: number): Locator {
    return this.page.locator(`app-table-body-row[test-id="ecu_profile_id_${id}"]`);
  }

  /**
   * Открывает корневую папку Cal ID с сортировкой по имени по убыванию (строки "AAT-REAL …" и
   * копии кейса стоят сразу за папками) и запоминает число её записей из ответа первой порции,
   * которую запросило приложение.
   * @param kind Вкладка раздела "ECU Profiles".
   */
  async openSortedRoot(kind: FolderKind): Promise<void> {
    const path = this.casePaths.buildList(kind);
    const listed = this.trackResponse((response) => {
      const url = new URL(response.url());
      return (
        response.request().method() === 'GET' &&
        url.pathname === path &&
        !url.searchParams.has('folderId')
      );
    });
    await this.openRoute(`${this.casePaths.buildRoot(kind)}${data.sortedRootQuery}`);
    this.listTotal = await test.step(`Дождаться первой порции папки [путь=${path}]`, async () => {
      const response = await listed;
      if (!response.ok()) throw new Error(`Список папки ${kind}: HTTP ${response.status()}`);
      const body = (await response.json()) as { countTotal?: unknown };
      return typeof body.countTotal === 'number' ? body.countTotal : undefined;
    });
    await this.waitFor(this.listSpinner.first(), 'detached');
  }

  /**
   * Догружает порции открытого списка прокруткой, как пользователь, пока не появится строка
   * (если она задана) или пока строк профилей не станет столько, сколько записей в папке, либо
   * пока прокрутка перестанет приносить новые строки.
   * @param target Искомая строка; без неё догружается весь список.
   */
  async loadListRows(target?: Locator): Promise<void> {
    const rows = this.page.locator('app-table-body-row');
    const profiles = this.page.locator(PROFILE_ROWS);
    for (let portion = 0; portion < data.listPortionLimit; portion += 1) {
      if (target && (await target.count()) > 0) return;
      const shown = await rows.count();
      if (shown === 0) return;
      if (this.listTotal !== undefined && (await profiles.count()) >= this.listTotal) return;
      let grown = false;
      for (let attempt = 1; attempt <= data.listScrollAttempts && !grown; attempt += 1) {
        const last = rows.nth(shown - 1);
        await test.step(`Прокрутить список до следующей порции [строк=${shown}, попытка=${attempt}]`, async () => {
          await last.scrollIntoViewIfNeeded();
          const box = await last.boundingBox();
          if (!box) return;
          await this.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await this.page.mouse.wheel(0, data.listWheelPx);
        });
        grown = await expect(rows)
          .not.toHaveCount(shown, { timeout: data.listPortionWaitMs })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) return;
    }
  }

  /**
   * Открывает корневую папку Cal ID сразу у строки: сортировка по имени и догрузка порций.
   * @param kind Вкладка раздела "ECU Profiles".
   * @param row Строка профиля.
   */
  async openRootAtRow(kind: FolderKind, row: Locator): Promise<void> {
    await this.openSortedRoot(kind);
    await this.loadListRows(row);
  }

  /**
   * Открывает корневую папку Cal ID, догружает прокруткой все её порции и читает с экрана имена
   * профилей.
   * @param kind Вкладка раздела "ECU Profiles".
   * @returns Имена профилей папки, показанные на экране.
   */
  async openRootWithAllRows(kind: FolderKind): Promise<string[]> {
    await this.openSortedRoot(kind);
    await this.loadListRows();
    const links = this.page.locator(`${PROFILE_ROWS} .profile-name-link`);
    return test.step(`Прочитать имена профилей папки [вкладка=${kind}, локатор=${links}]`, () =>
      links.evaluateAll((items) => items.map((item) => item.getAttribute('title') ?? '')));
  }

  /**
   * Дожидается копии в корневой папке Cal ID и читает её id из test-id строки.
   * @param kind Вкладка раздела "ECU Profiles".
   * @param name Имя копии.
   * @returns Идентификатор копии.
   */
  override async waitForCopy(kind: FolderKind, name: string): Promise<number> {
    const row = this.getProfileRow(name).first();
    let id: number | undefined;
    await test.step(`Дождаться копии на вкладке [вкладка=${kind}, профиль=${name}]`, () =>
      expect(async () => {
        await this.openRootAtRow(kind, row);
        const testId = (await row.count()) > 0 ? await row.getAttribute('test-id') : null;
        const match = /^ecu_profile_id_(\d+)$/.exec(testId ?? '');
        id = match ? Number(match[1]) : undefined;
        expect(id, `копия "${name}" на вкладке ${kind}`).toBeDefined();
      }).toPass({ timeout: deleteData.copyTimeoutMs, intervals: deleteData.copyPollIntervalsMs }));
    if (id === undefined) throw new Error(`Копия "${name}" не найдена на вкладке ${kind}`);
    return id;
  }

  /**
   * Создаёт копию "AAT-REAL ECMTCM public": меню 3dot строки → "Copy" → имя копии → "Create" → "OK".
   * Стенд после копирования долго держит глобальный спиннер поверх окна "PROFILE CREATED", поэтому
   * "OK" нажимается после его исчезновения. Копия ищется на вкладке DRAFT.
   * @param name Имя копии.
   * @returns Идентификатор копии.
   */
  override async copySharedProfile(name: string): Promise<number> {
    const sharedName = data.sharedProfile.name;
    await this.openRootAtRow('public', this.getProfileRow(sharedName));
    await this.hover(this.getProfileRow(sharedName));
    await this.click(this.getRowMenuButton(sharedName));
    const named = this.trackResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === deleteData.api.copyName,
    );
    await this.click(this.getMenuItem(deleteData.menu.copy));
    await test.step(`Дождаться имени копии [путь=${deleteData.api.copyName}]`, () => named);
    await this.fill(this.copyNameInput, name);
    await this.click(this.openInEditorCheckbox);
    await this.checkAttribute(this.openInEditorIcon, 'class', /^\s*icon\s*$/);
    await this.click(this.copyCreateButton);
    await test.step(`Дождаться окна результата копирования [профиль=${name}]`, () =>
      this.infoModalTitle.first().waitFor({ timeout: deleteData.copyTimeoutMs }));
    await test.step(`Дождаться скрытия спиннера [локатор=${this.globalSpinner}]`, () =>
      this.globalSpinner.first().waitFor({ state: 'hidden', timeout: deleteData.copyTimeoutMs }));
    await this.click(this.infoModalOkButton.first());
    await this.waitFor(this.infoModalTitle.first(), 'detached');
    const id = await this.waitForCopy('draft', name);
    this.createdCopyIds.add(id);
    return id;
  }

  /**
   * Отбирает из имён папки недоступные после удаления шары профили и копии кейса.
   * @param names Имена профилей, прочитанные с экрана.
   * @returns Отсортированные имена найденных профилей кейса.
   */
  findRevokedProfiles(names: string[]): string[] {
    const revoked = this.revokedNames;
    return names.filter((name) => revoked.includes(name)).sort();
  }

  /**
   * Preconditions техника B: public- и draft-копии "AAT-REAL ECMTCM public"; до шага 1 технику B
   * доступны все профили "Unrated" из Test Data и обе копии.
   */
  override async prepareCaseCopies(): Promise<void> {
    const { copyNames } = data;
    const publicCopyId = await this.copySharedProfile(copyNames.public);
    await this.publishDraftCopy(publicCopyId, copyNames.public);
    await this.copySharedProfile(copyNames.draft);
    const publicNames = this.findRevokedProfiles(await this.openRootWithAllRows('public'));
    const draftNames = this.findRevokedProfiles(await this.openRootWithAllRows('draft'));
    await this.checkDeepEqual(
      [...publicNames, ...draftNames].sort(),
      [...this.revokedNames].sort(),
      'профили Test Data и копии кейса у техника B до шага 1',
    );
  }

  /**
   * Удаляет свою копию по id через UI: строка ищется прокруткой на вкладках PUBLIC и DRAFT, затем
   * меню 3dot → "Delete" → "Delete". Если копии нет ни там, ни там, ничего не делает.
   * @param id Идентификатор копии, созданной этим прогоном.
   */
  async deleteOwnCopyById(id: number): Promise<void> {
    const row = this.getProfileRowById(id);
    for (const kind of ['public', 'draft'] as const) {
      await this.openRootAtRow(kind, row);
      if ((await row.count()) === 0) continue;
      await this.hover(row);
      await this.click(row.locator('app-context-menu .dropdown-icon'));
      await this.click(this.getMenuItem(deleteData.menu.delete));
      await this.checkText(
        this.deleteItemModal.locator('app-modal-title'),
        deleteData.deleteItemModalTitle,
      );
      const deleted = this.trackResponse(
        (response) =>
          response.request().method() === 'DELETE' &&
          new URL(response.url()).pathname === deleteData.api.deleteProfile,
      );
      await this.click(
        this.deleteItemModal.locator('app-button').filter({ hasText: /^\s*Delete\s*$/ }),
      );
      const response = await test.step(`Дождаться удаления копии [id=${id}]`, () => deleted);
      if (!response.ok()) throw new Error(`Удаление копии ${id}: HTTP ${response.status()}`);
      await this.waitFor(this.deleteItemModal, 'detached');
      return;
    }
  }

  /**
   * Cleanup техника B: копии, созданные этим прогоном, удаляются по id (после удаления шары их
   * обычно уже нет).
   */
  override async cleanUpCopies(): Promise<void> {
    if (!this.email) return;
    for (const id of this.createdCopyIds) await this.deleteOwnCopyById(id);
  }
}
