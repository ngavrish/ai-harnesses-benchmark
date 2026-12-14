import { expect, test, type Locator, type Response } from '@playwright/test';
import { ADMIN_CONFIGURATION_CREATION as configurationData } from '../testdata/adminConfigurationCreation.w5.js';
import { ADMIN_CONFIGURATION_LIST_SCROLL as data } from '../testdata/adminConfigurationListScroll.js';
import { AdminConfigurationCreationPage } from './AdminConfigurationCreationPage.w5.js';

type AdminConfigurationListScrollFixtures = Parameters<
  Parameters<typeof import('../testdata/adminConfigurationListScrollFixtures.w5.js').test>[2]
>[0];

/** Ответ списка конфигураций администратора. */
type ConfigurationList = { records: { name: string }[] };

/**
 * Положение прокрутки списка, строки, видимые на экране, и центр области списка
 * (куда наводится колесо мыши).
 */
type ScrollState = {
  y: number;
  max: number;
  height: number;
  count: number;
  visible: string[];
  center: { x: number; y: number };
  scroller: string;
};

/**
 * Находит повторяющиеся имена в списке.
 * @param names Имена строк списка.
 * @returns Имена, встретившиеся повторно.
 */
function findDuplicates(names: string[]): string[] {
  return names.filter((name, index) => names.indexOf(name) !== index);
}

/**
 * Дописывает в журнал строки, появившиеся на экране впервые, сохраняя порядок их появления.
 * Строки различаются по позиции в списке, поэтому одинаковые имена не теряются.
 * @param journal Позиции строк в порядке первого появления на экране.
 * @param visible Позиции строк, видимых сейчас.
 */
function recordFirstAppearance(journal: number[], visible: number[]): void {
  for (const index of visible) if (!journal.includes(index)) journal.push(index);
}

/** Вкладка "CONFIGURATIONS" администратора: прокрутка длинного списка конфигураций. */
export class AdminConfigurationListScrollPage extends AdminConfigurationCreationPage {
  /** Порядок записей до прокрутки — весь список из ответа, загруженного вкладкой. */
  private referenceNames: string[] = [];

  /** Строки, видимые до шага 1. */
  initialVisibleNames: string[] = [];

  /** Строки, видимые после шага 1. */
  finalVisibleNames: string[] = [];

  /** Позиции строк в порядке первого появления на экране при прокрутке. */
  private shownOrder: number[] = [];

  /** Имена строк в порядке первого появления на экране при прокрутке. */
  private shownNames: string[] = [];

  /**
   * Находит строки списка конфигураций.
   * @returns Локатор строк таблицы.
   */
  get configurationRows(): Locator {
    // Служебная строка "UNCONFIGURED CAL IDS" над списком конфигурацией не является.
    return this.page.locator('app-table-body-row:has(.configuration-list__name)');
  }

  /**
   * Находит имена конфигураций в строках списка.
   * @returns Локатор колонки имени.
   */
  get configurationNames(): Locator {
    return this.configurationRows.locator('.configuration-list__name');
  }

  /**
   * Возвращает порядок записей, зафиксированный до прокрутки.
   * @returns Имена конфигураций в порядке списка.
   */
  get reference(): string[] {
    return this.referenceNames;
  }

  /**
   * Возвращает имена строк в порядке их первого появления на экране.
   * @returns Имена строк.
   */
  get namesInShownOrder(): string[] {
    return this.shownNames;
  }

