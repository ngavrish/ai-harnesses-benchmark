import type { Locator, Response } from '@playwright/test';
import { AUTO_LYNK_PURCHASE as purchase } from '../testdata/autoLynkPurchase.js';
import { AUTO_LYNK_QUEUE_SCROLL as data } from '../testdata/autoLynkQueueScroll.js';
import { AutoLynkPurchasePage } from './AutoLynkPurchasePage.w4.js';

type AutoLynkQueueScrollFixtures = Parameters<
  Parameters<typeof import('../testdata/autoLynkQueueScrollFixtures.js').test>[2]
>[0];

/** Порция списка QUEUE из ответа API: смещение, общее число записей и значения VIN/Agent SN. */
interface QueuePortion {
  skip: number;
  countTotal: number;
  values: string[];
}

/** Состояние прокрутки окна: позиция, предел прокрутки и число строк списка в DOM. */
interface ScrollState {
  scrollY: number;
  maxScrollY: number;
  rows: number;
}

/** Результат прохода прокрутки: VIN по индексам строк, конфликты индексов и видимые части. */
interface ScrollPass {
  byIndex: Map<number, string>;
  conflicts: string[];
  visibleParts: string[][];
}

/** Вкладка "QUEUE" раздела "Auto Lynk": прокрутка длинного списка вниз и вверх. */
export class AutoLynkQueueScrollPage extends AutoLynkPurchasePage {
  /**
   * Открывает вкладку "QUEUE" и расширяет период списка, чтобы в нём были VIN кейса, купленные
   * раньше последних 7 дней.
   */
  override async openQueue(): Promise<void> {
    await super.openQueue();
    await this.selectQueuePeriod();
  }

  /** Порции списка из ответов API по смещению skip; последняя загрузка порции заменяет прежнюю. */
  private readonly portions = new Map<number, Promise<QueuePortion>>();

  /**
   * Запоминает порцию списка QUEUE из ответа API.
   * @param response Ответ страницы; учитываются только успешные GET списка QUEUE.
   */
  private readonly recordPortion = (response: Response): void => {
    const url = new URL(response.url());
    if (
      response.request().method() !== 'GET' ||
      url.pathname !== purchase.api.queueList ||
      !response.ok()
    )
      return;
    const skip = Number(url.searchParams.get('skip') ?? 0);
    this.portions.set(
      skip,
      response.json().then((body: { countTotal: number; records: { value: string }[] }) => ({
        skip,
        countTotal: body.countTotal,
        values: body.records.map((record) => record.value),
      })),
    );
  };

  /**
   * Находит строки списка QUEUE.
   * @returns Локатор строк списка.
   */
  get queueRows(): Locator {
    return this.page.locator(data.rowSelector);
  }

  /**
   * Собирает эталон списка из загруженных порций API в порядке смещения.
   * @returns Общее число записей и значения VIN/Agent SN в порядке списка.
   */
  async readApiOrder(): Promise<{ countTotal: number; values: string[] }> {
    const portions = (await Promise.all(this.portions.values())).sort((a, b) => a.skip - b.skip);
    const totals = new Set(portions.map((portion) => portion.countTotal));
    if (totals.size !== 1)
      throw new Error(
        `QUEUE изменился во время теста: countTotal ответов ${[...totals].join(', ')}`,
      );
    return {
      countTotal: portions[0]?.countTotal ?? 0,
      values: portions.flatMap((portion) => portion.values),
    };
  }

  /**
   * Читает позицию прокрутки окна и число строк списка.
   * @returns Состояние прокрутки.
   */
  readScrollState(): Promise<ScrollState> {
    return this.performAction(`Прочитать состояние прокрутки [локатор=${data.rowSelector}]`, () =>
      this.page.evaluate((selector) => {
        const root = document.documentElement;
        return {
          scrollY: Math.round(window.scrollY),
          maxScrollY: root.scrollHeight - window.innerHeight,
          rows: document.querySelectorAll(selector).length,
        };
      }, data.rowSelector),
    );
  }

  /**
   * Читает строки списка, видимые в окне, с их индексами в списке.
   * @returns Пары [индекс строки, VIN/Agent SN] видимой части списка.
   */
  readVisibleRows(): Promise<[number, string][]> {
    return this.performAction(`Прочитать видимые строки списка [локатор=${data.rowSelector}]`, () =>
      this.page.evaluate(
        ([rowSelector, valueSelector]) =>
          [...document.querySelectorAll(rowSelector)].flatMap((row, index) => {
            const box = row.getBoundingClientRect();
            const visible = box.height > 0 && box.bottom > 0 && box.top < window.innerHeight;
            const value = row.querySelector(valueSelector)?.textContent?.trim() ?? '';
            return visible ? [[index, value] as [number, string]] : [];
          }),
        [data.rowSelector, data.rowValueSelector] as const,
      ),
    );
  }

