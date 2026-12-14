import { expect, test, type Locator } from '@playwright/test';
import {
  ECU_PROFILE_MAKE_FILTER as data,
  type MakeOption,
} from '../testdata/ecuProfileMakeFilter.js';
import { cleanUpAll } from '../testdata/cleanup.js';
import { ECU_PROFILE_TAB_COUNTERS as tabData } from '../testdata/ecuProfileTabCounters.js';
import { EcuProfileTabCountersPage } from './EcuProfileTabCountersPage.js';

type MakeFilterFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileMakeFilterFixtures.js').test>[2]
>[0];

type ProfileTab = 'public' | 'draft';

/** Запись списка Cal ID из API: Cal ID и марка машины. */
type CalIdRecord = { value: { calId: string; make?: { name?: string } } };

/** Первая порция отфильтрованного списка: число папок вкладки и Cal ID порции. */
type FilteredPortion = { total: number; calIds: string[] };

/** Расхождение Cal ID таблицы с ожидаемым набором. */
type CalIdDiff = { unexpected: string[]; missing: string[] };

/** Раздел "ECU Profiles": фильтр "Vehicle make" над таблицей папок Cal ID вкладок PUBLIC и DRAFT. */
export class EcuProfileMakeFilterPage extends EcuProfileTabCountersPage {
  private makesByTab?: Record<ProfileTab, Map<string, string>>;

  /** Число папок Cal ID вкладки PUBLIC при её открытии в подготовке. */
  publicTotal = 0;

  /** Раздел "ECU Profiles" открыт в подготовке: с этого момента Cleanup снимает фильтр. */
  private ready = false;

  /**
   * Формирует шаблон точной подписи пункта фильтра.
   * @param label Подпись производителя.
   * @returns Регулярное выражение подписи с экранированными спецсимволами.
   */
  static formatLabelPattern(label: string): RegExp {
    return new RegExp(`^\\s*${label.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}\\s*$`);
  }

  /**
   * Находит контрол "Vehicle make" над таблицей Cal ID.
   * @returns Локатор кнопки, открывающей дропдаун фильтра.
   */
  get vehicleMakeControl(): Locator {
    return this.page.locator('app-dropdown-match-filter').filter({ hasText: data.controlText });
  }

  /**
   * Находит дропдаун фильтра "Vehicle make".
   * @returns Локатор контейнера пунктов фильтра.
   */
  get makeDropdown(): Locator {
    return this.page
      .locator('app-dropdown')
      .filter({ has: this.vehicleMakeControl })
      .locator('app-dropdown-items-container.for-filter');
  }

  /**
   * Находит пункт дропдауна "Vehicle make" по подписи производителя.
   * @param option Пункт фильтра.
   * @returns Локатор компонента app-check-box пункта.
   */
  getMakeItem(option: MakeOption): Locator {
    return this.makeDropdown
      .locator('app-check-box')
      .filter({ hasText: EcuProfileMakeFilterPage.formatLabelPattern(option.label) });
  }

  /**
   * Находит чекбокс пункта дропдауна "Vehicle make".
   * @param option Пункт фильтра.
   * @returns Локатор input[type=checkbox] пункта.
   */
  getMakeCheckbox(option: MakeOption): Locator {
    return this.getMakeItem(option).locator('input[type="checkbox"]');
  }

  /**
   * Находит установленные чекбоксы дропдауна "Vehicle make".
   * @returns Локатор пунктов с установленным чекбоксом.
   */
  get checkedMakeItems(): Locator {
    return this.makeDropdown
      .locator('app-check-box')
      .filter({ has: this.page.locator('input[type="checkbox"]:checked') });
  }

  /**
   * Находит пункты дропдауна "Vehicle make" без чекбокса.
   * @returns Локатор пунктов app-check-box, в которых нет input[type=checkbox].
   */
  get itemsWithoutCheckbox(): Locator {
    return this.makeDropdown
      .locator('app-check-box')
      .filter({ hasNot: this.page.locator('input[type="checkbox"]') });
  }

  /**
   * Возвращает марки Cal ID вкладки, прочитанные из полного списка при подготовке.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @returns Отображение Cal ID → марка машины.
   */
  getRecordedMakes(tab: ProfileTab): Map<string, string> {
    if (!this.makesByTab) throw new Error('Марки Cal ID не записаны: подготовка не выполнена');
    return this.makesByTab[tab];
  }

  /**
   * Формирует ожидаемый набор Cal ID выбранных производителей по полному списку вкладки.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param options Выбранные пункты фильтра.
   * @returns Отсортированные Cal ID, чья марка относится к выбранным пунктам.
   */
  listExpectedCalIds(tab: ProfileTab, options: MakeOption[]): string[] {
    const makes = new Set(options.flatMap((option) => option.apiMakes));
    return [...this.getRecordedMakes(tab)]
      .filter(([, make]) => makes.has(make))
      .map(([calId]) => calId)
      .sort();
  }

