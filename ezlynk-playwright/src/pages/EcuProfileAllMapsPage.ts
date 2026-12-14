import { test, type Locator } from '@playwright/test';
import { ECU_PROFILE_ALL_MAPS as data, type SampleMap } from '../testdata/ecuProfileAllMaps.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileMapModesPage } from './EcuProfileMapModesPage.js';

type AllMapsFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileAllMapsFixtures.js').test>[2]
>[0];

/** Группа каталога мап: подгруппы — узлы дерева, группы параметров — строки внутри мапы. */
type CatalogGroup = {
  id: number;
  subGroups?: CatalogGroup[];
  parameterGroups?: Array<{ id: number }>;
};

/** Каталог мап профиля: тиры с id мап и корни каталога модулей. */
type ProfileMapsBody = {
  tiers?: Array<{ name: string; mapCatalogIds: number[] }>;
  ecuProfileMaps?: { ecm?: CatalogGroup | null; tcm?: CatalogGroup | null };
};

/**
 * Формирует регулярное выражение точного совпадения текста элемента с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function formatExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * ECU Editor собственного draft-профиля ECM+TCM: дерево мап обоих модулей и полный каталог мап
 * профиля; подготовка и уборка кейса AA-900683-001.
 */
export class EcuProfileAllMapsPage extends EcuProfileMapModesPage {
  /**
   * Возвращает имя публичного профиля кейса — источника собственного draft-профиля.
   * @returns Имя профиля.
   */
  protected override get sourceProfileName(): string {
    return data.sourceProfileName;
  }

  /**
   * Возвращает имя собственного draft-профиля с меткой прогона.
   * @returns Имя профиля.
   */
  protected override get caseCopyName(): string {
    return data.copyName;
  }

  /**
   * Находит корень дерева мап по заголовку ("ECM MAPS" или "TCM MAPS").
   * @param name Заголовок корня.
   * @returns Локатор корня дерева.
   */
  getMapRoot(name: string): Locator {
    return this.editorPage.locator('.root-catalog').filter({
      has: this.editorPage.locator('.nav-menu-header', { hasText: formatExactText(name) }),
    });
  }

  /**
   * Находит заголовки всех узлов дерева мап (корни, группы и мапы).
   * @returns Локатор заголовков узлов.
   */
  get treeNodeTitles(): Locator {
    return this.editorPage.locator(data.treeNodeTitles);
  }

