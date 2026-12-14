import { test, type Locator, type Page, type Response } from '@playwright/test';
import { z } from 'zod';
import { SUPPORT_LOGS_REF_SEARCH as data } from '../testdata/supportLogsRefSearch.js';
import { WebPageObject } from './WebPageObject.w6.js';

type SupportLogsRefSearchFixtures = Parameters<
  Parameters<typeof import('../testdata/supportLogsRefSearchFixtures.js').test>[2]
>[0];

/** Порция списка логов: файлы логов в порядке ответа. */
const LIST_PORTION_SCHEMA = z.object({
  records: z.array(z.object({ supportLogFiles: z.array(z.object({ fileName: z.string() })) })),
});

/** Строка списка логов, как она видна на экране и в деталях лога. */
type LogRow = { email: string; ref: string; files: string[] };

/** Данные кейса, записанные перед шагом 1. */
type CaseData = { ref: string; secondEmail: string; secondRef: string };

/** Состояние списка после поиска по ref#. */
export type RefSearchView = {
  hasRows: boolean;
  refs: string[];
  filesWithOtherRef: string[];
  secondEmailShown: boolean;
};

/**
 * Экранирует спецсимволы для регулярного выражения.
 * @param text Исходный текст.
 * @returns Текст для вставки в RegExp.
 */
function formatRegExpLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Проверяет, что ответ — первая порция списка логов с заданным запросом поиска.
 * @param response Ответ сервера.
 * @param query Текст поиска.
 * @returns true для GET списка логов с этим query и skip=0.
 */
function isListResponse(response: Response, query: string): boolean {
  const url = new URL(response.url());
  return (
    response.request().method() === 'GET' &&
    url.pathname === data.api.list &&
    (url.searchParams.get('query') ?? '') === query &&
    (url.searchParams.get('skip') ?? '0') === '0'
  );
}

/** Раздел "Mobile and AA Logs" администратора AA: поиск логов по ref#. */
export class SupportLogsRefSearchPage extends WebPageObject {
  /** Данные кейса: ref# первой записи, Email и ref# второй записи с другим ref#. */
  private caseData: CaseData = { ref: '', secondEmail: '', secondRef: '' };

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит строки списка логов.
   * @returns Локатор строк.
   */
  get logRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит поле поиска "Search by email or ref # / notes".
   * @returns Локатор поля поиска.
   */
  get searchInput(): Locator {
    return this.page.locator(`input[placeholder="${data.texts.searchPlaceholder}"]`);
  }

  /**
   * Находит панель деталей лога.
   * @returns Локатор панели.
   */
  get logDetails(): Locator {
    return this.page.locator('app-log-details');
  }

  /**
   * Находит ячейку Email строки списка.
   * @param row Строка списка.
   * @returns Локатор ячейки с адресом.
   */
  findEmailCell(row: Locator): Locator {
    return row
      .locator('app-table-body-cell.pointer')
      .filter({ has: this.page.locator('app-truncate-text') });
  }

  /** Выполняет вход администратором AA и открывает раздел "Mobile and AA Logs". */
  async logIn(): Promise<void> {
    const { baseUrl, email, password } = data.adminCredentials;
    await test.step(`Открыть форму входа [учётная_запись=${'ADMIN_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), email, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), password, { sensitive: true });
    await this.click(this.page.locator('form app-button').filter({ hasText: data.texts.logIn }));
    await test.step(`Дождаться стартовой страницы администратора [путь=${data.routes.firmware}]`, async () => {
      await this.page.waitForURL((url) => url.pathname.startsWith(data.routes.firmware), {
        timeout: data.loginTimeoutMs,
      });
    });
    const list = this.page.waitForResponse((r) => isListResponse(r, ''), {
      timeout: data.loginTimeoutMs,
    });
    list.catch(() => undefined);
    await this.click(this.page.locator(`a.sidebar-item[href="${data.routes.supportLogs}"]`));
    await this.waitForList(list, '');
  }

  /**
   * Дожидается ответа списка логов и его строк на экране.
   * @param list Ожидаемый ответ списка.
   * @param query Текст поиска, с которым запрошен список.
   */
  async waitForList(list: Promise<Response>, query: string): Promise<void> {
    await test.step(`Дождаться списка логов [путь=${data.api.list}, query=${query}]`, async () => {
      const response = await list;
      if (!response.ok()) throw new Error(`Список логов не загрузился: ${response.status()}`);
      const body = LIST_PORTION_SCHEMA.parse(await response.json());
      const files = body.records.flatMap(({ supportLogFiles }) =>
        supportLogFiles.map(({ fileName }) => fileName),
      );
      await this.page.waitForFunction(
        (expected) =>
          [...document.querySelectorAll('app-table-body-row .log-file-view')]
            .map((cell) => cell.textContent?.trim())
            .join(',') === expected.join(','),
        files,
        { timeout: data.loginTimeoutMs },
      );
    });
  }

  /**
   * Читает строку списка: Email, имена файлов и ref# из блока "Ref # / Notes" деталей лога.
   * @param index Номер строки.
   * @returns Данные строки.
   */
  async readRow(index: number): Promise<LogRow> {
    const row = this.logRows.nth(index);
    // Длинный адрес в списке обрезается "…", полный адрес тогда в атрибуте title.
    const email = await this.findEmailCell(row)
      .locator('app-truncate-text')
      .evaluate((cell) =>
        (
          cell.querySelector('[title]')?.getAttribute('title') ?? (cell as HTMLElement).innerText
        ).trim(),
      );
    const files = (await row.locator('.log-file-view').allInnerTexts()).map((f) => f.trim());
    await this.click(this.findEmailCell(row));
    await this.waitFor(
      this.logDetails.locator('app-pair').filter({
        hasText: new RegExp(
          `^\\s*${data.texts.emailPairKey}\\s*${formatRegExpLiteral(email)}\\s*$`,
        ),
      }),
    );
    const refText = this.logDetails
      .locator('app-panel-body')
      .filter({
        has: this.page.locator('app-panel-header', {
          hasText: new RegExp(formatRegExpLiteral(data.texts.refPanelHeader), 'i'),
        }),
      })
      .locator('app-panel-body-text');
    await this.waitFor(refText);
    const ref = await test.step(`Прочитать ref# лога [строка=${index}, email=${email}]`, async () =>
      (await refText.innerText()).trim());
    return { email, ref, files };
  }