  /**
   * Сравнивает Cal ID таблицы с ожидаемым набором.
   * @param actual Cal ID строк таблицы.
   * @param expected Ожидаемые Cal ID.
   * @returns Лишние и недостающие Cal ID.
   */
  static compareCalIds(actual: string[], expected: string[]): CalIdDiff {
    const expectedSet = new Set(expected);
    const actualSet = new Set(actual);
    return {
      unexpected: [...actualSet].filter((calId) => !expectedSet.has(calId)).sort(),
      missing: expected.filter((calId) => !actualSet.has(calId)),
    };
  }

  /**
   * Читает полный список Cal ID вкладки без фильтра через API портала.
   * @param tab Вкладка PUBLIC или DRAFT.
   * @returns Отображение Cal ID → марка машины.
   */
  async readAllCalIdMakes(tab: ProfileTab): Promise<Map<string, string>> {
    return test.step(`Прочитать марки всех Cal ID [вкладка=${tab}]`, async () => {
      const makes = new Map<string, string>();
      const baseUrl = this.page.url();
      let total = 1;
      for (let skip = 0; skip < total;) {
        const url = new URL(
          `${tabData.api[tab]}?${data.listQuery}&skip=${skip}&take=${data.apiPageSize}`,
          baseUrl,
        );
        const response = await this.page.request.get(url.href, { timeout: data.loadTimeoutMs });
        if (!response.ok())
          throw new Error(`Список Cal ID вкладки ${tab} не прочитан: ${response.status()}`);
        const body = (await response.json()) as { countTotal: number; records: CalIdRecord[] };
        if (!Number.isInteger(body.countTotal) || !Array.isArray(body.records))
          throw new Error(`Список Cal ID вкладки ${tab}: неожиданный ответ API`);
        total = body.countTotal;
        if (!body.records.length) break;
        skip += body.records.length;
        for (const record of body.records)
          makes.set(record.value.calId, record.value.make?.name ?? '');
      }
      if (makes.size !== total)
        throw new Error(
          `Список Cal ID вкладки ${tab} прочитан не полностью: ${makes.size} из ${total}`,
        );
      return makes;
    });
  }

  /**
   * Подключает ожидание первой порции списка Cal ID вкладки (с включённым производителем, если задан).
   * @param tab Вкладка PUBLIC или DRAFT.
   * @param option Пункт фильтра, который должен быть в запросе; без него подходит любой запрос вкладки.
   * @returns Ожидание первой порции: число папок (countTotal) и Cal ID порции.
   */
  waitForFilteredList(tab: ProfileTab, option?: MakeOption): Promise<FilteredPortion> {
    const pending = this.page
      .waitForResponse(
        (response) => {
          const url = new URL(response.url());
          const skip = url.searchParams.get('skip');
          return (
            response.request().method() === 'GET' &&
            url.pathname.toLowerCase() === tabData.api[tab].toLowerCase() &&
            (skip === null || skip === '0') &&
            (!option || url.searchParams.get(option.param) === 'true')
          );
        },
        { timeout: data.loadTimeoutMs },
      )
      .then(async (response) => {
        if (!response.ok())
          throw new Error(`Список вкладки ${tab} не загрузился: ${response.status()}`);
        const body = (await response.json()) as { countTotal: number; records: CalIdRecord[] };
        if (!Number.isInteger(body.countTotal) || !Array.isArray(body.records))
          throw new Error(`Список вкладки ${tab}: неожиданный ответ API`);
        return {
          total: body.countTotal,
          calIds: body.records.map((record) => record.value.calId),
        };
      });
    pending.catch(() => undefined);
    return pending;
  }

  /**
   * Дожидается, пока таблица перерисуется по новому ответу: строки равны его первой порции.
   * @param portion Первая порция отфильтрованного списка из ответа API.
   */
  async waitForFirstPortion(portion: FilteredPortion): Promise<void> {
    await test.step(`Дождаться первой порции строк [всего=${portion.total}]`, async () => {
      // До перерисовки в таблице остаются строки прежнего списка с тем же числом строк.
      await expect(this.calIdRows.locator('.calid-name')).toHaveText(portion.calIds, {
        timeout: data.loadTimeoutMs,
      });
      await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
    });
  }

  /**
   * Открывает дропдаун "Vehicle make", если он закрыт.
   */
  async openMakeDropdown(): Promise<void> {
    await this.waitFor(this.vehicleMakeControl);
    if (!/\bopen\b/.test((await this.makeDropdown.getAttribute('class')) ?? ''))
      await this.click(this.vehicleMakeControl);
    await expect(this.makeDropdown).toHaveClass(/\bopen\b/, { timeout: data.loadTimeoutMs });
  }

