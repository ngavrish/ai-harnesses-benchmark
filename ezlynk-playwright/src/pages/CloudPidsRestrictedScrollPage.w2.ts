import { test, type Page, type Response } from '@playwright/test';
import { z } from 'zod';
import { CLOUD_PIDS_RESTRICTED_SCROLL as data } from '../testdata/cloudPidsRestrictedScroll.w2.js';
import { CLOUD_PIDS_RESTRICTED_SEARCH as restricted } from '../testdata/cloudPidsRestrictedSearch.w2.js';
import { expect } from '../ui/failureEvidence.js';
import { CloudPidsRestrictedTabPage } from './CloudPidsRestrictedTabPage.js';

type CloudPidsRestrictedScrollFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedScrollFixtures.w2.js').test>[2]
>[0];

/** Ответ списка restricted-конфигураций, который получило приложение. */
const LIST_SCHEMA = z.object({
  countTotal: z.number().int().optional(),
  records: z.array(
    z.object({
      id: z.number().int(),
      version: z.number().int(),
      name: z.string(),
      inProcessing: z.boolean().nullable().optional(),
    }),
  ),
});

/** Restricted-конфигурация из ответа приложению. */
type RestrictedRecord = z.infer<typeof LIST_SCHEMA>['records'][number];

/** Порции списка, которые приложение получило с момента открытия вкладки. */
type ListResponses = {
  /** Всего записей по счётчику ответа (undefined — счётчик не пришёл). */
  total?: number;
  /** Ключи "версия|имя" записей порций по возрастанию skip. */
  reference: string[];
  /** Порции: skip и число записей. */
  portions: { skip: number; count: number }[];
};

/** Снимок списка в окне браузера. */
type ListSnapshot = {
  /** Ключи "версия|имя" всех строк в DOM по порядку. */
  rendered: string[];
  /** Ключи строк, попадающих в окно, по порядку. */
  visible: string[];
  /** Окно прокручено до конца страницы. */
  atBottom: boolean;
  /** Положение прокрутки окна. */
  scrollY: number;
};

const ROW_SELECTOR = 'app-table-body-row';

/**
 * Формирует ключ записи "версия|имя".
 * @param record Запись ответа.
 * @returns Ключ записи.
 */
function formatRecordKey(record: RestrictedRecord): string {
  return `${record.version}|${record.name.trim()}`;
}

/**
 * Читает в браузере снимок списка: все строки, строки в окне и положение прокрутки.
 * @param selector Селектор строк таблицы.
 * @returns Снимок списка.
 */
function readSnapshotInBrowser(selector: string): ListSnapshot {
  const rendered: string[] = [];
  const visible: string[] = [];
  for (const row of document.querySelectorAll<HTMLElement>(selector)) {
    const version = row.querySelector<HTMLElement>('.configuration-version');
    const name = row.querySelector<HTMLElement>('.configuration-name');
    const key = `${(version?.innerText ?? '').trim()}|${(name?.innerText ?? '').trim()}`;
    rendered.push(key);
    const rect = row.getBoundingClientRect();
    if (rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight) visible.push(key);
  }
  const root = document.scrollingElement ?? document.documentElement;
  return {
    rendered,
    visible,
    atBottom: window.scrollY + window.innerHeight >= root.scrollHeight - 1,
    scrollY: window.scrollY,
  };
}

/**
 * Ждёт в браузере, пока положение прокрутки окна не перестанет меняться три кадра подряд.
 * @returns Promise, который завершается после остановки прокрутки.
 */
async function waitForScrollStopInBrowser(): Promise<void> {
  let last = -1;
  let stableFrames = 0;
  while (stableFrames < 3) {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    if (window.scrollY === last) stableFrames++;
    else {
      stableFrames = 0;
      last = window.scrollY;
    }
  }
}

/**
 * Находит ключи, которые встречаются в списке больше одного раза.
 * @param keys Ключи строк.
 * @returns Повторяющиеся ключи.
 */
function findDuplicateKeys(keys: string[]): string[] {
  return [...new Set(keys.filter((key, index) => keys.indexOf(key) !== index))];
}

/** Вкладка "RESTRICTED" раздела "Cloud-Based Data For Mobile Apps": прокрутка списка конфигураций. */
export class CloudPidsRestrictedScrollPage extends CloudPidsRestrictedTabPage {
  /** Записи порций списка, полученных приложением, по skip. */
  private readonly portions = new Map<number, string[]>();

  /** Счётчик записей из последнего ответа списка. */
  private countTotal: number | undefined;

  /** Чтения тел ответов списка, которые ещё могут быть в работе. */
  private readonly pendingReads: Promise<void>[] = [];

  /** Метка прогона для имён создаваемых конфигураций. */
  private readonly runTag = Date.now().toString(36);

  /**
   * Связывает страницу кейса с браузерной страницей и запоминает ответы списка,
   * которые получает само приложение.
   * @param page Браузерная страница теста.
   */
  constructor(page: Page) {
    super(page);
    page.on('response', (response) => this.collectListResponse(response));
  }