  /**
   * Раскрывает корень дерева мап, если его группа скрыта: повторный клик свернул бы раскрытый корень.
   * @param name Заголовок корня.
   */
  async expandRootNode(name: string): Promise<void> {
    const root = this.getMapRoot(name);
    const groups = root.locator('[id$="_groups"]').first();
    await test.step(`Открыть узел дерева мап [узел=${name}]`, () =>
      expect(async () => {
        if (!(await groups.isVisible()))
          await root
            .locator('.nav-menu-header-container')
            .first()
            .click({ timeout: data.editorTimeoutMs / 4 });
        await groups.waitFor({ state: 'visible', timeout: data.editorTimeoutMs / 4 });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Выбирает мапу по пути от корня дерева и дожидается её заголовка.
   * @param map Мапа-образец.
   */
  async selectSampleMap(map: SampleMap): Promise<void> {
    await this.expandRootNode(map.root);
    let node = this.getMapRoot(map.root);
    for (const [index, name] of map.path.entries()) {
      node = this.getTreeChild(node, name);
      if (index < map.path.length - 1) await this.expandTreeNode(node, name);
    }
    const name = map.path.at(-1) ?? '';
    const header = this.openedMapName.filter({ hasText: formatExactText(name) });
    const title = node.locator(':scope > .menu-item-name');
    await test.step(`Выбрать мапу в левой секции [мапа=${name}]`, () =>
      expect(async () => {
        if (!(await header.isVisible())) await title.click({ timeout: data.editorTimeoutMs / 4 });
        await header.waitFor({ state: 'visible', timeout: data.editorTimeoutMs / 4 });
      }).toPass({ timeout: data.editorTimeoutMs }));
  }

  /**
   * Читает каталог мап draft-профиля и его тиры через API стенда (запрос требует xsrf-заголовок).
   * @returns Каталог мап профиля.
   */
  async readProfileMaps(): Promise<ProfileMapsBody> {
    const path = `${data.api.profileMaps}${this.caseCopyId}`;
    return test.step(`Прочитать каталог мап профиля [путь=${path}]`, () =>
      this.editorPage.evaluate(async (url) => {
        const token = /(?:^|;\s*)XSRF-TOKEN=([^;]+)/.exec(document.cookie)?.[1] ?? '';
        const response = await fetch(url, {
          headers: { 'x-xsrf-token': decodeURIComponent(token) },
        });
        if (!response.ok) throw new Error(`Каталог мап: HTTP ${response.status}`);
        const body = (await response.json()) as ProfileMapsBody;
        return { tiers: body.tiers, ecuProfileMaps: body.ecuProfileMaps };
      }, path));
  }

  /**
   * Собирает id групп параметров каталога: это строки внутри параметрических мап, а не узлы дерева.
   * @param group Группа каталога.
   * @param ids Накопитель id.
   * @returns Накопитель id.
   */
  collectParameterIds(group: CatalogGroup | null | undefined, ids: Set<number>): Set<number> {
    if (!group) return ids;
    for (const parameter of group.parameterGroups ?? []) ids.add(parameter.id);
    for (const child of group.subGroups ?? []) this.collectParameterIds(child, ids);
    return ids;
  }

  /**
   * Вычисляет полный каталог мап профиля: id мап тира "Full access" без строк параметров.
   * @param body Каталог мап профиля.
   * @returns Отсортированные id узлов, которые должны быть в дереве.
   */
  getFullCatalog(body: ProfileMapsBody): number[] {
    const tier = (body.tiers ?? []).find((item) => item.name === data.fullAccessTier);
    const parameters = new Set<number>();
    this.collectParameterIds(body.ecuProfileMaps?.ecm, parameters);
    this.collectParameterIds(body.ecuProfileMaps?.tcm, parameters);
    return (tier?.mapCatalogIds ?? []).filter((id) => !parameters.has(id)).sort((a, b) => a - b);
  }

  /**
   * Читает id каталога всех узлов дерева мап открытого редактора.
   * @returns Отсортированные id узлов дерева.
   */
  async readTreeNodeIds(): Promise<number[]> {
    const ids = await test.step(`Прочитать узлы дерева мап [локатор=${data.treeNodeTitles}]`, () =>
      this.treeNodeTitles.evaluateAll((elements) => elements.map((element) => element.id)));
    return ids
      .map((id) => /^main_menu_(\d+)_title$/.exec(id)?.[1])
      .filter((id): id is string => id !== undefined)
      .map(Number)
      .sort((a, b) => a - b);
  }

  /**
   * Дожидается, пока дерево мап отрисует столько узлов, сколько мап в каталоге профиля.
   * @param expected Число узлов каталога.
   */
  async waitForTreeNodes(expected: number): Promise<void> {
    await test.step(`Дождаться узлов дерева мап [ожидается=${expected}]`, () =>
      expect
        .poll(async () => (await this.readTreeNodeIds()).length, { timeout: data.editorTimeoutMs })
        .toBeGreaterThanOrEqual(expected));
  }

  /**
   * Открывает мапу-образец из дерева и проверяет, что её значения отображаются (пункт 1.1).
   * @param map Мапа-образец.
   * @param expectedResult Текст пункта ожидаемого результата.
   */
  async checkSampleMapOpens(map: SampleMap, expectedResult: string): Promise<void> {
    const name = map.path.at(-1) ?? '';
    await this.selectSampleMap(map);
    if (map.kind === 'parameter') {
      const rows = this.editorPage.locator('.parameter-table-row');
      await this.waitForEditorElement(rows.first());
      await this.checkMinimum(await rows.count(), 1, `параметры мапы "${name}"`, expectedResult);
      await this.checkVisibility(this.parameterInputs.first(), expectedResult);
      return;
    }
    await this.waitForEditorElement(this.firstDataCell);
    await this.checkMinimum(
      await this.dataCells.count(),
      1,
      `ячейки данных мапы "${name}"`,
      expectedResult,
    );
  }

  /**
   * Сценарий AA-900683-001: в собственном draft-профиле ECU Editor показывает в дереве все мапы
   * профиля, мапы модулей ECM и TCM открываются.
   * @param fixtures Подготовленная страница кейса и текст последнего ожидаемого результата.
   */
  static async checkAllMapsAvailable({
    allMapsPage: page,
    expectedResult,
  }: AllMapsFixtures): Promise<void> {
    const { expected } = data;

    // Шаг 1: открыть собственный профиль в ECU Editor и просмотреть дерево мап.
    await page.openDraftInEditor();
    await page.checkText(page.editorProfileName, formatExactText(data.copyName));
    for (const root of data.mapRoots) await page.expandRootNode(root);

    // 1.1 — доступны все мапы: в дереве есть каждая мапа полного каталога профиля.
    const catalog = page.getFullCatalog(await page.readProfileMaps());
    // Пустой каталог сделал бы сравнение с деревом бессмысленным.
    await page.checkMinimum(catalog.length, 1, `мапы тира "${data.fullAccessTier}"`);
    await page.waitForTreeNodes(catalog.length);
    const tree = await page.readTreeNodeIds();
    const treeIds = new Set(tree);
    const catalogIds = new Set(catalog);
    await page.checkDeepEqual(
      catalog.filter((id) => !treeIds.has(id)),
      [],
      'мапы профиля, отсутствующие в дереве',
      expected.allMaps,
    );
    await page.checkDeepEqual(
      tree.filter((id) => !catalogIds.has(id)),
      [],
      'узлы дерева вне каталога профиля',
      expected.allMaps,
    );
    for (const root of data.mapRoots)
      await page.checkVisibility(page.getMapRoot(root), expected.allMaps);

    // Мапы обоих модулей открываются из дерева.
    for (const map of data.sampleMaps) await page.checkSampleMapOpens(map, expected.allMaps);
    await page.checkEqual(tree.length, catalog.length, 'узлов дерева мап', expectedResult);
  }
}
