import { expect, test, type Locator } from '@playwright/test';
import { ECU_PROFILE_MANAGE_TIERS_ACCESS as accessData } from '../testdata/ecuProfileManageTiersAccess.js';
import { MANAGE_TIERS_SCREEN as data } from '../testdata/manageTiersScreen.js';
import { EcuProfileManageTiersAccessPage } from './EcuProfileManageTiersAccessPage.js';

type ManageTiersScreenFixtures = Parameters<
  Parameters<typeof import('../testdata/manageTiersScreenFixtures.js').test>[2]
>[0];

type ProfileListBody = { profiles?: Array<{ id: number; name: string }> };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Экран "Manage tiers" ECU Editor собственного профиля техника A. Общий профиль стенда только
 * просматривается: "+", чекбоксы мап и пункты меню 3dot не нажимаются.
 */
export class ManageTiersScreenPage extends EcuProfileManageTiersAccessPage {
  /** Идентификатор профиля кейса, найденный по имени в Preconditions. */
  private caseProfileId: number | undefined;

  /**
   * Находит заголовок экрана "Manage tiers for <имя профиля>".
   * @returns Локатор заголовка экрана.
   */
  get screenTitle(): Locator {
    return this.editorPage.locator('.manage-tiers-menu-title');
  }

  /**
   * Находит кнопку "+" создания тира.
   * @returns Локатор кнопки создания тира.
   */
  get addTierButton(): Locator {
    return this.editorPage.locator('.tier-add-plug.tier-add');
  }

  /**
   * Находит заголовок корня дерева мап "ECM MAPS" на экране "Manage tiers".
   * @returns Локатор заголовка корня дерева мап.
   */
  get mapsRootHeader(): Locator {
    return this.editorPage
      .locator('[id^="tiers_menu_"][id$="_title"] .nav-menu-header')
      .filter({ hasText: formatExactText(data.mapsRoot) });
  }

  /**
   * Находит столбцы тиров по умолчанию (заголовок с признаком тира по умолчанию).
   * @returns Локатор столбцов тиров по умолчанию.
   */
  get defaultTierColumns(): Locator {
    return this.editorPage
      .locator('.tier-tree')
      .filter({ has: this.editorPage.locator('.tier-default-title') });
  }

