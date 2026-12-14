import { expect, test, type Locator, type Response } from '@playwright/test';
import { CONFIGURATION_CREATION as configurationData } from '../testdata/configurationCreation.js';
import { CONFIGURATION_LIST_SCROLL as data } from '../testdata/configurationListScroll.js';
import { ConfigurationCreationPage } from './ConfigurationCreationPage.w5.js';

type ConfigurationListScrollFixtures = Parameters<
  Parameters<typeof import('../testdata/configurationListScrollFixtures.w5.js').test>[2]
>[0];

/** Ответ списка конфигураций техника. */
type ConfigurationList = { countTotal: number; records: { name: string }[] };

/** Положение прокрутки окна и строки списка, видимые на экране. */
type ScrollState = { y: number; max: number; count: number; visible: string[] };

/**
 * Находит повторяющиеся имена в списке.
 * @param names Имена строк списка.
 * @returns Имена, встретившиеся повторно.
 */
function findDuplicates(names: string[]): string[] {
  return names.filter((name, index) => names.indexOf(name) !== index);
}

/**
 * Дописывает в журнал имена, которых в нём ещё нет, сохраняя порядок их появления.
 * @param journal Имена в порядке первого появления на экране.
 * @param visible Имена строк, видимых сейчас, в порядке появления.
 */
function recordFirstAppearance(journal: string[], visible: string[]): void {
  for (const name of visible) if (!journal.includes(name)) journal.push(name);
}

/** Страница "Configurations" техника: прокрутка длинного списка конфигураций. */
export class ConfigurationListScrollPage extends ConfigurationCreationPage {
  /** Эталонный порядок всего списка на сервере в сортировке страницы. */
  private referenceNames: string[] = [];

  /** Строки, видимые до шага 1. */
  private initialVisibleNames: string[] = [];

  /** Имена в порядке первого появления на экране при прокрутке вниз. */
  private namesShownDown: string[] = [];

  /** Имена в порядке первого появления на экране при прокрутке вверх (снизу вверх). */
  private namesShownUp: string[] = [];

  /** Число записей списка по ответу первой порции. */
  private countTotal = 0;

  /** Порции списка, которые загрузило само приложение: смещение → имена и число записей в ответе. */
  private portions = new Map<number, { names: string[]; countTotal: number }>();

  /** Разбор ответов порций, ещё не завершённый. */
  private pendingPortions: Promise<void>[] = [];

  /** Подписка на ответы порций списка уже подключена. */
  private isPortionLogAttached = false;

  /**
   * Находит строки списка конфигураций.
   * @returns Локатор строк таблицы.
   */
  get configurationRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит имена конфигураций в строках списка.
   * @returns Локатор колонки имени.
   */
  get configurationNames(): Locator {
    return this.configurationRows.locator('.name-cell-title');
  }

  /**
   * Начинает заново журнал порций списка, которые приложение загружает при открытии и прокрутке:
   * из них складывается эталонный порядок списка. Подписка на ответы подключается один раз.
   */
  startPortionLog(): void {
    this.portions = new Map();
    this.pendingPortions = [];
    if (this.isPortionLogAttached) return;
    this.isPortionLogAttached = true;
    this.page.on('response', (response) => {
      const url = new URL(response.url());
      if (response.request().method() !== 'GET' || url.pathname !== data.api.configurations) return;
      if (!response.ok()) return;
      const skip = Number(url.searchParams.get('skip') ?? 0);
      const log = this.portions;
      this.pendingPortions.push(
        response.json().then(
          ({ countTotal, records }: ConfigurationList) => {
            log.set(skip, { names: records.map(({ name }) => name.trim()), countTotal });
          },
          () => undefined,
        ),
      );
    });
  }

  /**
   * Складывает эталонный порядок списка из порций, загруженных приложением, по возрастанию смещения.
   * @returns Имена конфигураций в порядке сервера и признак, что порции согласованы: число записей
   * не менялось, порции стыкуются без разрывов и перекрытий, повторов нет, записей ровно countTotal.
   */
  readLoadedReference(): Promise<{ names: string[]; isConsistent: boolean }> {
    return test.step(`Прочитать эталонный порядок из загруженных порций [записей=${this.countTotal}]`, async () => {
      await Promise.all(this.pendingPortions);
      const entries = [...this.portions.entries()].sort(([a], [b]) => a - b);
      const names: string[] = [];
      let isConsistent = entries.length > 0;
      for (const [skip, portion] of entries) {
        if (skip !== names.length || portion.countTotal !== this.countTotal) isConsistent = false;
        names.push(...portion.names);
      }
      if (names.length !== this.countTotal || findDuplicates(names).length > 0)
        isConsistent = false;
      return { names, isConsistent };
    });
  }