  /**
   * Ждёт ответ списка конфигураций, который запросит вкладка.
   * @returns Ожидание ответа списка.
   */
  trackConfigurationList(): Promise<Response> {
    return this.page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === configurationData.api.list &&
        response.ok(),
      { timeout: data.loadTimeoutMs },
    );
  }

  /**
   * Открывает вкладку "CONFIGURATIONS" в новой вкладке браузера той же сессии и читает список,
   * который загрузило само приложение. Прокрученная страница кейса при этом не меняется.
   * @returns Имена конфигураций в порядке, показанном приложением.
   */
  readCurrentNames(): Promise<string[]> {
    const { configurations } = configurationData.routes;
    return test.step(`Открыть CONFIGURATIONS в новой вкладке [путь=${configurations}]`, async () => {
      const tab = await this.page.context().newPage();
      try {
        await tab.goto(new URL(configurations, configurationData.credentials.baseUrl).href, {
          timeout: data.loadTimeoutMs,
          waitUntil: 'commit',
        });
        const response = await tab.waitForResponse(
          (r) =>
            r.request().method() === 'GET' &&
            new URL(r.url()).pathname === configurationData.api.list &&
            r.ok(),
          { timeout: data.loadTimeoutMs },
        );
        const list = (await response.json()) as ConfigurationList;
        return list.records.map(({ name }) => name.trim());
      } finally {
        await tab.close();
      }
    });
  }

  /**
   * Читает положение прокрутки списка и строки, пересекающие видимую область. Прокручивается
   * ближайший прокручиваемый предок строк, а если его нет — окно.
   * @returns Состояние прокрутки и позиции видимых строк в DOM.
   */
  readScrollState(): Promise<ScrollState & { visibleIndexes: number[] }> {
    return this.configurationRows.evaluateAll((rows) => {
      /**
       * Находит ближайший прокручиваемый предок строки списка.
       * @param start Первая строка списка.
       * @returns Прокручиваемый элемент или null, если прокручивается окно.
       */
      const findScroller = (start: Element | undefined): Element | null => {
        // body и html прокручиваются вместе с окном: их scrollTop не показывает сдвиг.
        for (
          let el = start?.parentElement ?? null;
          el && el !== document.body && el !== document.documentElement;
          el = el.parentElement
        ) {
          // Прокрутка может идти скриптом при overflow: hidden, поэтому годится любой
          // не-visible предок, содержимое которого выше его области.
          const { overflowY } = getComputedStyle(el);
          if (overflowY !== 'visible' && el.scrollHeight > el.clientHeight + 1) return el;
        }
        return null;
      };
      const scroller = findScroller(rows[0]);
      const root = document.scrollingElement ?? document.documentElement;
      const box = scroller
        ? scroller.getBoundingClientRect()
        : { top: 0, bottom: window.innerHeight, left: 0, right: window.innerWidth };
      const top = Math.max(box.top, 0);
      const bottom = Math.min(box.bottom, window.innerHeight);
      const visibleIndexes = rows
        .map((row, index) => ({ rect: row.getBoundingClientRect(), index }))
        .filter(({ rect }) => rect.height > 0 && rect.bottom > top && rect.top < bottom)
        .map(({ index }) => index);
      return {
        y: scroller ? scroller.scrollTop : window.scrollY,
        max: scroller
          ? scroller.scrollHeight - scroller.clientHeight
          : root.scrollHeight - window.innerHeight,
        height: bottom - top,
        count: rows.length,
        visibleIndexes,
        visible: visibleIndexes.map(
          (index) =>
            rows[index]?.querySelector('.configuration-list__name')?.textContent?.trim() ?? '',
        ),
        center: { x: (box.left + box.right) / 2, y: (top + bottom) / 2 },
        scroller: scroller
          ? `${scroller.tagName.toLowerCase()}.${String(scroller.className).split(' ').join('.')}`
          : 'window',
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
   * Прокручивает список колесом мыши над областью списка.
   * @param state Текущее состояние прокрутки.
   */
  async scrollByWheel(state: ScrollState): Promise<void> {
    await this.page.mouse.move(state.center.x, state.center.y);
    await this.page.mouse.wheel(0, Math.max(state.height * data.scrollStepRatio, 100));
  }

  /**
   * Ждёт, пока список сдвинется вниз после шага колеса.
   * @param fromY Положение прокрутки до шага.
   * @param scroller Описание прокручиваемого элемента для сообщения об ошибке.
   */
  async waitForScrollMoved(fromY: number, scroller: string): Promise<void> {
    await expect
      .poll(async () => (await this.readScrollState()).y, {
        timeout: data.scrollSettleTimeoutMs,
        message: `Список не сдвинулся колесом мыши, прокручиваемый элемент: ${scroller}`,
      })
      .toBeGreaterThan(fromY);
  }

  /**
   * Открывает вкладку "CONFIGURATIONS" и записывает исходное состояние: порядок записей до
   * прокрутки и видимые строки; журнал прокрутки очищается.
   */
  async openConfigurationList(): Promise<void> {
    const { configurations } = configurationData.routes;
    await test.step(`Открыть вкладку CONFIGURATIONS [путь=${configurations}]`, async () => {
      // Ожидание ответа — после commit: иначе ловится запрос старого документа.
      await this.page.goto(new URL(configurations, configurationData.credentials.baseUrl).href, {
        timeout: data.loadTimeoutMs,
        waitUntil: 'commit',
      });
    });
    const response =
      await test.step(`Дождаться списка конфигураций [api=${configurationData.api.list}]`, () =>
        this.trackConfigurationList());
    const { records } = (await response.json()) as ConfigurationList;
    const names = records.map(({ name }) => name.trim());
    const [firstName] = names;
    if (!firstName) throw new Error('Список "CONFIGURATIONS" администратора пуст');
    await this.waitFor(this.configurationNames.first().filter({ hasText: firstName }));
    const state = await this.readScrollState();
    if (state.max <= 0 && state.count >= names.length)
      throw new Error('Список "CONFIGURATIONS" помещается на экране');
    await test.step(`Запомнить порядок записей до прокрутки [записей=${names.length}, первая_видимая=${state.visible[0]}, последняя_видимая=${state.visible.at(-1)}]`, () => {
      this.referenceNames = names;
      this.initialVisibleNames = state.visible;
      this.shownOrder = [];
      this.shownNames = [];
    });
  }

  /**
   * Выполняет Preconditions: вход администратором, вкладка "CONFIGURATIONS", список
   * длиннее экрана, порядок записей до прокрутки зафиксирован.
   */
  override async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openConfigurationList();
  }

  /**
   * Шаг 1: прокручивает список вниз до конца и запоминает, в каком порядке строки
   * появлялись на экране.
   */
  async scrollDownToEnd(): Promise<void> {
    const total = this.referenceNames.length;
    await test.step(`Прокрутить список конфигураций вниз до конца [записей=${total}]`, async () => {
      for (let step = 0; step < data.maxScrollSteps; step++) {
        const state = await this.readScrollState();
        recordFirstAppearance(this.shownOrder, state.visibleIndexes);
        const atBottom = state.y >= state.max - 1;
        if (atBottom && state.count >= total) {
          this.finalVisibleNames = state.visible;
          const names = await this.readListedNames();
          this.shownNames = this.shownOrder.map((index) => names[index] ?? '');
          return;
        }
        if (atBottom) {
          // Внизу списка следующая порция догружается после очередного шага колеса.
          await expect(async () => {
            await this.scrollByWheel(state);
            await expect(this.configurationRows).not.toHaveCount(state.count, {
              timeout: data.scrollSettleTimeoutMs,
            });
          }).toPass({ timeout: data.loadTimeoutMs });
        } else {
          await this.scrollByWheel(state);
          await this.waitForScrollMoved(state.y, state.scroller);
        }
      }
      throw new Error(`Список не прокручен до конца за ${data.maxScrollSteps} шагов`);
    });
  }

  /**
   * Шаг 1 на неизменном списке: если за время прокрутки список изменил другой прогон
   * (создал или удалил конфигурацию), наблюдение недостоверно — вкладка открывается заново
   * и шаг 1 повторяется.
   */
  async scrollDownOnStableList(): Promise<void> {
    for (let attempt = 1; attempt <= data.maxListAttempts; attempt++) {
      await this.scrollDownToEnd();
      const current = await this.readCurrentNames();
      if (JSON.stringify(current) === JSON.stringify(this.referenceNames)) return;
      // Список изменён другим прогоном во время прокрутки.
      await test.step(`Открыть список заново [попытка=${attempt}, записей=${current.length}]`, () =>
        this.openConfigurationList());
    }
    throw new Error(`Список менялся другими прогонами во всех ${data.maxListAttempts} попытках`);
  }

  /**
   * Сценарий AA-901172-001: прокрутка списка "CONFIGURATIONS" администратора до конца не теряет,
   * не дублирует и не переставляет записи.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkScrollKeepsOrder({
    adminConfigurationListScrollPage: page,
    expectedResult,
  }: AdminConfigurationListScrollFixtures): Promise<void> {
    // Шаг 1: прокрутить список конфигураций вниз до конца.
    await page.scrollDownOnStableList();
    const reference = page.reference;
    // 1.1: видимая часть списка меняется.
    await page.checkEqual(
      JSON.stringify(page.finalVisibleNames) !== JSON.stringify(page.initialVisibleNames),
      true,
      `Видимые строки изменились: было [${page.initialVisibleNames.join(', ')}], стало [${page.finalVisibleNames.join(', ')}]`,
      data.expected.visibleChanged,
    );
    // 1.1: в конце прокрутки на экране последняя запись списка.
    await page.checkEqual(
      page.finalVisibleNames.at(-1),
      reference.at(-1),
      'Последняя видимая строка после прокрутки',
      data.expected.lastShown,
    );
    const listed = await page.readListedNames();
    // 1.1: записи не дублируются (повторов не больше, чем одноимённых записей в исходном списке).
    await page.checkDeepEqual(
      findDuplicates(listed),
      findDuplicates(reference),
      'Повторяющиеся строки после прокрутки',
      data.expected.noDuplicates,
    );
    // 1.1: каждая запись появилась на экране один раз, в исходном порядке.
    await page.checkDeepEqual(
      page.namesInShownOrder,
      reference,
      'Порядок появления строк при прокрутке',
      data.expected.orderShown,
    );
    // 1.1: после прокрутки список совпадает с исходным — без потерь, дублей и перестановок.
    await page.checkDeepEqual(listed, reference, 'Строки списка после прокрутки', expectedResult);
  }
}
