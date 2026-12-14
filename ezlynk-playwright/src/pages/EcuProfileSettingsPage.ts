import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_SETTINGS as data } from '../testdata/ecuProfileSettings.js';
import { EcuProfileAllMapsPage } from './EcuProfileAllMapsPage.js';

type ProfileSettingsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileSettingsFixtures.js').test>[2]
>[0];

/** Состав ресурсных файлов профиля, сохранённый стендом. */
type ResourceFiles = { includeEcm?: boolean; includeTcm?: boolean };

/** Снимок строки профиля в списке: тексты ячеек без плашек и плашки модулей. */
type RowSnapshot = { cells: string[]; badges: string[] };

/** Снимок дерева мап редактора: корни и id каталога всех узлов. */
type TreeSnapshot = { roots: string[]; nodes: number[] };

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * ECU Editor draft- и public-профиля: меню профиля в шапке, окно "PROFILE SETTINGS", дерево мап
 * и строка профиля в списке DRAFT папки Cal ID; подготовка и уборка кейса AA-900698-001.
 */
export class EcuProfileSettingsPage extends EcuProfileAllMapsPage {
  /** Имя публичного профиля, который ищется в PUBLIC: сначала источник копии, затем профиль шага 8. */
  private settingsLookupName: string = data.sourceProfileName;

  /** Строка draft-профиля в списке DRAFT до изменения настроек (Preconditions). */
  private rowBefore: RowSnapshot | undefined;

  /**
   * Возвращает имя публичного профиля, который ищется и открывается в ECU Editor.
   * @returns Имя профиля.
   */
  protected override get sourceProfileName(): string {
    return this.settingsLookupName;
  }

  /**
   * Возвращает имя draft-профиля кейса с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Возвращает строку draft-профиля, записанную в Preconditions.
   * @returns Снимок строки.
   */
  get initialRow(): RowSnapshot {
    if (!this.rowBefore) throw new Error('Строка draft-профиля не записана');
    return this.rowBefore;
  }

  /**
   * Находит кнопку с именем профиля в шапке ECU Editor.
   * @param name Имя профиля.
   * @returns Локатор кнопки меню профиля.
   */
  getProfileMenuButton(name: string): Locator {
    return this.editorPage.locator(data.menu.toggle).filter({ hasText: formatExactText(name) });
  }

  /**
   * Находит видимый пункт меню профиля по названию.
   * @param name Название пункта.
   * @returns Локатор пункта меню.
   */
  getProfileMenuItem(name: string): Locator {
    return this.editorPage
      .locator(data.menu.items)
      .filter({ hasText: formatExactText(name), visible: true });
  }

  /**
   * Находит окно "PROFILE SETTINGS".
   * @returns Локатор окна.
   */
  get settingsModal(): Locator {
    return this.editorPage.locator(data.settingsModal.host).filter({
      has: this.editorPage.locator('.modal-header h4', {
        hasText: formatExactText(data.settingsModal.title),
      }),
    });
  }

  /**
   * Находит заголовок окна "PROFILE SETTINGS".
   * @returns Локатор заголовка.
   */
  get settingsTitle(): Locator {
    return this.settingsModal.locator('.modal-header h4');
  }

  /**
   * Находит подпись раздела "SELECT RESOURCE FILES" окна настроек.
   * @returns Локатор подписи.
   */
  get resourceFilesLabel(): Locator {
    return this.settingsModal
      .locator('label')
      .filter({ hasText: formatExactText(data.settingsModal.section) });
  }

  /**
   * Находит чекбокс "TCM file" окна настроек.
   * @returns Локатор чекбокса.
   */
  get tcmCheckbox(): Locator {
    return this.settingsModal.locator(data.settingsModal.tcmCheckbox);
  }

  /**
   * Находит чекбокс "ECM file" окна настроек.
   * @returns Локатор чекбокса.
   */
  get ecmCheckbox(): Locator {
    return this.settingsModal.locator(data.settingsModal.ecmCheckbox);
  }

  /**
   * Находит строку draft-профиля кейса в списке профилей.
   * @returns Локатор строки таблицы.
   */
  get draftRow(): Locator {
    return this.getProfileRowById(this.caseCopyId);
  }

