import { test, type Locator } from '@playwright/test';
import { expect } from '../uiFixtures.js';
import { ECU_PROFILE_COPY_AVAILABILITY as data } from '../testdata/ecuProfileCopyAvailability.js';
import { EcuProfileOemNotEditablePage } from './EcuProfileOemNotEditablePage.w3.js';
import { findSeededProfile } from '../testdata/seededProfiles.js';

/** Попытки открыть папку до появления в списке созданного профиля. */
const FOLDER_RELOAD_ATTEMPTS = 3;

type CopyAvailabilityFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCopyAvailabilityFixtures.js').test>[2]
>[0];

type CaseProfile = { name: string; owner: string };

/**
 * Раздел "ECU Profiles": опция "Copy" в меню 3dot редактируемых собственных и расшаренных public-
 * и draft-профилей папки Cal ID F_SUPERDUTY_1112_67LCA и её отсутствие у OEM-профиля; подготовка
 * кейса AA-900304-001 (OEM-профиль создаётся визардом "Add ECU Profile" только с ECM-файлом).
 */
export class EcuProfileCopyAvailabilityPage extends EcuProfileOemNotEditablePage {
  private readonly caseProfileIds = new Map<string, number>();

  /**
   * Возвращает имя OEM-профиля кейса AA-900304-001 с меткой варианта и номером повтора.
   * @returns Имя создаваемого OEM-профиля.
   */
  protected override get oemProfileName(): string {
    return data.oemProfileName;
  }