  /**
   * Прокручивает окно колесом мыши на один шаг и ждёт сдвига окна или догрузки строк.
   * @param delta Сдвиг прокрутки, px: положительный — вниз, отрицательный — вверх.
   * @param state Состояние прокрутки до шага.
   */
  scrollStep(delta: number, state: ScrollState): Promise<void> {
    return this.performAction(
      `Прокрутить список колесом мыши [сдвиг=${delta}, позиция=${state.scrollY}]`,
      async () => {
        await this.page.mouse.wheel(0, delta);
        await this.page.waitForFunction(
          ([y, rows, selector]) =>
            Math.round(window.scrollY) !== y || document.querySelectorAll(selector).length !== rows,
          [state.scrollY, state.rows, data.rowSelector] as const,
          { timeout: data.loadTimeoutMs },
        );
      },
      true,
    );
  }

  /**
   * Прокручивает список в одну сторону до конца, запоминая видимую часть на каждой позиции.
   * @param direction Направление: вниз — до загрузки всех записей и нижнего края, вверх — до начала.
   * @param countTotal Общее число записей QUEUE.
   * @returns VIN по индексам строк, конфликты индексов и видимые части по порядку.
   */
  async scrollThrough(direction: 'down' | 'up', countTotal: number): Promise<ScrollPass> {
    const pass: ScrollPass = { byIndex: new Map(), conflicts: [], visibleParts: [] };
    for (let step = 0; step <= data.maxScrollSteps; step++) {
      const visible = await this.readVisibleRows();
      pass.visibleParts.push(visible.map(([, value]) => value));
      for (const [index, value] of visible) {
        const known = pass.byIndex.get(index);
        if (known !== undefined && known !== value)
          pass.conflicts.push(`строка ${index + 1}: ${known} → ${value}`);
        pass.byIndex.set(index, value);
      }
      const state = await this.readScrollState();
      const done =
        direction === 'down'
          ? state.rows >= countTotal && state.scrollY >= state.maxScrollY - 1
          : state.scrollY <= 0;
      if (done) return pass;
      await this.scrollStep(direction === 'down' ? data.wheelDelta : -data.wheelDelta, state);
    }
    throw new Error(
      `Список не прокрутился до конца за ${data.maxScrollSteps} шагов (${direction})`,
    );
  }

  /**
   * Докупает недостающие VIN кейса, если все записи QUEUE помещаются в одну порцию списка.
   */
  async ensureLongQueue(): Promise<void> {
    const { countTotal, values } = await this.readApiOrder();
    if (countTotal > data.pageSize) return;
    const missing = data.vins.filter((vin) => !values.includes(vin));
    await this.openConfirmation(missing);
    const purchased = this.waitForResponse(
      this.page,
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === purchase.api.purchase &&
        response.ok(),
    );
    await this.loadQueue(async () => {
      await this.click(this.locateWizardButton('Submit'));
      await purchased;
    });
  }

  /**
   * Выполняет Preconditions: вход техником A, вкладка QUEUE, записей больше одной порции списка.
   */
  override async prepareCase(): Promise<void> {
    this.page.on('response', this.recordPortion);
    await this.logIn();
    await this.openQueue();
    await this.ensureLongQueue();
    // Шаг кейса начинается со свежей загрузки вкладки: эталон — только её ответы.
    this.portions.clear();
    await this.openQueue();
    await this.waitFor(this.queueRows.first());
    const { values } = await this.readApiOrder();
    if (new Set(values).size !== values.length)
      throw new Error('В QUEUE есть повторяющиеся VIN/Agent SN: эталон порядка неоднозначен');
    const viewport = this.page.viewportSize();
    await this.page.mouse.move((viewport?.width ?? 0) / 2, (viewport?.height ?? 0) / 2);
  }

  /**
   * Выполняет Cleanup: кейс данных не меняет, отключается только отслеживание ответов списка.
   */
  override async cleanUpCase(): Promise<void> {
    this.page.off('response', this.recordPortion);
  }

  /**
   * Сценарий AA-900895-001: прокрутка вниз до конца и вверх не теряет, не дублирует и не переставляет записи.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkScrollIntegrity({
    autoLynkQueueScrollPage: page,
    expectedResult,
  }: AutoLynkQueueScrollFixtures): Promise<void> {
    const { countTotal } = await page.readApiOrder();
    // Шаг 1: прокрутка вниз до конца, затем обратно вверх.
    const down = await page.scrollThrough('down', countTotal);
    const up = await page.scrollThrough('up', countTotal);
    const api = await page.readApiOrder();
    /**
     * Выстраивает VIN прохода по индексам строк списка.
     * @param pass Проход прокрутки.
     * @returns VIN в порядке строк списка.
     */
    const sortByIndex = (pass: ScrollPass): string[] =>
      [...pass.byIndex.entries()].sort(([a], [b]) => a - b).map(([, value]) => value);
    const top = down.visibleParts[0] ?? [];
    const bottom = down.visibleParts.at(-1) ?? [];
    await page.checkDeepEqual(
      {
        visiblePartChanged: top.join() !== bottom.join(),
        recordsCount: down.byIndex.size,
        recordsSeenDown: sortByIndex(down),
        recordsSeenUp: sortByIndex(up),
        indexConflicts: [...down.conflicts, ...up.conflicts],
      },
      {
        visiblePartChanged: true,
        recordsCount: api.countTotal,
        recordsSeenDown: api.values,
        recordsSeenUp: api.values,
        indexConflicts: [],
      },
      `Записи QUEUE при прокрутке [всего=${api.countTotal}]`,
      expectedResult,
    );
  }
}
