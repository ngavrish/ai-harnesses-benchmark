import { expect, test, type Locator, type Page } from '@playwright/test';
import { MANAGE_TIERS_SCREEN as data } from '../testdata/manageTiersScreen.w5.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w5-1.js';

type ManageTiersScreenFixtures = Parameters<
  Parameters<typeof import('../testdata/manageTiersScreenFixtures.w5.js').test>[2]
>[0];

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
export class ManageTiersScreenPage extends EcuProfileBinaryDownloadPage {
  /** Вкладка ECU Editor; открывается пунктом "Open in Editor" меню 3dot профиля. */
  private editor: Page | undefined;

  /**
   * Возвращает вкладку ECU Editor.
   * @returns Браузерная страница редактора.
   */
  get editorPage(): Page {
    if (!this.editor) throw new Error('ECU Editor не открыт');
    return this.editor;
  }

  /**
   * Находит строки таблицы текущей папки раздела ECU Profiles.
   * @returns Локатор строк таблицы.
   */
  get listRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит строки профиля кейса в таблице текущей папки по точному имени.
   * @returns Локатор строк профиля.
   */
  get caseProfileRows(): Locator {
    return this.page.locator(`app-table-body-row[test-id^="${data.profileRowIdPrefix}"]`).filter({
      has: this.page
        .locator('.profile-name-link')
        .filter({ hasText: formatExactText(data.profileName) }),
    });
  }

  /**
   * Находит кнопку 3dot на вкладке INFO профиля.
   * @returns Локатор иконки меню профиля.
   */
  get profileMenuButton(): Locator {
    return this.page.locator('app-ecu-profile-context-menu .dropdown-icon');
  }

  /**
   * Находит пункт открытого контекстного меню.
   * @param text Текст пункта.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит корень дерева мап редактора: признак загруженного ECU Editor.
   * @returns Локатор заголовка корня дерева.
   */
  get editorTreeRoot(): Locator {
    return this.editorPage.locator('.root-catalog .nav-menu-header-container').first();
  }

  /**
   * Находит кнопку с именем профиля в шапке ECU Editor.
   * @returns Локатор кнопки меню профиля.
   */
  get editorMenuButton(): Locator {
    return this.editorPage.locator('.ecu-editor-main-menu .dropdown-toggle');
  }

  /**
   * Находит пункт меню профиля ECU Editor по точному тексту.
   * @param text Текст пункта меню.
   * @returns Локатор пункта меню.
   */
  getEditorMenuOption(text: string): Locator {
    return this.editorPage
      .locator('.ecu-editor-main-menu .dropdown-menu li')
      .filter({ hasText: formatExactText(text) });
  }

  /**
   * Находит пункт "Profile info" меню профиля ECU Editor: признак открытого меню.
   * @returns Локатор пункта меню.
   */
  get profileInfoOption(): Locator {
    return this.getEditorMenuOption(data.menu.profileInfo);
  }

  /**
   * Находит пункт "Manage tiers" меню профиля ECU Editor.
   * @returns Локатор пункта меню.
   */
  get manageTiersOption(): Locator {
    return this.getEditorMenuOption(data.menu.manageTiers);
  }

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
   * Читает id профиля из test-id его строки в таблице.
   * @param row Строка профиля.
   * @returns Идентификатор профиля.
   */
  async readRowProfileId(row: Locator): Promise<number> {
    const testId = await this.getAttribute(row, 'test-id', { required: true });
    const id = Number(testId.slice(data.profileRowIdPrefix.length));
    if (!testId.startsWith(data.profileRowIdPrefix) || !Number.isInteger(id))
      throw new Error(`Строка профиля без id: test-id=${testId}`);
    return id;
  }