  /**
   * Находит строку собственного draft-профиля в папке Cal ID вкладки DRAFT.
   * @returns Локатор строки "AAT-REAL AA-900675 copy".
   */
  get draftRow(): Locator {
    return this.getCaseRow(data.draftProfile.name);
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
    if (id === undefined) throw new Error(`Профиль ${name} не найден в папке ${data.calId}`);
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
   * Создаёт public OEM-профиль только с ECM-файлом через "Add ECU Profile" строки Cal ID таблицы
   * PUBLIC и запоминает его id. При одном OEM-файле шага "Create as" нет: "Create" на "4. Add details".
   */
  override async createOemProfile(): Promise<void> {
    await this.openPublicCalIdTable();
    await this.trackMapConfigs();
    await this.click(this.addProfileButton);
    await this.checkText(this.activeTitle, data.stepTitles.review);
    await this.waitForMapConfigs();
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.name);
    await this.fill(this.activeStep.locator('input[formcontrolname="name"]'), this.oemProfileName);
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.upload);
    await this.selectEcmFile();
    await this.click(this.ecmOemYesRadio.locator('label'));
    await this.checkClass(this.ecmOemYesRadio.locator('.dot'), /\bchecked\b/);
    await this.click(this.getActiveButton('Next'));
    await this.checkText(this.activeTitle, data.stepTitles.details);
    const created = this.startSlowResponseWait(
      data.api.createProfile,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === data.api.createProfile,
      data.fileTransferTimeoutMs,
    );
    await this.click(this.getActiveButton('Create'));
    const response = await created();
    await this.checkEqual(response.ok(), true, 'создание OEM-профиля принято стендом');
    const body = (await response.json()) as { id: number; isDraft?: boolean };
    this.oemProfileId = body.id;
    await this.checkEqual(body.isDraft, false, 'OEM-профиль создан public');
    await this.checkUrl(
      this.page,
      new RegExp(`${data.routes.publicFolder}/profile/${this.oemProfileId}/info`),
    );
  }

  /**
   * Запоминает id единственного профиля кейса с заданным именем из ответа API списка папки.
   * @param profiles Профили папки из ответа API.
   * @param name Имя профиля из данных кейса.
   * @param folder Вкладка папки для текста ошибки.
   */
  async saveCaseProfileId(
    profiles: Array<{ id: number; name: string }>,
    name: string,
    folder: string,
  ): Promise<void> {
    const seeded = findSeededProfile(name);
    const matches = seeded ? [seeded] : profiles.filter((item) => item.name === name);
    // Засеянный профиль — самый старый (меньший id): одноимённые профили других прогонов не мешают.
    const [match] = [...matches].sort((a, b) => a.id - b.id);
    if (!match)
      throw new Error(
        `Данные кейса: профилей "${name}" в папке ${folder} ${data.calId}: ${matches.length}`,
      );
    this.caseProfileIds.set(name, match.id);
    const row = this.getProfileRowById(match.id);
    await this.scrollToListRow(row.locator('.profile-name-link'));
    await this.waitFor(row);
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
   * Читает карточку профиля кейса через API и проверяет, что профиль редактируемый.
   * @param name Имя профиля кейса с сохранённым id.
   */
  async validateEditable(name: string): Promise<void> {
    const id = this.caseProfileIds.get(name);
    if (id === undefined) throw new Error(`Профиль ${name} не найден в папке ${data.calId}`);
    const path = `${data.api.profile}${id}`;
    const expected = data.editableIsEditableProprietary;
    await test.step(`Проверить редактируемость профиля кейса [профиль=${name}, isEditableProprietary=${expected}]`, async () => {
      const response = await this.page.request.get(new URL(path, this.page.url()).href, {
        timeout: data.loadTimeoutMs,
      });
      if (!response.ok()) throw new Error(`Данные кейса: ${path} вернул ${response.status()}`);
      const body = (await response.json()) as { isEditableProprietary?: boolean };
      if (body.isEditableProprietary !== expected)
        throw new Error(
          `Данные кейса: "${name}" isEditableProprietary=${body.isEditableProprietary}`,
        );
    });
  }

  /**
   * Проверяет плашку "NOT EDITABLE" в строке созданного OEM-профиля.
   */
  async validateOemBadge(): Promise<void> {
    await this.waitFor(this.getOemBadges(this.oemProfileRow, 'notEditable').first());
    await test.step(`Проверить плашку OEM-профиля кейса [профиль=${data.oemProfileName}, плашка=${data.oemBadge}]`, async () => {
      const badges = await this.getOemBadges(this.oemProfileRow, 'notEditable').count();
      if (badges !== 1)
        throw new Error(
          `Данные кейса: у "${data.oemProfileName}" плашек ${data.oemBadge}: ${badges}`,
        );
    });
  }

  /**
   * Открывает папку Cal ID вкладки DRAFT и дожидается строки собственного draft-профиля кейса.
   */
  async openDraftCalIdFolder(): Promise<void> {
    const { profiles = [] } = await this.openFolder('draft');
    await this.saveCaseProfileId(profiles, data.draftProfile.name, 'DRAFT');
  }

  /**
   * Выполняет Preconditions: вход техником A, уборка остатков, ECM-файл, OEM-профиль кейса, проверка
   * draft-профиля в папке Cal ID вкладки DRAFT, затем папка Cal ID вкладки PUBLIC со всеми записями
   * кейса, владельцами, редактируемостью и плашкой OEM; дропдауны закрыты.
   */
  async prepareCopyAvailabilityCase(): Promise<void> {
    await this.logIn();
    await this.deleteOemProfiles();
    await this.saveEcmFile();
    await this.createOemProfile();
    await this.openDraftCalIdFolder();
    await this.validateOwner(this.draftRow, data.draftProfile);
    await this.validateEditable(data.draftProfile.name);
    // Порции грузятся по skip: профиль, вставленный параллельным тестом, сдвигает список, и одна
    // строка может выпасть между порциями — папка открывается заново.
    let profiles: { id: number; name: string }[] = [];
    for (let attempt = 1; attempt <= FOLDER_RELOAD_ATTEMPTS; attempt += 1) {
      profiles = (await this.openFolder('public')).profiles ?? [];
      if (profiles.some((profile) => profile.id === this.oemProfileId)) break;
    }
    await this.checkContains(
      profiles.map((profile) => profile.id),
      this.oemProfileId,
      'созданный OEM-профиль в списке корневой папки PUBLIC',
    );
    for (const profile of data.publicProfiles) {
      await this.saveCaseProfileId(profiles, profile.name, 'PUBLIC');
      await this.validateOwner(this.getCaseRow(profile.name), profile);
      await this.validateEditable(profile.name);
    }
    await this.waitFor(this.oemProfileRow);
    await this.validateOwner(this.oemProfileRow, {
      name: data.oemProfileName,
      owner: data.oemProfileOwner,
    });
    await this.validateOemBadge();
    await test.step(`Дождаться закрытых дропдаунов [локатор=${this.openDropdowns}]`, async () => {
      await this.openDropdowns.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Проверяет, что после наведения курсора рядом с записью видна кнопка 3dot.
   * @param row Строка профиля.
   * @param profileName Имя профиля строки.
   */
  checkMenuButton(row: Locator, profileName: string): Promise<void> {
    return this.verify(
      `Проверить кнопку 3dot записи [профиль=${profileName}, локатор=${this.getMenuButton(row)}]`,
      async () => {
        await expect(this.getMenuButton(row)).toBeVisible();
      },
      data.expected.menuButton,
    );
  }

  /**
   * Проверяет, есть ли опция "Copy" в дропдауне меню 3dot; отсутствие проверяется только
   * после появления последнего пункта меню "Delete".
   * @param dropdown Контейнер дропдауна.
   * @param profileName Имя профиля, чьё меню открыто.
   * @param present Должна ли опция отображаться.
   * @param expectedResult Пункт Expected results кейса.
   */
  checkCopyItem(
    dropdown: Locator,
    profileName: string,
    present: boolean,
    expectedResult: string,
  ): Promise<void> {
    return this.verify(
      `Проверить опцию в дропдауне [профиль=${profileName}, опция=${data.copyOption}, отображается=${present}]`,
      async () => {
        // Дропдаун дорисован, когда показан последний пункт меню любого профиля — "Delete".
        const items = dropdown.locator('app-context-menu-item');
        await expect(
          items.filter({ hasText: new RegExp(`^\\s*${data.lastMenuItem}\\s*$`) }),
          `Пункт ${data.lastMenuItem} в дропдауне ${dropdown}`,
        ).toBeVisible();
        const titles = await items.evaluateAll((elements) =>
          elements.map((element) => (element as HTMLElement).innerText.trim()),
        );
        if (present)
          expect(titles, `Пункты дропдауна профиля ${profileName}`).toContain(data.copyOption);
        else
          expect(titles, `Пункты дропдауна профиля ${profileName}`).not.toContain(data.copyOption);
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
   * Сценарий AA-900304-001: ховер по "AAT-REAL ECMTCM 1", "AAT-REAL B rated" и OEM-профилю на вкладке
   * PUBLIC и по "AAT-REAL AA-900675 copy" на вкладке DRAFT показывает кнопку 3dot; опция "Copy" есть
   * в дропдауне редактируемых профилей и отсутствует у OEM. Copy не выполняется; дропдаун
   * draft-профиля закрывает Cleanup фикстуры.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCopyOption({
    copyAvailabilityPage: page,
    expectedResult,
  }: CopyAvailabilityFixtures): Promise<void> {
    const publicProfiles: [Locator, string, boolean][] = [
      ...data.publicProfiles.map((profile): [Locator, string, boolean] => [
        page.getCaseRow(profile.name),
        profile.name,
        true,
      ]),
      [page.oemProfileRow, data.oemProfileName, false],
    ];
    for (const [row, name, present] of publicProfiles) {
      // Шаг 1: навести курсор на профиль на вкладке PUBLIC.
      await page.hover(row);
      await page.checkMenuButton(row, name);

      // Шаг 2: нажать кнопку 3dot профиля.
      await page.click(page.getMenuButton(row));
      await page.checkVisibility(page.getDropdown(row));
      await page.checkCopyItem(page.getDropdown(row), name, present, expectedResult);
      await page.closeMenus();
    }

    // Шаг 1: навести курсор на собственный draft-профиль в той же папке Cal ID вкладки DRAFT.
    await page.openDraftCalIdFolder();
    await page.hover(page.draftRow);
    await page.checkMenuButton(page.draftRow, data.draftProfile.name);

    // Шаг 2: нажать кнопку 3dot draft-профиля.
    await page.click(page.getMenuButton(page.draftRow));
    await page.checkVisibility(page.getDropdown(page.draftRow));
    await page.checkCopyItem(
      page.getDropdown(page.draftRow),
      data.draftProfile.name,
      true,
      expectedResult,
    );
  }
}