  /**
   * Запоминает ответ приложения на запрос списка без поиска: порцию записей и счётчик.
   * @param response Ответ, полученный приложением.
   */
  collectListResponse(response: Response): void {
    if (!this.isRequest(response, restricted.api.restricted, 'GET')) return;
    const params = new URL(response.url()).searchParams;
    if (params.get('search')) return;
    const skip = Number(params.get('skip') ?? '0');
    const take = Number(params.get('take') ?? '0');
    const read = response
      .json()
      .then((body: unknown) => {
        const parsed = LIST_SCHEMA.parse(body);
        if (parsed.countTotal !== undefined) this.countTotal = parsed.countTotal;
        if (take > 0) this.portions.set(skip, parsed.records.map(formatRecordKey));
      })
      .catch(() => undefined);
    this.pendingReads.push(read);
  }

  /** Открывает вкладку "RESTRICTED" заново: порции прежнего открытия забываются. */
  async openFreshRestrictedTab(): Promise<void> {
    this.portions.clear();
    this.countTotal = undefined;
    await this.openRestrictedRoute();
    await this.waitFor(this.configurationRows.first());
  }

  /**
   * Читает порции списка, которые приложение получило с момента открытия вкладки.
   * @returns Счётчик, ключи записей по порядку порций и сами порции.
   */
  async readListResponses(): Promise<ListResponses> {
    const path = restricted.api.restricted;
    return this.performAction(`Прочитать ответы списка [путь=${path}]`, async () => {
      await Promise.all(this.pendingReads.splice(0));
      const skips = [...this.portions.keys()].sort((a, b) => a - b);
      return {
        total: this.countTotal,
        reference: skips.flatMap((skip) => this.portions.get(skip) ?? []),
        portions: skips.map((skip) => ({ skip, count: this.portions.get(skip)?.length ?? 0 })),
      };
    });
  }

  /**
   * Вводит значение в поле поиска и читает записи из ответа, который получило приложение.
   * @param value Значение поиска.
   * @returns Записи первой порции найденного.
   */
  async readSearchRecords(value: string): Promise<RestrictedRecord[]> {
    let records: RestrictedRecord[] = [];
    const searched = this.page.waitForResponse(
      async (response) => {
        if (!this.isRequest(response, restricted.api.restricted, 'GET')) return false;
        const params = new URL(response.url()).searchParams;
        if (params.get('search') !== value || params.get('take') === '0') return false;
        records = LIST_SCHEMA.parse(await response.json()).records;
        return true;
      },
      { timeout: data.searchWaitMs },
    );
    searched.catch(() => undefined);
    await this.fill(this.searchInput, value);
    await test.step(`Дождаться ответа поиска [search=${value}]`, async () => {
      const response = await searched;
      if (!response.ok()) throw new Error(`Поиск "${value}": статус ${response.status()}`);
    });
    return records;
  }

  /**
   * Ждёт, пока у конфигураций, созданных этим прогоном, не закончится обработка.
   * @param names Имена созданных конфигураций.
   */
  async waitForOwnProcessing(names: string[]): Promise<void> {
    await test.step(`Дождаться завершения обработки [конфигурации=${names.join(', ')}]`, async () => {
      await expect
        .poll(
          async () => {
            await this.openFreshRestrictedTab();
            const found = await this.readSearchRecords(data.configurationPrefix);
            const idle = found.filter((record) => record.inProcessing !== true);
            return names.filter((name) => !idle.some((record) => record.name === name));
          },
          {
            message: 'Созданные конфигурации ещё в обработке или не показаны',
            timeout: data.processingWaitMs,
            intervals: [data.processingPollMs],
          },
        )
        .toEqual([]);
    });
  }

  /**
   * Готовит Test Data: записей в списке больше одной порции подгрузки (счётчик ответа,
   * который получило приложение). Если их не хватает, добавляет конфигурации мастером
   * "Add configuration"; они остаются как Test Data.
   */
  async ensureListLongerThanPortion(): Promise<void> {
    const created: string[] = [];
    for (let attempt = 1; attempt <= data.maxCreatedConfigurations; attempt++) {
      await this.openFreshRestrictedTab();
      const { total } = await this.readListResponses();
      if (total === undefined) throw new Error('Приложение не получило счётчик записей списка');
      if (total > data.portionSize) {
        if (created.length > 0) await this.waitForOwnProcessing(created);
        return;
      }
      const name = data.formatConfigurationName(`${this.runTag}-${attempt}`);
      if (await this.createConfiguration(name)) created.push(name);
    }
    throw new Error(`Preconditions не выполнены: записей не больше ${data.portionSize}`);
  }

  /**
   * Выполняет Preconditions: вход администратором, Test Data (записей больше одной порции)
   * и стартовая страница — вкладка "RESTRICTED" раздела "Cloud-Based Data For Mobile Apps".
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.ensureListLongerThanPortion();
    await this.openFreshRestrictedTab();
  }

  /**
   * Читает снимок списка: строки в DOM, строки в окне и положение прокрутки.
   * @returns Снимок списка.
   */
  async readSnapshot(): Promise<ListSnapshot> {
    return this.performAction(`Прочитать строки списка [селектор=${ROW_SELECTOR}]`, () =>
      this.page.evaluate(readSnapshotInBrowser, ROW_SELECTOR),
    );
  }