  /**
   * Догружает порции таблицы прокруткой колёсиком над последней строкой, как пользователь, пока строка
   * не появится: записи других тестов в папке Cal ID могут вытеснить её из первой порции.
   * @param row Строка таблицы.
   */
  async scrollToListRow(row: Locator): Promise<void> {
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if ((await row.count()) > 0) return;
      const shown = await this.listRows.count();
      if (shown === 0) return;
      let grown = false;
      for (let attempt = 1; attempt <= data.listScrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить таблицу [строк=${shown}, попытка=${attempt}]`, async () => {
          await this.listRows.last().hover();
          await this.page.mouse.wheel(0, data.lazyWheelPx);
        });
        grown = await expect(this.listRows)
          .not.toHaveCount(shown, { timeout: data.listPortionTimeoutMs })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) return;
    }
  }

  /**
   * Открывает папку Cal ID на вкладке PUBLIC с сортировкой по имени по убыванию и догружает порции
   * до строки профиля. Если порция оборвалась и строки нет, папка открывается заново.
   * @param row Строка профиля.
   */
  async openFolderAtRow(row: Locator): Promise<void> {
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      const listed = this.page.waitForResponse(
        (response) => data.listPortionPattern.test(new URL(response.url()).pathname),
        { timeout: data.listResponseTimeoutMs },
      );
      listed.catch(() => undefined);
      await this.openRoute(`${data.routes.publicFolder}${data.routes.folderQuery}`);
      const response =
        await test.step(`Дождаться порции списка [путь=${data.routes.publicFolder}]`, () =>
          listed.catch(() => undefined));
      if (!response?.ok()) continue;
      await this.listRows
        .first()
        .waitFor({ timeout: data.listPortionTimeoutMs })
        .catch(() => undefined);
      await this.scrollToListRow(row.first());
      if ((await row.count()) > 0) return;
    }
  }

  /**
   * Открывает профиль кейса в ECU Editor: строка ищется по имени в папке Cal ID на вкладке PUBLIC,
   * id читается из строки, затем 3dot → "Open in Editor" на вкладке INFO; редактор открывается в новой
   * вкладке браузера.
   */
  async openProfileInEditor(): Promise<void> {
    await this.closeEditorTabs();
    const rows = this.caseProfileRows;
    await this.openFolderAtRow(rows);
    await this.checkElementCount(rows, 1);
    const id = await this.readRowProfileId(rows);
    await this.openRoute(`${data.routes.publicFolder}/profile/${id}/info`);
    await this.waitFor(this.profileMenuButton);
    const opened = this.page.context().waitForEvent('page', { timeout: data.editorTimeoutMs });
    opened.catch(() => undefined);
    await this.click(this.profileMenuButton);
    await this.click(this.getMenuItem(data.options.openInEditor));
    const editor = await test.step(`Дождаться вкладки ECU Editor [id=${id}]`, () => opened);
    this.editor = editor;
    await test.step(`Дождаться адреса ECU Editor [путь=${data.routes.editor + id}]`, () =>
      editor.waitForURL((url) => url.pathname === `${data.routes.editor}${id}`, {
        timeout: data.editorTimeoutMs,
      }));
    await test.step(`Дождаться элемента редактора [локатор=${this.editorTreeRoot}]`, () =>
      this.editorTreeRoot.waitFor({ state: 'visible', timeout: data.editorTimeoutMs }));
    await this.checkUrl(editor, new RegExp(`${data.routes.editor}${id}(?:[/?#]|$)`));
  }

  /**
   * Нажимает кнопку с именем профиля в шапке ECU Editor и дожидается открытого меню.
   */
  async openEditorMenu(): Promise<void> {
    await this.click(this.editorMenuButton);
    await this.waitFor(this.profileInfoOption);
  }

  /**
   * Закрывает все вкладки ECU Editor без сохранения.
   */
  async closeEditorTabs(): Promise<void> {
    const editor = this.editor;
    this.editor = undefined;
    if (editor && !editor.isClosed())
      await test.step(`Закрыть вкладку ECU Editor [путь=${new URL(editor.url()).pathname}]`, () =>
        editor.close());
    for (const tab of this.page.context().pages()) {
      if (tab === this.page || !tab.url().includes(data.routes.editor)) continue;
      await test.step(`Закрыть вкладку ECU Editor [путь=${new URL(tab.url()).pathname}]`, () =>
        tab.close());
    }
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
   * Выполняет Preconditions: вход техником A, стартовая страница "ECU Profiles".
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openRoute(data.routes.ecuProfiles);
    await this.checkUrl(this.page, new RegExp(data.routes.ecuProfiles));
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
    await page.openProfileInEditor();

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
