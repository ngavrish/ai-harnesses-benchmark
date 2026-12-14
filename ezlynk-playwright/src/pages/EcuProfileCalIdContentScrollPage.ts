import { test, type Response } from '@playwright/test';
import { ECU_PROFILE_CAL_ID_CONTENT_SCROLL as data } from '../testdata/ecuProfileCalIdContentScroll.js';
import { EcuProfileNestedFolderScrollPage } from './EcuProfileNestedFolderScrollPage.js';

type CalIdContentScrollFixtures = Parameters<
  Parameters<typeof import('../testdata/ecuProfileCalIdContentScrollFixtures.js').test>[2]
>[0];

type ListItem = { id: number };

type CalIdListBody = { countTotal?: number; folders?: ListItem[]; profiles?: ListItem[] };

/** Результат одной попытки прокрутки: снимки видимой области и состояние списка до и после. */
type ScrollAttempt = {
  snapshots: string[][];
  rendered: string[];
  served: string[];
  reference: string[];
  isListStable: boolean;
};

/**
 * Формирует test-id строк таблицы из ответа API списка Cal ID: сначала папки, затем профили.
 * @param body Ответ API списка Cal ID.
 * @returns Значения test-id строк в порядке ответа.
 */
function formatCalIdRowIds(body: CalIdListBody): string[] {
  return [
    ...(body.folders ?? []).map((folder) => `ecu_folder_id_${folder.id}`),
    ...(body.profiles ?? []).map((profile) => `ecu_profile_id_${profile.id}`),
  ];
}

/** Страница папки Cal ID F_SUPERDUTY_1112_67LCA: прокрутка таблицы профилей и папок. */
export class EcuProfileCalIdContentScrollPage extends EcuProfileNestedFolderScrollPage {
  /** Порции содержимого Cal ID, отданные стендом таблице, по значению skip. */
  private readonly calIdPortions = new Map<number, string[]>();

  /** Незавершённые разборы ответов списка Cal ID. */
  private readonly pendingCalIdPortions: Promise<void>[] = [];

  private trackingCalIdPortions = false;

  /**
   * Запоминает одну порцию содержимого Cal ID; skip=0 начинает список заново.
   * @param response Ответ стенда на любой запрос страницы.
   */
  async recordCalIdPortion(response: Response): Promise<void> {
    const url = new URL(response.url());
    if (
      url.pathname !== data.listApi ||
      url.searchParams.has('folderId') ||
      response.request().method() !== 'GET' ||
      !response.ok()
    )
      return;
    const body = (await response.json().catch(() => null)) as CalIdListBody | null;
    if (!body) return;
    const skip = Number(url.searchParams.get('skip') ?? 0);
    if (skip === 0) this.calIdPortions.clear();
    this.calIdPortions.set(skip, formatCalIdRowIds(body));
  }

  /**
   * Подключает запись порций содержимого Cal ID, которые таблица получает от стенда.
   */
  trackCalIdPortions(): void {
    if (this.trackingCalIdPortions) return;
    this.trackingCalIdPortions = true;
    this.page.on('response', (response) => {
      this.pendingCalIdPortions.push(this.recordCalIdPortion(response));
    });
  }

  /**
   * Собирает строки, отданные стендом таблице, подряд начиная с первой порции.
   * @returns Test-id строк всех полученных подряд порций.
   */
  async readServedRowIds(): Promise<string[]> {
    await Promise.all(this.pendingCalIdPortions);
    const ids: string[] = [];
    for (let portion = this.calIdPortions.get(0); portion?.length;) {
      ids.push(...portion);
      portion = this.calIdPortions.get(ids.length);
    }
    return ids;
  }

  /**
   * Читает начало содержимого Cal ID отдельным запросом к API, независимо от порций таблицы.
   * Чтение всего списка на стенде дольше минуты, поэтому читается только нужное начало.
   * @param take Сколько первых записей прочитать.
   * @returns Test-id записей в порядке сортировки страницы по умолчанию.
   */
  async readReferenceRowIds(take: number): Promise<string[]> {
    return test.step(`Прочитать эталонный список Cal ID через API [CalId=${data.calId}, количество=${take}]`, async () => {
      const url = new URL(`${data.listApi}?${data.listQuery}&skip=0&take=${take}`, this.page.url());
      const response = await this.page.request.get(url.href, { timeout: data.listTimeoutMs });
      if (!response.ok()) throw new Error(`Список Cal ID не прочитан: ${response.status()}`);
      const body = (await response.json()) as CalIdListBody;
      const ids = formatCalIdRowIds(body);
      if (ids.length !== Math.min(take, body.countTotal ?? 0))
        throw new Error(`Список Cal ID прочитан не целиком: ${ids.length} из ${body.countTotal}`);
      return ids;
    });
  }

  /**
   * Открывает стартовую страницу кейса — папку Cal ID на вкладке PUBLIC — и проверяет данные кейса:
   * записей больше, чем помещается в видимой области.
   * @returns Число записей Cal ID из первого ответа API.
   */
  async openCalIdFolder(): Promise<number> {
    this.trackCalIdPortions();
    const body = await this.openList(data.route, data.listApi);
    await this.waitForSlowState(this.tableRows.first(), 'visible');
    const countTotal = body.countTotal ?? 0;
    const visible = await this.readVisibleRowIds();
    if (!visible.length || visible.length >= countTotal)
      throw new Error(
        `Данные кейса: видно ${visible.length} из ${countTotal} записей Cal ID — список не превышает видимую область`,
      );
    return countTotal;
  }

