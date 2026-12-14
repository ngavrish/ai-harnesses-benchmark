import { test, type Locator } from '@playwright/test';
import { expect } from '../uiFixtures.js';
import {
  ECU_PROFILE_INFO_MENU as data,
  type InfoMenuProfile,
} from '../testdata/ecuProfileInfoMenu.js';
import { EcuProfileCopyAvailabilityPage } from './EcuProfileCopyAvailabilityPage.js';

type InfoMenuFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileInfoMenuFixtures.js').test>[2]
>[0];

/**
 * Раздел "ECU Profiles": меню 3dot на вкладке "INFO" профилей "AAT-REAL ECMTCM 1",
 * "AAT-REAL AA-900675 copy" и "AAT-REAL B rated" папки Cal ID F_SUPERDUTY_1112_67LCA повторяет
 * набор опций меню 3dot строки профиля в таблице папки и соблюдает ограничения опций.
 */
export class EcuProfileInfoMenuPage extends EcuProfileCopyAvailabilityPage {
  private readonly infoProfileIds = new Map<string, number>();

  private readonly tableOptions = new Map<string, string[]>();

  /**
   * Находит открытые дропдауны меню 3dot профилей на всей странице: в строках таблицы и на вкладке "INFO".
   * @returns Локатор контейнеров дропдаунов.
   */
  override get openDropdowns(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-container');
  }

  /**
   * Находит кнопку с иконкой 3dot в панели действий вкладки "INFO".
   * @returns Локатор кнопки меню.
   */
  get infoMenuButton(): Locator {
    return this.page.locator(
      'app-panel-action-bar-item app-ecu-profile-context-menu .dropdown-icon',
    );
  }

  /**
   * Находит дропдаун меню 3dot в панели действий вкладки "INFO".
   * @returns Локатор контейнера дропдауна.
   */
  get infoDropdown(): Locator {
    return this.page.locator(
      'app-panel-action-bar-item app-ecu-profile-context-menu .dropdown-container',
    );
  }

  /**
   * Формирует маршрут вкладки "INFO" профиля кейса по id, сохранённому из ответа API списка папки.
   * @param profile Профиль кейса.
   * @returns Путь вкладки "INFO".
   */
  getInfoRoute(profile: InfoMenuProfile): string {
    const id = this.infoProfileIds.get(profile.name);
    if (id === undefined)
      throw new Error(`Профиль ${profile.name} не найден в папке ${data.calId}`);
    return `${data.routes.profileList}/${profile.folder}/${data.calId}/profile/${id}/info`;
  }

  /**
   * Возвращает набор опций меню 3dot профиля, записанный из строки таблицы папки Cal ID.
   * @param profile Профиль кейса.
   * @returns Подписи пунктов дропдауна строки таблицы.
   */
  getTableOptions(profile: InfoMenuProfile): string[] {
    const options = this.tableOptions.get(profile.name);
    if (!options) throw new Error(`Набор опций таблицы для ${profile.name} не записан`);
    return options;
  }

  /**
   * Дожидается последнего пункта "Delete" дропдауна и читает подписи всех его пунктов.
   * @param dropdown Контейнер дропдауна.
   * @returns Подписи пунктов в порядке дропдауна.
   */
  async readMenuItems(dropdown: Locator): Promise<string[]> {
    const items = dropdown.locator('app-context-menu-item');
    // Дропдаун дорисован, когда показан последний пункт меню любого профиля — "Delete".
    await expect(
      items.filter({ hasText: new RegExp(`^\\s*${data.lastMenuItem}\\s*$`) }),
      `Пункт ${data.lastMenuItem} в дропдауне ${dropdown}`,
    ).toBeVisible({ timeout: data.loadTimeoutMs });
    return items.evaluateAll((elements) =>
      elements.map((element) => (element as HTMLElement).innerText.trim()),
    );
  }