  /**
   * Находит столбец тира по точному имени.
   * @param name Имя тира.
   * @returns Локатор столбца тира.
   */
  getTierColumn(name: string): Locator {
    return this.editorPage.locator('.tier-tree').filter({
      has: this.editorPage.locator('.tier-menu-name').filter({ hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит имя тира в заголовке его столбца.
   * @param name Имя тира.
   * @returns Локатор имени тира.
   */
  getTierName(name: string): Locator {
    return this.getTierColumn(name)
      .locator('.tier-menu-name')
      .filter({ hasText: formatExactText(name) });
  }

  /**
   * Находит кнопку 3dot тира (появляется при наведении на заголовок столбца).
   * @param name Имя тира.
   * @returns Локатор кнопки меню тира.
   */
  getTierMenuButton(name: string): Locator {
    return this.getTierColumn(name).locator('a.more-dropdown');
  }

  /**
   * Находит пункт меню 3dot тира по точному тексту.
   * @param name Имя тира.
   * @param option Текст пункта меню.
   * @returns Локатор пункта меню тира.
   */
  getTierMenuOption(name: string, option: string): Locator {
    return this.getTierColumn(name)
      .locator('.dropdown-menu li span')
      .filter({ hasText: formatExactText(option) });
  }

  /**
   * Находит первый чекбокс мапы в столбце тира.
   * @param name Имя тира.
   * @returns Локатор чекбокса мапы.
   */
  getTierMapCheckbox(name: string): Locator {
    return this.getTierColumn(name).locator('input[type="checkbox"]').first();
  }

  /**
   * Возвращает идентификатор профиля кейса, найденный в Preconditions.
   * @returns Идентификатор профиля.
   */
  override getProfileId(): number {
    if (this.caseProfileId === undefined)
      throw new Error(`Идентификатор профиля ${data.profileName} не найден в Preconditions`);
    return this.caseProfileId;
  }

  /**
   * Находит идентификатор профиля кейса по точному имени в корне Cal ID вкладки PUBLIC.
   */
  async resolveCaseProfileId(): Promise<void> {
    const path = accessData.api.publicList;
    const body = await test.step(`Прочитать список профилей [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Список профилей: HTTP ${response.status}`);
        return (await response.json()) as ProfileListBody;
      }, path));
    const matches = (body.profiles ?? []).filter((profile) => profile.name === data.profileName);
    const [match] = matches;
    if (matches.length !== 1 || !match)
      throw new Error(
        `В PUBLIC ${accessData.calId} ожидается ровно один профиль "${data.profileName}", найдено ${matches.length}`,
      );
    this.caseProfileId = match.id;
  }

  /**
   * Выбирает "Manage tiers" в меню профиля и дожидается столбцов тиров.
   */
  async openManageTiers(): Promise<void> {
    await this.click(this.manageTiersOption);
    await test.step(`Дождаться экрана тиров [заголовок=${data.screenTitle}]`, () =>
      this.getTierName(data.inspectedTier).waitFor({
        state: 'visible',
        timeout: data.screenTimeoutMs,
      }));
  }

  /**
   * Раскрывает корень дерева мап "ECM MAPS", чтобы в столбцах тиров показались чекбоксы мап;
   * заголовок нажимается только пока чекбоксы скрыты, чтобы не свернуть дерево повторно.
   */
  async expandMapsTree(): Promise<void> {
    const checkbox = this.getTierMapCheckbox(data.inspectedTier);
    await test.step(`Выполнить раскрытие дерева мап [корень=${data.mapsRoot}]`, () =>
      expect(async () => {
        if (!(await checkbox.isVisible())) await this.mapsRootHeader.click();
        await checkbox.waitFor({ state: 'visible', timeout: 10000 });
      }).toPass({ timeout: data.screenTimeoutMs }));
  }

  /**
   * Открывает меню 3dot тира наведением на заголовок столбца и нажатием кнопки меню.
   * @param name Имя тира.
   */
  async openTierMenu(name: string): Promise<void> {
    await this.hover(this.getTierColumn(name).locator('.tier-menu-header-container'));
    await this.click(this.getTierMenuButton(name));
    await this.waitFor(this.getTierMenuOption(name, data.tierMenuOptions[0] ?? ''));
  }

  /**
   * Выполняет Preconditions: вход техником A, поиск профиля кейса, стартовая страница "ECU Profiles".
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.resolveCaseProfileId();
    await this.openRoute(accessData.routes.ecuProfiles);
    await this.checkUrl(this.page, new RegExp(accessData.routes.ecuProfiles));
  }

  /**
   * Сценарий AA-900696-001: экран "Manage tiers" с тирами по умолчанию, кастомными тирами и действиями.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkManageTiersScreen({
    manageTiersScreenPage: page,
    expectedResult,
  }: ManageTiersScreenFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: открыть собственный профиль в ECU Editor.
    await page.openProfileInEditor(data.profileName);

    // Шаг 2: кнопка с именем профиля в шапке ECU Editor.
    await page.openEditorMenu();
    await page.checkVisibility(page.manageTiersOption, expected.menuHasManageTiers);

    // Шаг 3: "Manage tiers"; тиры ищутся по имени — чужие тиры других прогонов не влияют.
    await page.openManageTiers();
    await page.checkVisibility(
      [...data.defaultTiers, ...data.customTiers].map((name) => page.getTierName(name)),
      expected.tiersShown,
    );
    await page.checkElementCount(page.defaultTierColumns, data.defaultTiers.length);
    await page.checkElementCount(
      page.defaultTierColumns.locator('a.more-dropdown'),
      0,
      expected.defaultTiersNoMenu,
    );
    await page.expandMapsTree();
    for (const name of data.defaultTiers)
      await page.checkEditable(
        page.getTierMapCheckbox(name),
        { not: true },
        `${expected.defaultTiersCheckboxesDisabled} [тир=${name}]`,
      );

    // Шаг 4: действия с тирами (без нажатия — общий профиль не изменяется).
    await page.checkVisibility(page.addTierButton, expected.addTier);
    await page.openTierMenu(data.inspectedTier);
    await page.checkVisibility(
      data.tierMenuOptions.map((option) => page.getTierMenuOption(data.inspectedTier, option)),
      expected.tierMenu,
    );
    await page.checkEditable(page.getTierMapCheckbox(data.inspectedTier), {}, expectedResult);
  }
}
