import { test, type Locator } from '@playwright/test';
import { expect } from '../uiFixtures.js';
import { ECU_PROFILE_SWITCH_CONFIG_OPTION as data } from '../testdata/ecuProfileSwitchConfigOption.js';
import { EcuProfileCopyAvailabilityPage } from './EcuProfileCopyAvailabilityPage.js';

/** Попытки открыть папку до появления в списке созданного профиля. */
const FOLDER_RELOAD_ATTEMPTS = 3;

type SwitchConfigOptionFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileSwitchConfigOptionFixtures.js').test>[2]
>[0];

/**
 * Раздел "ECU Profiles": опция "Switch configuration" в меню 3dot собственных редактируемых профилей
 * "AAT-REAL ECMTCM 1" (PUBLIC) и "AAT-REAL AA-900675 copy" (DRAFT) папки Cal ID F_SUPERDUTY_1112_67LCA
 * и её отсутствие у OEM-профиля "AA-900308 OEM" и профиля техника B "AAT-REAL B rated"; OEM-профиль
 * создаётся визардом "Add ECU Profile" только с ECM-файлом (из кейса AA-900304-001).
 */
export class EcuProfileSwitchConfigOptionPage extends EcuProfileCopyAvailabilityPage {
  /**
   * Возвращает имя OEM-профиля кейса AA-900308-001 с меткой варианта и номером повтора.
   * @returns Имя создаваемого OEM-профиля.
   */
  protected override get oemProfileName(): string {
    return data.oemProfileName;
  }

  /**
   * Находит строку собственного редактируемого public-профиля кейса в папке Cal ID вкладки PUBLIC.
   * @returns Локатор строки "AAT-REAL ECMTCM 1".
   */
  get ownPublicRow(): Locator {
    return this.getCaseRow(data.ownPublicProfile.name);
  }

  /**
   * Находит строку public-профиля техника B в папке Cal ID вкладки PUBLIC.
   * @returns Локатор строки "AAT-REAL B rated".
   */
  get foreignPublicRow(): Locator {
    return this.getCaseRow(data.foreignPublicProfile.name);
  }

  /**
   * Находит строку собственного draft-профиля кейса в папке Cal ID вкладки DRAFT.
   * @returns Локатор строки "AAT-REAL AA-900675 copy".
   */
  override get draftRow(): Locator {
    return this.getCaseRow(data.draftProfile.name);
  }