  /**
   * Закрывает дропдаун "Vehicle make", если он открыт.
   */
  async closeMakeDropdown(): Promise<void> {
    if (/\bopen\b/.test((await this.makeDropdown.getAttribute('class')) ?? ''))
      await this.click(this.vehicleMakeControl);
    await expect(this.makeDropdown).not.toHaveClass(/\bopen\b/, { timeout: data.loadTimeoutMs });
  }

  /**
   * Проверяет, открыта ли вкладка (активна её ссылка).
   * @param tab Вкладка PUBLIC или DRAFT.
   * @returns Признак активной вкладки.
   */
  async isTabActive(tab: ProfileTab): Promise<boolean> {
    return /\bactive\b/.test((await this.getTab(tab).getAttribute('class')) ?? '');
  }

  /**
   * Устанавливает чекбокс производителя и дожидается отфильтрованной таблицы.
   * Если чекбокс уже установлен (фильтр общий для вкладок), выбор уже выполнен и клик не нужен.
   * @param tab Открытая вкладка.
   * @param option Устанавливаемый пункт фильтра.
   * @param total Число папок Cal ID текущей таблицы.
   * @returns Число папок Cal ID таблицы после выбора.
   */
  async selectMake(tab: ProfileTab, option: MakeOption, total: number): Promise<number> {
    await this.waitFor(this.getMakeItem(option));
    // Фильтр хранится общим для вкладок: пункт уже выбран, повторный клик снял бы его.
    if (await this.getMakeCheckbox(option).isChecked()) return total;
    const filtered = this.waitForFilteredList(tab, option);
    await this.click(this.getMakeItem(option).locator('label'));
    const portion =
      await test.step(`Дождаться списка Cal ID с фильтром [вкладка=${tab}, производитель=${option.label}]`, () =>
        filtered);
    await this.waitForFirstPortion(portion);
    return portion.total;
  }

  /**
   * Снимает все установленные чекбоксы "Vehicle make" на открытой вкладке и закрывает дропдаун.
   * @param tab Открытая вкладка.
   */
  async clearMakes(tab: ProfileTab): Promise<void> {
    await this.openMakeDropdown();
    await this.waitFor(this.makeDropdown.locator('app-check-box').first());
    for (let checked = await this.checkedMakeItems.count(); checked > 0; checked--) {
      const response = this.page.waitForResponse(
        (candidate) => {
          const url = new URL(candidate.url());
          const skip = url.searchParams.get('skip');
          return (
            candidate.request().method() === 'GET' &&
            url.pathname.toLowerCase() === tabData.api[tab].toLowerCase() &&
            (skip === null || skip === '0')
          );
        },
        { timeout: data.loadTimeoutMs },
      );
      response.catch(() => undefined);
      await this.click(this.checkedMakeItems.first().locator('label'));
      await test.step(`Дождаться списка Cal ID после снятия фильтра [вкладка=${tab}]`, async () => {
        const result = await response;
        if (!result.ok())
          throw new Error(`Список вкладки ${tab} не загрузился: ${result.status()}`);
        await expect(this.checkedMakeItems).toHaveCount(checked - 1, {
          timeout: data.loadTimeoutMs,
        });
        await this.visibleSpinner.waitFor({ state: 'detached', timeout: data.loadTimeoutMs });
      });
    }
    await expect(this.checkedMakeItems).toHaveCount(0, { timeout: data.loadTimeoutMs });
    await this.closeMakeDropdown();
  }

  /**
   * Прокручивает таблицу до конца и сравнивает её Cal ID с ожидаемыми.
   * @param total Число папок Cal ID таблицы из ответа списка.
   * @param expected Ожидаемые Cal ID.
   * @param expectedResult Пункт Expected results кейса.
   */
  async checkOnlyCalIds(total: number, expected: string[], expectedResult: string): Promise<void> {
    await this.scrollToLoadAllRows(total);
    await this.checkElementCount(this.calIdRows, expected.length, expectedResult);
    await this.checkDeepEqual(
      EcuProfileMakeFilterPage.compareCalIds(await this.readCalIds(), expected),
      { unexpected: [], missing: [] },
      'лишние и недостающие Cal ID таблицы',
      expectedResult,
    );
  }