  /**
   * Читает все строки списка логов.
   * @returns Строки в порядке списка.
   */
  async readRows(): Promise<LogRow[]> {
    const rows: LogRow[] = [];
    const count = await this.logRows.count();
    for (let index = 0; index < count; index++) rows.push(await this.readRow(index));
    return rows;
  }

  /**
   * Preconditions: вход администратором, раздел "Mobile and AA Logs"; записывает ref# первой
   * записи и Email второй записи с другим ref#.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    const [first, ...others] = await this.readRows();
    if (!first?.ref) throw new Error('В списке логов нет первой записи с ref#');
    const second = others.find((row) => row.ref !== first.ref && row.email !== first.email);
    if (!second)
      throw new Error(`В списке логов нет второй записи с ref#, отличным от ${first.ref}`);
    this.caseData = { ref: first.ref, secondEmail: second.email, secondRef: second.ref };
    await test.step(`Запомнить данные кейса [ref=${first.ref}, второй_ref=${second.ref}, второй_email=${second.email}]`, () => {
      if (!second.email) throw new Error('У второй записи пустой Email');
    });
  }

  /**
   * Шаг 1: вводит записанный ref# в поле поиска и читает список.
   * @returns Фактическое и ожидаемое состояние списка.
   */
  async fillSearchWithRef(): Promise<{ view: RefSearchView; expected: RefSearchView }> {
    const { ref, secondEmail } = this.caseData;
    const list = this.page.waitForResponse((r) => isListResponse(r, ref), {
      timeout: data.loginTimeoutMs,
    });
    list.catch(() => undefined);
    await this.fill(this.searchInput, ref);
    await this.waitForList(list, ref);
    const rows = await this.readRows();
    return {
      view: {
        hasRows: rows.length > 0,
        refs: [...new Set(rows.map((row) => row.ref))],
        filesWithOtherRef: rows.flatMap((row) => row.files).filter((f) => !f.startsWith(`${ref}_`)),
        secondEmailShown: rows.some((row) => row.email === secondEmail),
      },
      expected: { hasRows: true, refs: [ref], filesWithOtherRef: [], secondEmailShown: false },
    };
  }

  /** Cleanup: очищает поле поиска и дожидается полного списка логов. */
  async clearSearch(): Promise<void> {
    if ((await this.searchInput.count()) === 0) return;
    if ((await this.getInputValue(this.searchInput)) === '') return;
    const list = this.page.waitForResponse((r) => isListResponse(r, ''), {
      timeout: data.loginTimeoutMs,
    });
    list.catch(() => undefined);
    await this.fill(this.searchInput, '');
    await this.waitForList(list, '');
  }

  /**
   * Сценарий AA-901164-001: поиск по записанному ref# показывает только логи с этим ref#,
   * второй лог с другим ref# отсутствует.
   * @param fixtures Подготовленный раздел "Mobile and AA Logs" и текст ожидаемого результата.
   */
  static async checkRefSearch({
    supportLogsRefSearchPage: page,
    expectedResult,
  }: SupportLogsRefSearchFixtures): Promise<void> {
    // Шаг 1: ввести записанный ref# в поле "Search by email or ref # / notes".
    const search = await page.fillSearchWithRef();
    // 1.1: отображаются логи с записанным ref#; запись второго лога с другим ref# отсутствует.
    await page.checkDeepEqual(
      search.view,
      search.expected,
      data.expected.refSearch,
      expectedResult,
    );
  }
}
