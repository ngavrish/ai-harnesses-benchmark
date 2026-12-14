import { test, type Locator } from '@playwright/test';
import { expect } from '../uiFixtures.js';
import { ECU_PROFILE_TO_DRAFTS_OPTION as data } from '../testdata/ecuProfileToDraftsOption.js';
import { EcuProfileOemNotEditablePage } from './EcuProfileOemNotEditablePage.w3.js';
import { EcuProfileReplacePage } from './EcuProfileReplacePage.w3.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

type ToDraftsOptionFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileToDraftsOptionFixtures.js').test>[2]
>[0];

type CaseProfile = { name: string; owner: string };

type ProfileDetailsBody = { sharedWithCount?: number; isEditableProprietary?: boolean };

/**
 * Раздел "ECU Profiles": опция "To drafts" в меню 3dot профилей папки Cal ID F_SUPERDUTY_1112_67LCA
 * вкладки PUBLIC и подготовка кейса AA-900300-001 (OEM-профиль создаётся как в AA-900277-001).
 */
export class EcuProfileToDraftsOptionPage extends EcuProfileOemNotEditablePage {
  private readonly caseProfileIds = new Map<string, number>();
  /** Идентификатор своего редактируемого public-профиля, созданного тестом. */
  private editableProfileId: number | undefined;

  /**
   * Возвращает имя OEM-профиля кейса AA-900300-001 с меткой варианта и номером повтора.
   * @returns Имя создаваемого OEM-профиля.
   */
  protected override get oemProfileName(): string {
    return data.oemProfileName;
  }

  /**
   * Находит строку своего нерасшаренного редактируемого public-профиля.
   * @returns Локатор строки "AA-900300 editable", созданной подготовкой.
   */
  get editableRow(): Locator {
    return this.getCaseRow(data.editableProfile.name);
  }

  /**
   * Находит строку своего расшаренного public-профиля.
   * @returns Локатор строки "AAT-REAL ECMTCM 1".
   */
  get sharedRow(): Locator {
    return this.getCaseRow(data.sharedProfile.name);
  }

  /**
   * Находит строку public-профиля техника B.
   * @returns Локатор строки "AAT-REAL B rated".
   */
  get foreignRow(): Locator {
    return this.getCaseRow(data.foreignProfile.name);
  }

  /**
   * Находит открытые дропдауны меню 3dot профилей в строках таблицы папки.
   * @returns Локатор контейнеров дропдаунов.
   */
  get openDropdowns(): Locator {
    return this.page.locator('app-table-body-row app-ecu-profile-context-menu .dropdown-container');
  }

  /**
   * Находит заголовок портала в шапке: клик по нему закрывает дропдаун (Escape не закрывает).
   * @returns Локатор заголовка портала.
   */
  get portalTitle(): Locator {
    return this.page.locator('app-portal-title');
  }

  /**
   * Находит строку профиля кейса по id из ответа API списка папки.
   * @param name Имя ECU-профиля из данных кейса.
   * @returns Локатор строки таблицы.
   */
  getCaseRow(name: string): Locator {
    const id = this.caseProfileIds.get(name);
    if (id === undefined) throw new Error(`Профиль ${name} не найден в списке PUBLIC`);
    return this.getProfileRowById(id);
  }