  /**
   * Читает положение прокрутки окна и имена строк, пересекающих видимую область.
   * @returns Состояние прокрутки и видимые строки в порядке списка.
   */
  readScrollState(): Promise<ScrollState> {
    return this.configurationRows.evaluateAll((rows) => {
      const root = document.scrollingElement ?? document.documentElement;
      return {
        y: window.scrollY,
        max: root.scrollHeight - window.innerHeight,
        count: rows.length,
        visible: rows
          .filter((row) => {
            const rect = row.getBoundingClientRect();
            return rect.bottom > 0 && rect.top < window.innerHeight;
          })
          .map((row) => row.querySelector('.name-cell-title')?.textContent?.trim() ?? ''),
      };
    });
  }

  /**
   * Читает имена всех строк, показанных в списке.
   * @returns Имена строк в порядке таблицы.
   */
  async readListedNames(): Promise<string[]> {
    return (await this.configurationNames.allInnerTexts()).map((name) => name.trim());
  }

  /**
   * Прокручивает окно колесом мыши на долю высоты экрана.
   * @param direction 1 — вниз, -1 — вверх.
   */
  async scrollByWheel(direction: 1 | -1): Promise<void> {
    const viewport = this.page.viewportSize() ?? { width: 1280, height: 720 };
    await this.page.mouse.move(viewport.width / 2, viewport.height / 2);
    await this.page.mouse.wheel(0, direction * viewport.height * data.scrollStepRatio);
  }

  /**
   * Ждёт, пока окно сдвинется после шага колеса.
   * @param direction 1 — вниз, -1 — вверх.
   * @param fromY Положение прокрутки до шага.
   */
  async waitForScrollMoved(direction: 1 | -1, fromY: number): Promise<void> {
    const moved = expect.poll(
      async () => direction * ((await this.page.evaluate(() => window.scrollY)) - fromY),
      { timeout: data.scrollSettleTimeoutMs },
    );
    await moved.toBeGreaterThan(0);
  }

  /**
   * Выполняет Preconditions: вход техником A, страница "Configurations", список не помещается
   * на экране; первая и последняя видимые строки записаны, журнал загруженных порций начат.
   */
  override async prepareCase(): Promise<void> {
    const customers = this.trackListResponse(configurationData.api.customers);
    await this.logIn();
    await this.waitForListLoaded(configurationData.api.customers, customers);
    this.startPortionLog();
    const listed = this.trackListResponse(data.api.configurations);
    await this.click(this.configurationsMenuLink);
    await this.recordInitialState(listed);
    await this.checkTitle(this.page, configurationData.pageTitle);
  }

  /**
   * Дожидается первой порции списка, которую запросило приложение, и записывает исходное состояние:
   * число записей и первую и последнюю видимые строки; журналы прокрутки очищаются.
   * @param listed Ожидание ответа первой порции, подписанное до открытия списка.
   */
  async recordInitialState(listed: Promise<Response>): Promise<void> {
    await this.waitForListLoaded(data.api.configurations, listed);
    const { countTotal, records } = (await (await listed).json()) as ConfigurationList;
    this.countTotal = countTotal;
    this.referenceNames = [];
    const firstName = records[0]?.name.trim();
    if (!firstName) throw new Error('Список "Configurations" техника A пуст');
    await this.waitFor(this.configurationNames.first().filter({ hasText: firstName }));
    const state = await this.readScrollState();
    if (state.max <= 0 && state.count >= countTotal)
      throw new Error('Список "Configurations" помещается на экране');
    await test.step(`Запомнить первую и последнюю видимые строки [первая=${state.visible[0]}, последняя=${state.visible.at(-1)}]`, () => {
      this.initialVisibleNames = state.visible;
      this.namesShownDown = [];
      this.namesShownUp = [];
    });
  }

  /**
   * Складывает эталонный порядок из порций, загруженных приложением за шаг 1, и проверяет, что
   * другие прогоны не меняли список во время прокрутки: вставка или удаление сдвигает догружаемые
   * порции и меняет число записей.
   * @returns true, если порции несогласованы — список изменился во время прокрутки.
   */
  async readListChangedByOthers(): Promise<boolean> {
    const ref = await this.readLoadedReference();
    this.referenceNames = ref.names;
    return !ref.isConsistent;
  }

  /**
   * Открывает список заново и записывает исходное состояние повторно.
   * @param attempt Номер повторного открытия.
   */
  async openListAgain(attempt: number): Promise<void> {
    const { pathname, search } = new URL(this.page.url());
    this.startPortionLog();
    const listed = this.trackListResponse(data.api.configurations);
    // Список изменён другим прогоном во время прокрутки.
    await test.step(`Открыть список заново [путь=${pathname}, попытка=${attempt}]`, () =>
      this.openRoute(`${pathname}${search}`));
    await this.recordInitialState(listed);
  }

  /**
   * Шаг 1 на неизменном списке: если за время прокрутки список изменил другой прогон,
   * наблюдение недостоверно — список открывается заново и шаг 1 повторяется.
   */
  async scrollDownOnStableList(): Promise<void> {
    for (let attempt = 1; attempt <= data.maxListAttempts; attempt++) {
      await this.scrollDownToLastRows();
      if (!(await this.readListChangedByOthers())) return;
      await this.openListAgain(attempt);
    }
    throw new Error(`Список менялся другими прогонами во всех ${data.maxListAttempts} попытках`);
  }