  /**
   * Читает состав ресурсных файлов draft-профиля через API стенда.
   * @returns Признаки включения ECM/TCM файлов.
   */
  async readResourceFiles(): Promise<ResourceFiles> {
    const path = `${data.api.profile}${this.caseCopyId}`;
    return test.step(`Прочитать настройки профиля [путь=${path}]`, () =>
      this.page.evaluate(async (url) => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Профиль: HTTP ${response.status}`);
        const body = (await response.json()) as ResourceFiles;
        return { includeEcm: body.includeEcm, includeTcm: body.includeTcm };
      }, path));
  }

  /**
   * Открывает список DRAFT папки Cal ID и записывает строку draft-профиля: тексты ячеек без плашек
   * и плашки модулей.
   * @returns Снимок строки.
   */
  async readDraftRow(): Promise<RowSnapshot> {
    await this.openDraftList();
    const row = this.draftRow;
    await this.scrollToRow(row);
    await this.waitForEditorElement(row.locator('app-badge').first());
    return test.step(`Прочитать строку профиля [id=${this.caseCopyId}]`, async () => {
      const cells = await row.locator('app-table-body-cell').evaluateAll((elements) =>
        elements.map((element) => {
          const copy = element.cloneNode(true) as Element;
          copy.querySelectorAll('app-badge').forEach((badge) => badge.remove());
          return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
        }),
      );
      const badges = (await row.locator('app-badge').allTextContents()).map((text) => text.trim());
      return { cells, badges };
    });
  }

  /**
   * Записывает дерево мап открытого редактора: корни и id каталога всех узлов.
   * @returns Снимок дерева.
   */
  async readMapTree(): Promise<TreeSnapshot> {
    const headers = this.editorPage.locator('.root-catalog .nav-menu-header');
    const roots = await test.step(`Прочитать корни дерева мап [локатор=${headers}]`, async () =>
      (await headers.allTextContents()).map((text) => text.trim()));
    return { roots, nodes: await this.readTreeNodeIds() };
  }

  /**
   * Дожидается, пока дерево мап отрисует не меньше узлов, чем ожидается; если узлов меньше,
   * расхождение покажет сравнение снимков с номером пункта.
   * @param expected Ожидаемое число узлов.
   */
  async waitForTreeNodesQuietly(expected: number): Promise<void> {
    await this.waitForTreeNodes(expected).catch(() => undefined);
  }

  /**
   * Выполняет Preconditions: вход техником A, draft-профиль "AA-900698 draft" (с меткой прогона)
   * c установленным "TCM file", его строка в DRAFT с плашками ECM и TCM, public-профиль
   * "AAT-REAL ECMTCM public", стартовая страница "ECU Profiles".
   */
  override async prepareCase(): Promise<void> {
    this.settingsLookupName = data.sourceProfileName;
    await super.prepareCase();
    await this.checkDeepEqual(
      await this.readResourceFiles(),
      { includeEcm: true, includeTcm: true },
      'ресурсные файлы draft-профиля до изменения',
    );
    this.rowBefore = await this.readDraftRow();
    // Без плашек ECM и TCM сравнение плашек в пункте 7.1 было бы пустым.
    await this.checkDeepEqual(this.rowBefore.badges, data.badgesBefore, 'плашки draft-профиля');
    this.settingsLookupName = data.publicProfileName;
    await this.findCaseProfile();
    await this.openRoute(data.routes.ecuProfiles);
    await this.checkUrl(this.page, new RegExp(data.routes.ecuProfiles));
  }

  /**
   * Нажимает кнопку с именем профиля в шапке и дожидается меню профиля.
   * @param name Имя профиля.
   */
  async openProfileMenu(name: string): Promise<void> {
    await this.click(this.getProfileMenuButton(name));
    await test.step(`Дождаться меню профиля [профиль=${name}]`, () =>
      this.getProfileMenuItem(data.menu.alwaysPresent).waitFor({
        state: 'visible',
        timeout: data.apiTimeoutMs,
      }));
  }

  /**
   * Нажимает "Save" окна "PROFILE SETTINGS" и дожидается ответа стенда и закрытия окна.
   * @returns Признак, что стенд принял настройки.
   */
  async saveProfileSettings(): Promise<boolean> {
    const prefix = `${data.api.profileMaps}${this.caseCopyId}`;
    const saved = this.editorPage.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname.startsWith(prefix) &&
        new URL(response.url()).pathname.endsWith(data.api.settingsSuffix),
      { timeout: data.apiTimeoutMs },
    );
    saved.catch(() => undefined);
    await this.click(
      this.settingsModal
        .locator('.modal-footer button')
        .filter({ hasText: formatExactText(data.settingsModal.saveButton) }),
    );
    const response = await test.step(`Дождаться HTTP-ответа [путь=${prefix}]`, () => saved);
    await test.step(`Дождаться закрытия окна [окно=${data.settingsModal.title}]`, () =>
      this.settingsModal.waitFor({ state: 'detached', timeout: data.apiTimeoutMs }));
    return response.ok();
  }

  /**
   * Сценарий AA-900698-001: "Profile settings" есть в меню draft-профиля ECM+TCM; снятие "TCM file"
   * не меняет мапы и меняет только плашки профиля; у public-профиля опции нет.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkProfileSettings({
    profileSettingsPage: page,
    expectedResult,
  }: ProfileSettingsFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: открыть draft-профиль в ECU Editor; запомнить дерево мап.
    await page.openDraftInEditor();
    await page.checkText(page.editorProfileName, formatExactText(data.copyName));
    const catalog = page.getFullCatalog(await page.readProfileMaps());
    // Пустой каталог сделал бы сравнение деревьев в 6.1 пустым.
    await page.checkMinimum(catalog.length, 1, 'мапы каталога draft-профиля');
    await page.waitForTreeNodes(catalog.length);
    const treeBefore = await page.readMapTree();

    // Шаг 2: нажать кнопку с именем профиля в шапке.
    await page.openProfileMenu(data.copyName);

    // Шаг 3: выбрать "Profile settings"; 3.1 — опция доступна у draft-профиля ECM+TCM.
    const option = page.getProfileMenuItem(data.menu.profileSettings);
    await page.checkVisibility(option, expected.settingsOption);
    await page.checkClass(option, /^(?!.*\b(disabled|ng-hide)\b)/, expected.settingsOption);
    await page.click(option);
    await page.checkText(
      page.settingsTitle,
      formatExactText(data.settingsModal.title),
      expected.settingsOption,
    );
    await page.checkVisibility(page.resourceFilesLabel, expected.settingsOption);

    // Шаг 4: снять чекбокс "TCM file".
    await page.checkCheckbox(page.tcmCheckbox);
    await page.checkCheckbox(page.ecmCheckbox);
    await page.click(page.settingsModal.locator(data.settingsModal.tcmLabel));
    await page.checkCheckbox(page.tcmCheckbox, { not: true });

    // Шаг 5: нажать "Save".
    await page.checkEqual(await page.saveProfileSettings(), true, 'сохранение настроек принято');
    await page.checkDeepEqual(
      await page.readResourceFiles(),
      { includeEcm: true, includeTcm: false },
      'ресурсные файлы draft-профиля после сохранения',
    );

    // Шаг 6: открыть профиль в ECU Editor снова; 6.1 — доступность мап не изменилась.
    await page.closeEditorWithExit();
    await page.openDraftInEditor();
    await page.waitForTreeNodesQuietly(treeBefore.nodes.length);
    const treeAfter = await page.readMapTree();
    await page.checkDeepEqual(
      treeAfter.roots,
      treeBefore.roots,
      'корни дерева мап',
      expected.mapsUnchanged,
    );
    await page.checkDeepEqual(
      treeAfter.nodes,
      treeBefore.nodes,
      'узлы дерева мап',
      expected.mapsUnchanged,
    );

    // Шаг 7: открыть список профилей Cal ID; 7.1 — изменились только плашки.
    const rowAfter = await page.readDraftRow();
    await page.checkDeepEqual(
      rowAfter.cells,
      page.initialRow.cells,
      'ячейки строки профиля без плашек',
      expected.onlyBadges,
    );
    await page.checkDeepEqual(
      rowAfter.badges,
      data.badgesAfter,
      'плашки профиля',
      expected.onlyBadges,
    );

    // Шаг 8: открыть public-профиль в ECU Editor.
    await page.closeEditorWithExit();
    await page.openProfileInEditor();

    // Шаг 9: нажать кнопку с именем профиля в шапке; 9.1 — опции "Profile settings" нет.
    await page.openProfileMenu(data.publicProfileName);
    await page.checkElementCount(
      page.getProfileMenuItem(data.menu.profileSettings),
      0,
      expectedResult,
    );
  }
}