  /**
   * Проверяет запись профиля кейса в открытой папке (единственность, владелец, редактируемость),
   * открывает её меню 3dot, запоминает набор опций дропдауна и закрывает его.
   * @param profiles Профили папки из ответа API.
   * @param profile Профиль кейса.
   */
  async recordTableOptions(
    profiles: Array<{ id: number; name: string }>,
    profile: InfoMenuProfile,
  ): Promise<void> {
    await this.saveCaseProfileId(profiles, profile.name, profile.folder.toUpperCase());
    const match = profiles.find((item) => item.name === profile.name);
    if (match) this.infoProfileIds.set(profile.name, match.id);
    const row = this.getCaseRow(profile.name);
    await this.validateOwner(row, profile);
    await this.validateEditable(profile.name);
    await this.hover(row);
    await this.click(this.getMenuButton(row));
    await this.waitFor(this.getDropdown(row));
    const options =
      await test.step(`Запомнить пункты дропдауна строки таблицы [профиль=${profile.name}, локатор=${this.getDropdown(row)}]`, () =>
        this.readMenuItems(this.getDropdown(row)));
    if (!options.length) throw new Error(`Данные кейса: меню 3dot "${profile.name}" пустое`);
    this.tableOptions.set(profile.name, options);
    await this.closeMenus();
  }

  /**
   * Читает карточку профиля кейса через API и проверяет, что профиль расшарен хотя бы минимальному
   * числу получателей: от шаринга зависит отсутствие "To drafts" в матрице опций.
   * @param profile Профиль кейса с сохранённым id.
   */
  async validateShared(profile: InfoMenuProfile): Promise<void> {
    const id = this.infoProfileIds.get(profile.name);
    if (id === undefined)
      throw new Error(`Профиль ${profile.name} не найден в папке ${data.calId}`);
    const path = `${data.api.profile}${id}`;
    const minimum = data.ownPublicMinSharedWithCount;
    await test.step(`Проверить шаринг профиля кейса [профиль=${profile.name}, sharedWithCount-не-меньше=${minimum}]`, async () => {
      const response = await this.page.request.get(new URL(path, this.page.url()).href, {
        timeout: data.loadTimeoutMs,
      });
      if (!response.ok()) throw new Error(`Данные кейса: ${path} вернул ${response.status()}`);
      const body = (await response.json()) as { sharedWithCount?: number };
      if ((body.sharedWithCount ?? 0) < minimum)
        throw new Error(
          `Данные кейса: "${profile.name}" sharedWithCount=${body.sharedWithCount}, нужно не меньше ${minimum}`,
        );
    });
  }

  /**
   * Открывает вкладку "INFO" профиля кейса по маршруту и дожидается кнопки 3dot панели действий.
   * @param profile Профиль кейса.
   */
  async openInfo(profile: InfoMenuProfile): Promise<void> {
    const route = this.getInfoRoute(profile);
    await this.openRoute(route);
    await this.checkUrl(this.page, new RegExp(`${route}(?:[?#].*)?$`));
    await this.waitFor(this.infoMenuButton);
  }

  /**
   * Выполняет Preconditions: вход техником A; в папке Cal ID вкладки PUBLIC записывает наборы опций
   * меню 3dot "AAT-REAL ECMTCM 1" и "AAT-REAL B rated", вкладки DRAFT — "AAT-REAL AA-900675 copy",
   * проверив владельцев, редактируемость и шаринг "AAT-REAL ECMTCM 1"; открывает вкладку "INFO" "AAT-REAL ECMTCM 1".
   */
  async prepareInfoMenuCase(): Promise<void> {
    await this.logIn();
    const { profiles: publicProfiles = [] } = await this.openFolder('public');
    await this.recordTableOptions(publicProfiles, data.ownPublicProfile);
    await this.validateShared(data.ownPublicProfile);
    await this.recordTableOptions(publicProfiles, data.foreignPublicProfile);
    const { profiles: draftProfiles = [] } = await this.openFolder('draft');
    await this.recordTableOptions(draftProfiles, data.draftProfile);
    await this.openInfo(data.ownPublicProfile);
  }

