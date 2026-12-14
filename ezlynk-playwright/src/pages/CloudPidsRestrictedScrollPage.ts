import { test } from '@playwright/test';
import { z } from 'zod';
import { CLOUD_PIDS_RESTRICTED_SCROLL as data } from '../testdata/cloudPidsRestrictedScroll.js';
import { CLOUD_PIDS_RESTRICTED_SEARCH as restricted } from '../testdata/cloudPidsRestrictedSearch.js';
import { expect } from '../ui/failureEvidence.js';
import { CloudPidsRestrictedSearchPage } from './CloudPidsRestrictedSearchPage.js';

type CloudPidsRestrictedScrollFixtures = Parameters<
  Parameters<typeof import('../testdata/cloudPidsRestrictedScrollFixtures.js').test>[2]
>[0];

/** Ответ списка restricted-конфигураций. */
const LIST_SCHEMA = z.object({
  records: z.array(
    z.object({
      id: z.number().int(),
      version: z.number().int(),
      name: z.string(),
      inProcessing: z.boolean().nullable().optional(),
    }),
  ),
});

/** Restricted-конфигурация из API. */
type RestrictedRecord = z.infer<typeof LIST_SCHEMA>['records'][number];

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
 * @param record Запись ответа API.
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
export class CloudPidsRestrictedScrollPage extends CloudPidsRestrictedSearchPage {
  /**
   * Читает весь список restricted-конфигураций через API в порядке по умолчанию ("Version" desc).
   * @returns Записи в порядке списка.
   */
  async readSortedRecords(): Promise<RestrictedRecord[]> {
    const params = new URLSearchParams({
      ...data.sort,
      skip: '0',
      take: String(data.apiTake),
    });
    const path = `${restricted.api.restricted}?${params.toString()}`;
    return this.performAction(
      `Прочитать список конфигураций через API [путь=${path}]`,
      async () => {
        const response = await this.page.request.get(this.buildUrl(path));
        if (!response.ok()) throw new Error(`GET ${path}: статус ${response.status()}`);
        return LIST_SCHEMA.parse(await response.json()).records;
      },
    );
  }

  /** Ждёт, пока у конфигураций кейса не закончится обработка. */
  async waitForCaseConfigurations(): Promise<void> {
    await test.step(`Дождаться завершения обработки [префикс=${data.configurationPrefix}]`, async () => {
      await expect
        .poll(
          async () =>
            (await this.readSortedRecords())
              .filter(
                (record) =>
                  record.name.startsWith(data.configurationPrefix) && record.inProcessing === true,
              )
              .map((record) => record.name),
          {
            message: 'Конфигурации кейса в обработке',
            timeout: data.processingWaitMs,
            intervals: [data.processingPollMs],
          },
        )
        .toEqual([]);
    });
  }

  /**
   * Готовит Test Data: записей в списке больше одной порции подгрузки. Если их не хватает,
   * добавляет конфигурации кейса мастером "Add configuration" (они остаются и переиспользуются).
   */
  async ensureListLongerThanPortion(): Promise<void> {
    for (let created = 0; created < data.maxCreatedConfigurations;) {
      const records = await this.readSortedRecords();
      if (records.length > data.portionSize) {
        if (created > 0) await this.waitForCaseConfigurations();
        return;
      }
      const names = new Set(records.map((record) => record.name));
      let index = 1;
      while (names.has(data.formatConfigurationName(index))) index++;
      if (await this.createConfiguration(data.formatConfigurationName(index))) created++;
      else await this.openRestrictedRoute();
    }
    throw new Error(`Preconditions не выполнены: записей не больше ${data.portionSize}`);
  }

  /**
   * Выполняет Preconditions: вход администратором, Test Data (записей больше одной порции)
   * и стартовая страница — вкладка "RESTRICTED" раздела "Cloud-Based Data For Mobile Apps".
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openRestrictedRoute();
    await this.ensureListLongerThanPortion();
    await this.openRestrictedRoute();
    await this.waitFor(this.configurationRows.first());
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
   * видимый диапазон сменился, последняя запись показана, первая порция осталась на месте,
   * дублей нет, просмотренные и показанные строки совпадают со списком API без потерь и
   * в том же порядке.
   * @param expectedResult Пункт ожидаемого результата 1.1.
   */
  async checkScrollKeepsRecords(expectedResult: string): Promise<void> {
    const total = (await this.readSortedRecords()).length;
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
    const reference = (await this.readSortedRecords()).map(formatRecordKey);
    await test.info().attach('AA-901299 строки списка', {
      body: JSON.stringify({ reference, visited, rendered: snapshot.rendered }, null, 2),
      contentType: 'application/json',
    });
    await this.checkDeepEqual(
      {
        visibleRangeChanged: snapshot.visible.join('\n') !== initial.visible.join('\n'),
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
        lastRecordVisible: true,
        firstPortionKept: true,
        duplicateRows: [],
        lostRows: [],
        extraRows: [],
        visitedOrderMatchesList: true,
        renderedOrderMatchesList: true,
      },
      `Список RESTRICTED после прокрутки (записей ${reference.length})`,
      expectedResult,
    );
  }

  /**
   * Cleanup: кейс данные не изменяет; конфигурации кейса — Test Data, они остаются
   * и переиспользуются. Очистка не требуется.
   */
  override async cleanCase(): Promise<void> {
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