  /**
   * Выполняет Preconditions: вход техником A, стартовая страница "ECU Profiles" (PUBLIC),
   * запись марок всех Cal ID обеих вкладок и проверка данных кейса.
   */
  async prepareCase(): Promise<void> {
    const customersLoaded = this.waitForCustomerList();
    await this.logIn();
    await this.waitForCustomers(customersLoaded);
    this.makesByTab = {
      public: await this.readAllCalIdMakes('public'),
      draft: await this.readAllCalIdMakes('draft'),
    };
    for (const tab of ['public', 'draft'] as const)
      for (const option of [data.firstMake, data.secondMake]) {
        const make = this.makesByTab[tab].get(option.calId);
        if (make === undefined || !option.apiMakes.includes(make))
          throw new Error(
            `Подготовка: на вкладке ${tab} Cal ID ${option.calId} имеет марку "${make}", ожидался пункт "${option.label}"`,
          );
      }
    for (const tab of ['public', 'draft'] as const) {
      const selected = this.listExpectedCalIds(tab, [data.firstMake, data.secondMake]).length;
      // Иначе таблица без фильтра совпала бы с ожидаемой и проверка ничего бы не доказала.
      if (selected >= this.makesByTab[tab].size)
        throw new Error(`Подготовка: на вкладке ${tab} нет Cal ID других производителей`);
    }
    this.publicTotal = await this.openTab(this.getSidebarLink(tabData.routes.public), 'public');
    this.ready = true;
    await this.clearMakes('public');
  }

  /**
   * Открывает вкладку для уборки; клик по уже открытой вкладке список не перезапрашивает.
   * @param tab Вкладка PUBLIC или DRAFT.
   */
  async openTabForCleanup(tab: ProfileTab): Promise<void> {
    if (!(await this.isTabActive(tab))) await this.openTab(this.getTab(tab), tab);
  }

  /**
   * Выполняет Cleanup: снимает чекбоксы "Vehicle make" на вкладках DRAFT и PUBLIC.
   * Без входа и открытого раздела "ECU Profiles" снимать нечего: фильтр хранится в браузере теста.
   */
  async cleanUp(): Promise<void> {
    if (!this.ready) return;
    await cleanUpAll([
      async () => {
        await this.openTabForCleanup('draft');
        await this.clearMakes('draft');
      },
      async () => {
        await this.openTabForCleanup('public');
        await this.clearMakes('public');
      },
    ]);
  }

  /**
   * Сценарий AA-900255-001: фильтр "Vehicle make" на вкладке PUBLIC оставляет папки Cal ID
   * "Ford", затем "Ford" и производителя R672350BCA; на вкладке DRAFT — тех же производителей.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkMakeFilter({
    makeFilterPage: page,
    expectedResult,
  }: MakeFilterFixtures): Promise<void> {
    const first = data.firstMake;
    const both = [data.firstMake, data.secondMake];

    // Шаг 1: контрол "Vehicle make" на вкладке "PUBLIC (N)".
    await page.click(page.vehicleMakeControl);
    await page.checkVisibility(page.makeDropdown, data.expected.dropdownOpened);
    await page.checkClass(page.makeDropdown, /\bopen\b/, data.expected.dropdownOpened);
    await page.checkVisibility(
      both.map((option) => page.getMakeItem(option).locator('label')),
      data.expected.dropdownOpened,
    );
    for (const option of both)
      await page.checkElementCount(page.getMakeCheckbox(option), 1, data.expected.dropdownOpened);
    await page.checkElementCount(page.itemsWithoutCheckbox, 0, data.expected.dropdownOpened);

    // Шаг 2: чекбокс "Ford".
    const firstTotal = await page.selectMake('public', first, page.publicTotal);
    await page.checkOnlyCalIds(
      firstTotal,
      page.listExpectedCalIds('public', [first]),
      data.expected.firstMakeOnly,
    );

    // Шаг 3: чекбокс производителя Cal ID R672350BCA.
    const bothTotal = await page.selectMake('public', data.secondMake, firstTotal);
    await page.checkOnlyCalIds(
      bothTotal,
      page.listExpectedCalIds('public', both),
      data.expected.bothMakesOnly,
    );

    // Шаг 4: вкладка "DRAFT (M)" и тот же выбор производителей.
    // Обе вкладки содержат одни и те же Cal ID: ждём перерисовки таблицы по ответу DRAFT,
    // иначе проверка прошла бы на прежней таблице PUBLIC.
    const draftList = page.waitForFilteredList('draft');
    await page.click(page.getTab('draft'));
    const draftPortion =
      await test.step(`Дождаться списка Cal ID вкладки [вкладка=${tabData.routes.draft}]`, () =>
        draftList);
    await page.waitForFirstPortion(draftPortion);
    let draftTotal = draftPortion.total;
    await page.openMakeDropdown();
    for (const option of both) draftTotal = await page.selectMake('draft', option, draftTotal);
    await page.checkAttribute(
      page.activeTab,
      'href',
      tabData.routes.draft,
      {},
      data.expected.draftBothMakesOnly,
    );
    for (const option of both)
      await page.checkCheckbox(page.getMakeCheckbox(option), {}, data.expected.draftBothMakesOnly);
    await page.checkElementCount(
      page.checkedMakeItems,
      both.length,
      data.expected.draftBothMakesOnly,
    );
    await page.checkOnlyCalIds(draftTotal, page.listExpectedCalIds('draft', both), expectedResult);
  }
}