  /**
   * Шаг 1: прокручивает список вниз до последней записи и запоминает,
   * в каком порядке записи появлялись на экране.
   */
  async scrollDownToLastRows(): Promise<void> {
    const total = this.countTotal;
    await test.step(`Прокрутить список конфигураций вниз до последних строк [записей=${total}]`, async () => {
      for (let step = 0; step < data.maxScrollSteps; step++) {
        const state = await this.readScrollState();
        recordFirstAppearance(this.namesShownDown, state.visible);
        const atBottom = state.y >= state.max - 1;
        if (atBottom && state.count >= total) return;
        if (atBottom) {
          // Внизу документа следующая порция догружается после очередного шага колеса.
          await expect(async () => {
            await this.scrollByWheel(1);
            await expect(this.configurationRows).not.toHaveCount(state.count, {
              timeout: data.scrollSettleTimeoutMs,
            });
          }).toPass({ timeout: data.loadTimeoutMs });
        } else {
          await this.scrollByWheel(1);
          await this.waitForScrollMoved(1, state.y);
        }
      }
      throw new Error(`Список не прокручен до конца за ${data.maxScrollSteps} шагов`);
    });
  }

  /**
   * Шаг 2: прокручивает список обратно к первым строкам и запоминает,
   * в каком порядке строки появлялись на экране снизу вверх.
   * @returns Строки, видимые после возврата к началу списка.
   */
  async scrollBackToFirstRows(): Promise<string[]> {
    return test.step(`Прокрутить список конфигураций обратно к первым строкам [записей=${this.referenceNames.length}]`, async () => {
      for (let step = 0; step < data.maxScrollSteps; step++) {
        const state = await this.readScrollState();
        recordFirstAppearance(this.namesShownUp, [...state.visible].reverse());
        if (state.y <= 0) return state.visible;
        await this.scrollByWheel(-1);
        await this.waitForScrollMoved(-1, state.y);
      }
      throw new Error(`Список не прокручен к началу за ${data.maxScrollSteps} шагов`);
    });
  }

  /**
   * Сценарий AA-900625-001: прокрутка списка "Configurations" вниз и обратно не теряет,
   * не дублирует и не переставляет записи.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkScrollKeepsOrder({
    configurationListScrollPage: page,
    expectedResult,
  }: ConfigurationListScrollFixtures): Promise<void> {
    // Шаг 1: прокрутить список вниз до последних строк.
    await page.scrollDownOnStableList();
    // Исходный список — порции, которые приложение загрузило при открытии и прокрутке.
    const reference = page.referenceNames;
    // 1.1: все конфигурации ниже исходной видимой области появились на экране в порядке списка.
    await page.checkDeepEqual(
      page.namesShownDown.filter((name) => !page.initialVisibleNames.includes(name)),
      reference.slice(page.initialVisibleNames.length),
      'Строки, появившиеся ниже исходной видимой области',
      data.expected.rowsBelowShown,
    );
    const listedDown = await page.readListedNames();
    // 1.1: записи не дублируются.
    await page.checkDeepEqual(
      findDuplicates(listedDown),
      [],
      'Повторяющиеся строки после прокрутки вниз',
      data.expected.noDuplicatesDown,
    );
    // 1.1: записи не пропадают, порядок строк соответствует исходному списку.
    await page.checkDeepEqual(
      listedDown,
      reference,
      'Строки списка после прокрутки вниз',
      data.expected.noLossDown,
    );
    // 1.1: каждая запись появилась на экране один раз в порядке исходного списка.
    await page.checkDeepEqual(
      page.namesShownDown,
      reference,
      'Порядок появления строк при прокрутке вниз',
      data.expected.orderDown,
    );

    // Шаг 2: прокрутить список обратно к первым строкам.
    const visibleAtTop = await page.scrollBackToFirstRows();
    // 2.1: снова видны те же первые строки, что до шага 1.
    await page.checkDeepEqual(
      visibleAtTop,
      page.initialVisibleNames,
      'Видимые строки после обратной прокрутки',
      data.expected.firstRowsBack,
    );
    // 2.1: при обратной прокрутке строки появлялись в исходном порядке без пропусков.
    await page.checkDeepEqual(
      [...page.namesShownUp].reverse(),
      reference,
      'Порядок появления строк при прокрутке вверх',
      data.expected.orderUp,
    );
    const listedUp = await page.readListedNames();
    // 2.1: после обратной прокрутки в списке нет дублей.
    await page.checkDeepEqual(
      findDuplicates(listedUp),
      [],
      'Повторяющиеся строки после прокрутки вверх',
      data.expected.noDuplicatesUp,
    );
    // 2.1: список после обратной прокрутки совпадает с исходным.
    await page.checkDeepEqual(
      listedUp,
      reference,
      'Строки списка после прокрутки вверх',
      expectedResult,
    );
  }
}