  /**
   * Проверяет единственную плашку "NOT EDITABLE" в строке созданного OEM-профиля кейса.
   */
  async validateCaseOemBadge(): Promise<void> {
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
  override async openDraftCalIdFolder(): Promise<void> {
    const { profiles = [] } = await this.openFolder('draft');
    await this.saveCaseProfileId(profiles, data.draftProfile.name, 'DRAFT');
  }

  /**
   * Выполняет Preconditions: вход техником A, уборка остатков, ECM-файл, OEM-профиль кейса, проверка
   * draft-профиля (владелец, редактируемость) в папке Cal ID вкладки DRAFT, затем папка Cal ID вкладки
   * PUBLIC с "AAT-REAL ECMTCM 1" (владелец, редактируемость), "AAT-REAL B rated" (владелец — техник B, редактируемость)
   * и OEM-профилем (владелец, плашка "NOT EDITABLE"); дропдауны закрыты.
   */
  async prepareSwitchConfigOptionCase(): Promise<void> {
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
    await this.saveCaseProfileId(profiles, data.ownPublicProfile.name, 'PUBLIC');
    await this.validateOwner(this.ownPublicRow, data.ownPublicProfile);
    await this.validateEditable(data.ownPublicProfile.name);
    await this.saveCaseProfileId(profiles, data.foreignPublicProfile.name, 'PUBLIC');
    await this.validateOwner(this.foreignPublicRow, data.foreignPublicProfile);
    await this.validateEditable(data.foreignPublicProfile.name);
    await this.waitFor(this.oemProfileRow);
    await this.validateOwner(this.oemProfileRow, {
      name: data.oemProfileName,
      owner: data.oemProfileOwner,
    });
    await this.validateCaseOemBadge();
    await test.step(`Дождаться закрытых дропдаунов [локатор=${this.openDropdowns}]`, async () => {
      await this.openDropdowns.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Проверяет, что после наведения курсора рядом с записью видна кнопка 3dot (пункт 1.1).
   * @param row Строка профиля.
   * @param profileName Имя профиля строки.
   */
  override checkMenuButton(row: Locator, profileName: string): Promise<void> {
    return this.verify(
      `Проверить кнопку 3dot записи [профиль=${profileName}, локатор=${this.getMenuButton(row)}]`,
      async () => {
        await expect(this.getMenuButton(row)).toBeVisible();
      },
      data.expected.menuButton,
    );
  }

  /**
   * Проверяет, есть ли опция "Switch configuration" в дропдауне меню 3dot; отсутствие проверяется
   * только после появления последнего пункта меню "Delete".
   * @param dropdown Контейнер дропдауна.
   * @param profileName Имя профиля, чьё меню открыто.
   * @param present Должна ли опция отображаться.
   * @param expectedResult Пункт Expected results кейса.
   */
  checkSwitchConfigItem(
    dropdown: Locator,
    profileName: string,
    present: boolean,
    expectedResult: string,
  ): Promise<void> {
    return this.verify(
      `Проверить опцию в дропдауне [профиль=${profileName}, опция=${data.switchConfigOption}, отображается=${present}]`,
      async () => {
        // Дропдаун дорисован, когда показан последний пункт меню любого профиля — "Delete".
        const items = dropdown.locator('app-context-menu-item');
        await expect(
          items.filter({ hasText: new RegExp(`^\\s*${data.lastMenuItem}\\s*$`) }),
          `Пункт ${data.lastMenuItem} в дропдауне ${dropdown}`,
        ).toBeVisible();
        if (present) {
          await expect(
            items.filter({ hasText: new RegExp(`^\\s*${data.switchConfigOption}\\s*$`) }),
            `Пункт ${data.switchConfigOption} в дропдауне ${dropdown}`,
          ).toBeVisible();
          return;
        }
        const titles = await items.evaluateAll((elements) =>
          elements.map((element) => (element as HTMLElement).innerText.trim()),
        );
        expect(titles, `Пункты дропдауна профиля ${profileName}`).not.toContain(
          data.switchConfigOption,
        );
      },
      expectedResult,
    );
  }

  /**
   * Сценарий AA-900308-001: ховер по "AAT-REAL ECMTCM 1", "AA-900308 OEM" и "AAT-REAL B rated" на
   * вкладке PUBLIC и по "AAT-REAL AA-900675 copy" на вкладке DRAFT показывает кнопку 3dot; опция
   * "Switch configuration" есть в дропдауне собственных редактируемых профилей и отсутствует у OEM и
   * профиля техника B. Switch configuration не выполняется; дропдаун draft-профиля закрывает Cleanup.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkSwitchConfigOption({
    switchConfigOptionPage: page,
    expectedResult,
  }: SwitchConfigOptionFixtures): Promise<void> {
    const publicProfiles: [Locator, string, boolean][] = [
      [page.ownPublicRow, data.ownPublicProfile.name, true],
      [page.oemProfileRow, data.oemProfileName, false],
      [page.foreignPublicRow, data.foreignPublicProfile.name, false],
    ];
    for (const [row, name, present] of publicProfiles) {
      // Шаг 1: навести курсор на профиль на вкладке PUBLIC.
      await page.hover(row);
      await page.checkMenuButton(row, name);

      // Шаг 2: нажать кнопку 3dot профиля.
      await page.click(page.getMenuButton(row));
      await page.checkVisibility(page.getDropdown(row));
      await page.checkSwitchConfigItem(page.getDropdown(row), name, present, expectedResult);
      await page.closeMenus();
    }

    // Шаг 1: навести курсор на собственный draft-профиль в той же папке Cal ID вкладки DRAFT.
    await page.openDraftCalIdFolder();
    await page.hover(page.draftRow);
    await page.checkMenuButton(page.draftRow, data.draftProfile.name);

    // Шаг 2: нажать кнопку 3dot draft-профиля.
    await page.click(page.getMenuButton(page.draftRow));
    await page.checkVisibility(page.getDropdown(page.draftRow));
    await page.checkSwitchConfigItem(
      page.getDropdown(page.draftRow),
      data.draftProfile.name,
      true,
      expectedResult,
    );
  }
}