  /**
   * Прокручивает таблицу колесом мыши, записывая видимые строки после каждого поворота, пока в видимой
   * области не побывают и папки, и профили, а таблица не получит нужное число порций (или до конца списка).
   * @param countTotal Число записей Cal ID.
   * @returns Видимые строки до прокрутки и после каждого поворота колеса.
   */
  async scrollTableDown(countTotal: number): Promise<string[][]> {
    const header = await this.page.locator('app-table-header-row').boundingBox();
    const body = await this.page.locator('app-table-body').boundingBox();
    const viewport = this.page.viewportSize();
    if (!header || !body || !viewport) throw new Error('Таблица Cal ID не отображается');
    const pointerY = Math.round((header.y + header.height + viewport.height) / 2);
    await this.performAction(`Навести курсор на таблицу [y=${pointerY}]`, () =>
      this.page.mouse.move(body.x + body.width / 2, pointerY),
    );
    const snapshots = [await this.readVisibleRowIds()];
    for (let turn = 0; turn < data.maxWheelTurns; turn += 1) {
      await this.performAction(`Прокрутить таблицу колесом мыши [сдвиг=${data.wheelStepPx}]`, () =>
        this.page.mouse.wheel(0, data.wheelStepPx),
      );
      await this.waitForScrollSettled();
      const snapshot = await this.readVisibleRowIds();
      snapshots.push(snapshot);
      const seen = snapshots.flat();
      const renderedIds = await this.readRenderedRowIds();
      const rendered = renderedIds.length;
      const isListEnd = rendered >= countTotal && snapshot.includes(renderedIds.at(-1) ?? '');
      const hasBothKinds =
        seen.some((id) => id.startsWith('ecu_folder_id_')) &&
        seen.some((id) => id.startsWith('ecu_profile_id_'));
      if (isListEnd || (hasBothKinds && this.calIdPortions.size >= data.minPortions))
        return snapshots;
      const isAtBottom = await this.page.evaluate(
        () =>
          Math.ceil(window.scrollY + window.innerHeight) >=
          document.documentElement.scrollHeight - 1,
      );
      if (!isAtBottom || rendered >= countTotal) continue;
      // Следующая порция подгружается, когда документ прокручен до конца; на стенде это десятки секунд.
      await test.step(`Дождаться следующей порции строк [после=${rendered}]`, () =>
        this.tableRows.nth(rendered).waitFor({ state: 'attached', timeout: data.listTimeoutMs }));
    }
    throw new Error(`Прокрутка не завершена за ${data.maxWheelTurns} поворотов колеса`);
  }

  /**
   * Выполняет одну попытку: чтение списка, открытие страницы Cal ID, прокрутку и повторное чтение списка.
   * @returns Снимки видимой области, строки таблицы, порции стенда и признак неизменности списка.
   */
  async scrollCalIdFolder(): Promise<ScrollAttempt> {
    const before = await this.readReferenceRowIds(data.stabilityTake);
    const countTotal = await this.openCalIdFolder();
    const snapshots = await this.scrollTableDown(countTotal);
    const rendered = await this.readRenderedRowIds();
    const served = await this.readServedRowIds();
    const reference = await this.readReferenceRowIds(rendered.length + 1);
    // Изменение списка чужими прогонами сдвигает порции; сравнивается начало, прочитанное до прокрутки.
    const prefix = Math.min(rendered.length + 1, before.length);
    const isListStable =
      before.slice(0, prefix).join() === reference.slice(0, prefix).join() &&
      served.length === rendered.length;
    return { snapshots, rendered, served, reference, isListStable };
  }

  /**
   * Сценарий AA-900275-001: прокрутка таблицы профилей и папок на странице Cal ID F_SUPERDUTY_1112_67LCA.
   * Если чужие прогоны изменили список во время прокрутки, страница открывается заново.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkCalIdContentScroll({
    contentScrollPage: page,
    expectedResult,
  }: CalIdContentScrollFixtures): Promise<void> {
    // Preconditions (стартовая страница) и шаг 1: прокрутить таблицу вниз по вертикали.
    let attempt = await page.scrollCalIdFolder();
    for (let index = 1; index < data.maxAttempts && !attempt.isListStable; index += 1)
      attempt = await page.scrollCalIdFolder();
    const { snapshots, rendered, served, reference } = attempt;
    const appeared = [...new Set(snapshots.flat())];
    const brokenSnapshots = snapshots.filter((snapshot) => {
      const start = rendered.indexOf(snapshot[0] ?? '');
      return start < 0 || snapshot.some((id, offset) => rendered[start + offset] !== id);
    });
    const step = data.expected.nextRowsShown;
    await page.checkMinimum(
      new Set(snapshots.map((snapshot) => snapshot.join())).size,
      2,
      'разных состояний видимой области',
      step,
    );
    await page.checkDeepEqual(
      {
        folders: appeared.some((id) => id.startsWith('ecu_folder_id_')),
        profiles: appeared.some((id) => id.startsWith('ecu_profile_id_')),
      },
      { folders: true, profiles: true },
      'в видимой области появились папки и ECU-профили',
      step,
    );
    await page.checkEqual(
      new Set(rendered).size,
      rendered.length,
      'уникальных строк таблицы',
      step,
    );
    await page.checkDeepEqual(rendered, served, 'строки таблицы = порции стенда', step);
    await page.checkDeepEqual(
      rendered,
      reference.slice(0, rendered.length),
      'строки таблицы = список Cal ID без потерь и перестановок',
      step,
    );
    await page.checkDeepEqual(brokenSnapshots, [], 'видимые области вне порядка записей', step);
    await page.checkDeepEqual(
      appeared,
      rendered.slice(0, appeared.length),
      'порядок появления строк в видимой области',
      step,
    );
    await page.checkMinimum(
      appeared.length,
      (snapshots[0]?.length ?? 0) + 1,
      'записей, побывавших в видимой области',
      expectedResult,
    );
  }
}