  /**
   * Проверяет, что дропдаун вкладки "INFO" содержит тот же набор опций, что строка профиля в таблице.
   * @param profile Профиль кейса.
   * @param expectedResult Пункт Expected results кейса.
   */
  checkInfoOptions(profile: InfoMenuProfile, expectedResult: string): Promise<void> {
    const tableOptions = this.getTableOptions(profile);
    return this.verify(
      `Проверить набор опций дропдауна INFO [профиль=${profile.name}, ожидается=${tableOptions.join(', ')}]`,
      async () => {
        const titles = await this.readMenuItems(this.infoDropdown);
        expect([...titles].sort(), `Пункты дропдауна INFO профиля ${profile.name}`).toEqual(
          [...tableOptions].sort(),
        );
      },
      expectedResult,
    );
  }

  /**
   * Проверяет наличие и отсутствие каждой опции пункта 2.1 в дропдауне вкладки "INFO" по матрице стенда.
   * @param profile Профиль кейса с ожидаемыми опциями.
   * @param expectedResult Пункт Expected results кейса.
   */
  checkRestrictions(profile: InfoMenuProfile, expectedResult: string): Promise<void> {
    return this.verify(
      `Проверить ограничения опций дропдауна INFO [профиль=${profile.name}, доступны=${profile.options.join(', ')}]`,
      async () => {
        const titles = await this.readMenuItems(this.infoDropdown);
        const actual = Object.fromEntries(
          data.restrictedOptions.map((option) => [option, titles.includes(option)]),
        );
        const expected = Object.fromEntries(
          data.restrictedOptions.map((option) => [option, profile.options.includes(option)]),
        );
        expect(actual, `Опции дропдауна INFO профиля ${profile.name}`).toEqual(expected);
      },
      expectedResult,
    );
  }

  /**
   * Сценарий AA-900332-001: на вкладке "INFO" "AAT-REAL ECMTCM 1" кнопка 3dot открывает дропдаун с
   * набором опций строки таблицы папки Cal ID; то же на вкладках "INFO" "AAT-REAL AA-900675 copy" и
   * "AAT-REAL B rated"; у каждого профиля опции соблюдают ограничения. Действия меню не выполняются;
   * последний дропдаун закрывает Cleanup фикстуры.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkInfoMenu({
    infoMenuPage: page,
    expectedResult,
  }: InfoMenuFixtures): Promise<void> {
    // Шаг 1: нажать кнопку 3dot на вкладке "INFO" "AAT-REAL ECMTCM 1".
    await page.click(page.infoMenuButton);
    await page.checkVisibility(page.infoDropdown, data.expected.infoMenu);
    await page.checkInfoOptions(data.ownPublicProfile, data.expected.infoMenu);
    await page.checkRestrictions(data.ownPublicProfile, expectedResult);
    await page.closeMenus();

    // Шаг 2: повторить на вкладке "INFO" собственного draft-профиля.
    await page.openInfo(data.draftProfile);
    await page.click(page.infoMenuButton);
    await page.checkVisibility(page.infoDropdown, data.expected.infoMenu);
    await page.checkInfoOptions(data.draftProfile, data.expected.infoMenu);
    await page.checkRestrictions(data.draftProfile, expectedResult);
    await page.closeMenus();

    // Шаг 2: повторить на вкладке "INFO" профиля техника B.
    await page.openInfo(data.foreignPublicProfile);
    await page.click(page.infoMenuButton);
    await page.checkVisibility(page.infoDropdown, data.expected.infoMenu);
    await page.checkInfoOptions(data.foreignPublicProfile, data.expected.infoMenu);
    await page.checkRestrictions(data.foreignPublicProfile, expectedResult);
  }
}