  /**
   * Прокручивает окно колесом мыши на долю высоты окна и ждёт сдвига окна или подгрузки порции.
   * @param snapshot Снимок списка до прокрутки.
   * @param step Номер шага прокрутки.
   * @returns true, если окно сдвинулось или строк стало больше.
   */
  async scrollListStep(snapshot: ListSnapshot, step: number): Promise<boolean> {
    return test.step(`Прокрутить список колесом мыши [шаг=${step}, строк=${snapshot.rendered.length}]`, async () => {
      const viewport = this.page.viewportSize();
      if (!viewport) throw new Error('Размер окна браузера не задан');
      await this.page.mouse.move(viewport.width / 2, viewport.height / 2);
      await this.page.mouse.wheel(0, Math.round(viewport.height * data.scrollStepRatio));
      const changed = await this.page
        .waitForFunction(
          ({ selector, scrollY, rows }) =>
            window.scrollY > scrollY || document.querySelectorAll(selector).length > rows,
          { selector: ROW_SELECTOR, scrollY: snapshot.scrollY, rows: snapshot.rendered.length },
          { timeout: data.scrollWaitMs },
        )
        .then(
          () => true,
          () => false,
        );
      await this.page.evaluate(waitForScrollStopInBrowser);
      return changed;
    });
  }

  /**
   * Шаг 1: прокручивает список от первой до последней записи и проверяет 1.1 одной сверкой:
   * видимый диапазон сменился, все порции подгрузились, последняя запись показана, первая
   * порция осталась на месте, дублей нет, просмотренные и показанные строки совпадают
   * с записями порций, которые получило приложение, без потерь и в том же порядке.
   * @param expectedResult Пункт ожидаемого результата 1.1.
   */
  async checkScrollKeepsRecords(expectedResult: string): Promise<void> {
    const { total } = await this.readListResponses();
    if (total === undefined) throw new Error('Приложение не получило счётчик записей списка');
    const initial = await this.readSnapshot();
    let snapshot = initial;
    const visited = [...initial.visible];
    const duplicates = new Set(findDuplicateKeys(initial.rendered));
    for (let step = 1; step <= data.maxScrollSteps; step++) {
      if (snapshot.atBottom && snapshot.rendered.length >= total) break;
      const changed = await this.scrollListStep(snapshot, step);
      snapshot = await this.readSnapshot();
      for (const key of findDuplicateKeys(snapshot.rendered)) duplicates.add(key);
      for (const key of snapshot.visible) if (!visited.includes(key)) visited.push(key);
      if (!changed) break;
    }
    const { reference, portions } = await this.readListResponses();
    const lists = { total, portions, reference, visited, rendered: snapshot.rendered };
    await test.info().attach('AA-901299 строки списка', {
      body: JSON.stringify(lists, null, 2),
      contentType: 'application/json',
    });
    await this.checkDeepEqual(
      {
        visibleRangeChanged: snapshot.visible.join('\n') !== initial.visible.join('\n'),
        allRecordsLoaded: reference.length === total,
        lastRecordVisible: snapshot.visible.includes(reference.at(-1) ?? ''),
        firstPortionKept:
          snapshot.rendered.slice(0, initial.rendered.length).join('\n') ===
          initial.rendered.join('\n'),
        duplicateRows: [...duplicates],
        lostRows: reference.filter((key) => !visited.includes(key)),
        extraRows: visited.filter((key) => !reference.includes(key)),
        visitedOrderMatchesList: visited.join('\n') === reference.join('\n'),
        renderedOrderMatchesList: snapshot.rendered.join('\n') === reference.join('\n'),
      },
      {
        visibleRangeChanged: true,
        allRecordsLoaded: true,
        lastRecordVisible: true,
        firstPortionKept: true,
        duplicateRows: [],
        lostRows: [],
        extraRows: [],
        visitedOrderMatchesList: true,
        renderedOrderMatchesList: true,
      },
      `Список RESTRICTED после прокрутки (записей ${total})`,
      expectedResult,
    );
  }

  /**
   * Cleanup: кейс данные не изменяет; конфигурации, добавленные в Preconditions, — Test Data,
   * они остаются. Очистка не требуется.
   */
  async cleanCase(): Promise<void> {
    await test.step(`Выполнить Cleanup без изменения данных [префикс=${data.configurationPrefix}]`, () =>
      Promise.resolve());
  }

  /**
   * Сценарий AA-901299-001: прокрутка списка Restricted-конфигураций от первой до последней записи.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата 1.1.
   */
  static async checkRestrictedListScroll({
    cloudPidsRestrictedScrollPage: page,
    expectedResult,
  }: CloudPidsRestrictedScrollFixtures): Promise<void> {
    // Шаг 1 (1.1): прокрутка списка от первой до последней записи.
    await page.checkScrollKeepsRecords(expectedResult);
  }
}
