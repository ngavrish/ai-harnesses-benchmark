import { test, type Locator, type Page } from '@playwright/test';
import { ECU_PROFILE_RESHARE_USES as shareData } from '../testdata/ecuProfileReshareUses.js';
import { ECU_PROFILE_SHARE_DELETE as deleteData } from '../testdata/ecuProfileShareDelete.js';
import { RATE_SHARE_DELETE_REVOKE as data } from '../testdata/rateShareDeleteRevoke.js';
import { ProfileUnshareRecipientTechnician } from './ProfileUnshareRecipientTechnician.js';

/** Вкладка раздела "ECU Profiles". */
type FolderKind = 'public' | 'draft';

/** Ответ списка корневой папки Cal ID: общее число строк и профили. */
type RootList = { countTotal?: number; profiles?: { id: number; name: string }[] };

/**
 * Техник B ("AAT-ECU Tech B", {{TECH_B_EMAIL}}) кейса AA-900881-001 в отдельной сессии браузера:
 * копии профиля "AAT-REAL ECMTCM public" и корневая папка Cal ID F_SUPERDUTY_1112_67LCA.
 */
export class RateShareDeleteRecipient extends ProfileUnshareRecipientTechnician {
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
   * Открывает корневую папку Cal ID и читает её список полностью: стенд отдаёт по 15 строк, поэтому
   * при большем countTotal список перечитывается одним запросом на все строки.
   * @param kind Вкладка раздела "ECU Profiles".
   * @returns Все профили корневой папки Cal ID техника B.
   */
  override async openCaseRoot(kind: FolderKind): Promise<RootList> {
    const body: RootList = await super.openCaseRoot(kind);
    const total = body.countTotal ?? 0;
    if (total <= (body.profiles ?? []).length) return body;
    const path = this.casePaths.buildList(kind);
    return test.step(`Прочитать полный список папки [путь=${path}, строк=${total}]`, async () => {
      const url = new URL(path, this.page.url());
      url.search = new URLSearchParams({
        sortBy: 'name',
        sortDir: 'asc',
        skip: '0',
        take: String(total),
        owner: '3',
        source: '3',
      }).toString();
      const response = await this.page.request.get(url.href);
      if (!response.ok()) throw new Error(`Список папки ${kind}: HTTP ${response.status()}`);
      return (await response.json()) as RootList;
    });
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
   * Создаёт копию "AAT-REAL ECMTCM public": меню 3dot строки → "Copy" → имя копии → "Create" → "OK".
   * Стенд после копирования долго держит глобальный спиннер поверх окна "PROFILE CREATED", поэтому
   * "OK" нажимается после его исчезновения. Копия ищется на вкладке DRAFT.
   * @param name Имя копии.
   * @returns Идентификатор копии.
   */
  override async copySharedProfile(name: string): Promise<number> {
    await this.openCaseRoot('public');
    const sharedName = data.sharedProfile.name;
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
    return this.waitForCopy('draft', name);
  }

  /**
   * Отбирает из списка папки недоступные после удаления шары профили и копии кейса.
   * @param body Ответ списка корневой папки Cal ID.
   * @returns Отсортированные имена найденных профилей кейса.
   */
  findRevokedProfiles(body: RootList): string[] {
    const names = this.revokedNames;
    return (body.profiles ?? [])
      .map((profile) => profile.name)
      .filter((name) => names.includes(name))
      .sort();
  }

  /**
   * Preconditions техника B: public- и draft-копии "AAT-REAL ECMTCM public"; до шага 1 технику B
   * доступны все профили "Unrated" из Test Data и обе копии.
   */
  override async prepareCaseCopies(): Promise<void> {
    await super.prepareCaseCopies();
    const publicNames = this.findRevokedProfiles(await this.openCaseRoot('public'));
    const draftNames = this.findRevokedProfiles(await this.openCaseRoot('draft'));
    await this.checkDeepEqual(
      [...publicNames, ...draftNames].sort(),
      [...this.revokedNames].sort(),
      'профили Test Data и копии кейса у техника B до шага 1',
    );
  }
}