  /**
   * Находит кнопку с иконкой 3dot в строке профиля.
   * @param row Строка профиля.
   * @returns Локатор кнопки меню.
   */
  getMenuButton(row: Locator): Locator {
    return row.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Находит дропдаун меню 3dot в строке профиля.
   * @param row Строка профиля.
   * @returns Локатор контейнера дропдауна.
   */
  getDropdown(row: Locator): Locator {
    return row.locator('app-ecu-profile-context-menu .dropdown-container');
  }

  /**
   * Находит название компании владельца в столбце "Owner" строки профиля.
   * @param row Строка профиля.
   * @returns Локатор названия компании.
   */
  getOwnerCompany(row: Locator): Locator {
    return row.locator('app-ecu-profile-owner > .overflow-ellipsis');
  }

  /**
   * Проверяет, есть ли опция "To drafts" в дропдауне меню 3dot.
   * @param dropdown Контейнер дропдауна.
   * @param present Должна ли опция отображаться.
   * @param expectedResult Пункт Expected results кейса.
   */
  checkToDraftsItem(dropdown: Locator, present: boolean, expectedResult: string): Promise<void> {
    return this.verify(
      `Проверить опцию в дропдауне [локатор=${dropdown}, опция=${data.toDraftsOption}, отображается=${present}]`,
      async () => {
        // Дропдаун дорисован, когда показан последний пункт меню любого профиля — "Delete".
        const items = dropdown.locator('app-context-menu-item');
        await expect(items.filter({ hasText: data.lastMenuItem })).toBeVisible();
        const titles = await items.evaluateAll((elements) =>
          elements.map((element) => (element as HTMLElement).innerText.trim()),
        );
        if (present) expect(titles, `Пункты дропдауна ${dropdown}`).toContain(data.toDraftsOption);
        else expect(titles, `Пункты дропдауна ${dropdown}`).not.toContain(data.toDraftsOption);
      },
      expectedResult,
    );
  }

  /**
   * Закрывает открытый дропдаун меню 3dot кликом по заголовку портала; без открытого — ничего не делает.
   */
  async closeMenus(): Promise<void> {
    if (!(await this.openDropdowns.count())) return;
    await this.click(this.portalTitle);
    await test.step(`Дождаться закрытия дропдауна [локатор=${this.openDropdowns}]`, async () => {
      await this.openDropdowns.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Читает карточку ECU-профиля через API.
   * @param name Имя профиля кейса.
   * @returns Число получателей шаринга и признак редактируемости.
   */
  async fetchProfileDetails(name: string): Promise<ProfileDetailsBody> {
    const id = this.caseProfileIds.get(name);
    if (id === undefined) throw new Error(`Профиль ${name} не найден в списке PUBLIC`);
    const path = `${data.api.profile}${id}`;
    return test.step(`Прочитать карточку профиля [профиль=${name}, путь=${path}]`, async () => {
      const response = await this.page.request.get(new URL(path, this.page.url()).href, {
        timeout: data.loadTimeoutMs,
      });
      if (!response.ok()) throw new Error(`Данные кейса: ${path} вернул ${response.status()}`);
      return (await response.json()) as ProfileDetailsBody;
    });
  }

  /**
   * Проверяет, что в столбце "Owner" строки профиля указана ожидаемая компания.
   * @param row Строка профиля.
   * @param profile Имя профиля и компания владельца из данных кейса.
   */
  async validateOwner(row: Locator, profile: CaseProfile): Promise<void> {
    await this.waitFor(this.getOwnerCompany(row));
    await test.step(`Проверить владельца профиля кейса [профиль=${profile.name}, владелец=${profile.owner}]`, async () => {
      const owner = ((await this.getOwnerCompany(row).textContent()) ?? '').trim();
      if (owner !== profile.owner)
        throw new Error(
          `Данные кейса: владелец "${profile.name}" — "${owner}", а не "${profile.owner}"`,
        );
    });
  }

  /**
   * Проверяет данные кейса: условия владения, шаринга и редактируемости каждой записи.
   */
  async validateCaseData(): Promise<void> {
    const conditions = data.conditions;
    const editable = await this.fetchProfileDetails(data.editableProfile.name);
    await test.step(`Проверить условия профиля кейса [профиль=${data.editableProfile.name}, sharedWithCount=${conditions.editableSharedWithCount}, isEditableProprietary=${conditions.editableIsEditableProprietary}]`, async () => {
      if (
        editable.sharedWithCount !== conditions.editableSharedWithCount ||
        editable.isEditableProprietary !== conditions.editableIsEditableProprietary
      )
        throw new Error(
          `Данные кейса: "${data.editableProfile.name}" sharedWithCount=${editable.sharedWithCount}, ` +
            `isEditableProprietary=${editable.isEditableProprietary}`,
        );
    });
    const shared = await this.fetchProfileDetails(data.sharedProfile.name);
    await test.step(`Проверить условия профиля кейса [профиль=${data.sharedProfile.name}, sharedWithCount-не-меньше=${conditions.sharedMinSharedWithCount}, isEditableProprietary=${conditions.editableIsEditableProprietary}]`, async () => {
      // Отличается от редактируемого профиля только шарингом.
      if (
        (shared.sharedWithCount ?? 0) < conditions.sharedMinSharedWithCount ||
        shared.isEditableProprietary !== conditions.editableIsEditableProprietary
      )
        throw new Error(
          `Данные кейса: "${data.sharedProfile.name}" sharedWithCount=${shared.sharedWithCount}, ` +
            `isEditableProprietary=${shared.isEditableProprietary}`,
        );
    });
    const foreign = await this.fetchProfileDetails(data.foreignProfile.name);
    await test.step(`Проверить условия профиля кейса [профиль=${data.foreignProfile.name}, isEditableProprietary=${conditions.editableIsEditableProprietary}]`, async () => {
      // Отличается от редактируемого профиля владельцем, а не редактируемостью.
      if (foreign.isEditableProprietary !== conditions.editableIsEditableProprietary)
        throw new Error(
          `Данные кейса: "${data.foreignProfile.name}" isEditableProprietary=${foreign.isEditableProprietary}`,
        );
    });
    await this.validateOwner(this.editableRow, data.editableProfile);
    await this.validateOwner(this.sharedRow, data.sharedProfile);
    await this.validateOwner(this.foreignRow, data.foreignProfile);
    await this.validateOwner(this.oemProfileRow, {
      name: data.oemProfileName,
      owner: data.editableProfile.owner,
    });
    await this.waitFor(this.getOemBadges(this.oemProfileRow, 'notEditable').first());
    await test.step(`Проверить плашку OEM-профиля кейса [профиль=${data.oemProfileName}, плашка=${conditions.oemBadge}]`, async () => {
      const badges = await this.getOemBadges(this.oemProfileRow, 'notEditable').count();
      if (badges !== 1)
        throw new Error(
          `Данные кейса: у "${data.oemProfileName}" плашек ${conditions.oemBadge}: ${badges}`,
        );
    });
  }

  /**
   * Удаляет свой редактируемый профиль, созданный тестом, по id (на PUBLIC или DRAFT после "To drafts").
   */
  async deleteEditableProfiles(): Promise<void> {
    if (this.editableProfileId === undefined) return;
    await this.deleteOwnProfileById(this.page, this.editableProfileId);
    this.editableProfileId = undefined;
  }

  /**
   * Создаёт свой нерасшаренный редактируемый public-профиль: Copy шаблона и Publish в корень Cal ID.
   */
  async createEditableProfile(): Promise<void> {
    const template = findSeededProfile(data.templateProfileName);
    if (!template)
      throw new Error(
        `Данные кейса: нет профиля "${data.templateProfileName}" в PUBLIC ${data.calId}`,
      );
    const creator = new EcuProfileReplacePage(this.page);
    this.editableProfileId = await creator.createPublicProfile(
      template.id,
      data.editableProfile.name,
    );
  }

  /**
   * Выполняет Preconditions: вход техником A, OEM-профиль и свой редактируемый public-профиль кейса,
   * папка Cal ID F_SUPERDUTY_1112_67LCA вкладки PUBLIC со всеми записями, проверка данных, дропдауны закрыты.
   */
  async prepareToDraftsCase(): Promise<void> {
    await this.prepareOemNotEditableCase();
    await this.createEditableProfile();
    await this.openRoute(`/wp/ecuProfile/list/public/${data.calId}`);
    for (const profile of [data.editableProfile, data.sharedProfile, data.foreignProfile]) {
      const id =
        profile.name === data.editableProfile.name
          ? this.editableProfileId
          : findSeededProfile(profile.name)?.id;
      if (id === undefined)
        throw new Error(`Данные кейса: нет профиля "${profile.name}" в PUBLIC ${data.calId}`);
      this.caseProfileIds.set(profile.name, id);
      const row = this.getProfileRowById(id);
      await this.scrollToListRow(row.locator('.profile-name-link'));
      await this.waitFor(row);
    }
    await this.waitFor(this.oemProfileRow);
    await this.validateCaseData();
    await test.step(`Дождаться закрытых дропдаунов [локатор=${this.openDropdowns}]`, async () => {
      await this.openDropdowns.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Сценарий AA-900300-001: ховер по каждой записи кейса показывает кнопку 3dot; в её дропдауне
   * опция "To drafts" есть только у своего нерасшаренного редактируемого public-профиля.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkToDraftsOption({
    toDraftsOptionPage: page,
    expectedResult,
  }: ToDraftsOptionFixtures): Promise<void> {
    // Записи, не отвечающие одному из условий: свой расшаренный, чужой, свой не редактируемый (OEM).
    for (const row of [page.sharedRow, page.foreignRow, page.oemProfileRow]) {
      // Шаг 1: навести курсор на запись.
      await page.hover(row);
      await page.checkVisibility(page.getMenuButton(row), data.expected.menuButton);

      // Шаг 2: нажать кнопку 3dot записи; опции "To drafts" нет.
      await page.click(page.getMenuButton(row));
      await page.checkVisibility(page.getDropdown(row));
      await page.checkToDraftsItem(page.getDropdown(row), false, expectedResult);
      await page.closeMenus();
    }

    // Шаг 1: навести курсор на свой нерасшаренный редактируемый public-профиль.
    await page.hover(page.editableRow);
    await page.checkVisibility(page.getMenuButton(page.editableRow), data.expected.menuButton);

    // Шаг 2: нажать кнопку 3dot; опция "To drafts" есть. Дропдаун закрывает Cleanup фикстуры.
    await page.click(page.getMenuButton(page.editableRow));
    await page.checkVisibility(page.getDropdown(page.editableRow));
    await page.checkToDraftsItem(page.getDropdown(page.editableRow), true, expectedResult);
  }
}
