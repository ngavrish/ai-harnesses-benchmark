import { test, type Locator, type Page, type Response } from '@playwright/test';
import {
  SUPPORT_LOGS_PLATFORM_FILTER as data,
  type LogPlatform,
} from '../testdata/supportLogsPlatformFilter.js';
import { WebPageObject } from './WebPageObject.js';

type SupportLogsPlatformFilterFixtures = Parameters<
  Parameters<typeof import('../testdata/supportLogsPlatformFilterFixtures.js').test>[2]
>[0];

/** Запись списка логов из ответа API (только поля для синхронизации с панелью деталей). */
type SupportLogRecord = { id: number; userEmail: string; notes: string | null };

/** Платформа отображаемого лога, определённая по панели деталей. */
type DisplayedLogPlatform = { email: string; ref: string; deviceModel: string; platform: string };

/**
 * Экранирует строку для точного совпадения в регулярном выражении.
 * @param value Исходная строка.
 * @returns Строка, безопасная для RegExp.
 */
function formatRegExpLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Строит выражение точного совпадения текста с учётом пробелов по краям.
 * @param value Ожидаемый текст.
 * @returns Регулярное выражение.
 */
function formatExactPattern(value: string): RegExp {
  return new RegExp(`^\\s*${formatRegExpLiteral(value)}\\s*$`);
}

/** Страница администратора "Mobile and AA Logs" (меню "Support Logs") и фильтр "Platform". */
export class SupportLogsPlatformFilterPage extends WebPageObject {
  /** Исходное значение фильтра "Platform" (null — значение не выбрано). */
  private initialPlatform: LogPlatform | null = null;

  /** Признак того, что страница списка открыта и исходное значение фильтра зафиксировано. */
  private prepared = false;

  /**
   * Связывает страницу кейса с браузерной страницей администратора.
   * @param page Браузерная страница теста.
   */
  constructor(readonly page: Page) {
    super();
  }

  /**
   * Находит выпадающий список "Platform".
   * @returns Локатор списка.
   */
  get platformDropdown(): Locator {
    return this.page.locator('app-dropdown.filters-bar__item').filter({
      has: this.page.locator('app-dropdown-item', { hasText: formatExactPattern('Android') }),
    });
  }

  /**
   * Находит поле списка "Platform", по нажатию на которое список открывается.
   * @returns Локатор поля.
   */
  get platformToggle(): Locator {
    return this.platformDropdown.locator('app-dropdown-match-filter');
  }

  /**
   * Находит иконку сброса значения списка "Platform".
   * @returns Локатор иконки.
   */
  get platformClearIcon(): Locator {
    return this.platformToggle.locator('img.clear-icon');
  }

  /**
   * Находит строки списка логов.
   * @returns Локатор строк.
   */
  get logRows(): Locator {
    return this.page.locator('app-table-body-row');
  }

  /**
   * Находит панель деталей лога.
   * @returns Локатор панели.
   */
  get logDetails(): Locator {
    return this.page.locator('app-log-details');
  }

  /**
   * Находит значение пары "ключ — значение" в панели деталей лога.
   * @param key Ключ пары.
   * @returns Локатор значения.
   */
  getDetailsValue(key: RegExp): Locator {
    return this.logDetails
      .locator('app-pair')
      .filter({ has: this.page.locator('app-pair-key', { hasText: key }) })
      .locator('app-pair-content');
  }

  /**
   * Находит текст блока "Ref # / Notes" панели деталей лога.
   * @returns Локатор текста.
   */
  get detailsRefNotes(): Locator {
    return this.logDetails
      .locator('app-panel-body')
      .filter({
        has: this.page.locator('app-panel-header', { hasText: data.detailsKeys.refNotes }),
      })
      .locator('app-panel-body-text');
  }

  /**
   * Находит вариант списка "Platform".
   * @param platform Платформа.
   * @returns Локатор варианта.
   */
  getPlatformOption(platform: LogPlatform): Locator {
    return this.platformDropdown
      .locator('app-dropdown-item')
      .filter({ hasText: formatExactPattern(platform.name) });
  }

  /**
   * Сопоставляет ответ стенда с запросом списка логов.
   * @param response Ответ стенда.
   * @returns Признак успешного GET списка логов.
   */
  isListResponse(response: Response): boolean {
    return (
      response.request().method() === 'GET' &&
      new URL(response.url()).pathname === data.api.list &&
      response.ok()
    );
  }

  /**
   * Выполняет вход администратором.
   */
  async logIn(): Promise<void> {
    const { baseUrl, adminEmail, adminPassword } = data.credentials;
    await test.step(`Открыть форму входа [учётная_запись=${'ADMIN_EMAIL'}]`, async () => {
      await this.page.goto(baseUrl, { timeout: data.loginTimeoutMs });
    });
    await this.fill(this.page.locator('input[name="email"]'), adminEmail, { sensitive: true });
    await this.fill(this.page.locator('input[name="password"]'), adminPassword, {
      sensitive: true,
    });
    await this.click(this.page.locator('form app-button').filter({ hasText: 'Log in' }));
    await test.step(`Дождаться входа в портал [путь=${'/wp/'}]`, async () => {
      await this.page.waitForURL(/\/wp\//, { timeout: data.loginTimeoutMs });
    });
  }

  /**
   * Открывает "Mobile and AA Logs" через меню "Support Logs" и дожидается списка.
   */
  async openSupportLogs(): Promise<void> {
    const listed = this.page.waitForResponse((response) => this.isListResponse(response), {
      timeout: data.loginTimeoutMs,
    });
    listed.catch(() => undefined);
    await this.click(this.page.locator(`a.sidebar-item[href="${data.routes.list}"]`));
    await test.step(`Дождаться списка логов [api=${data.api.list}]`, () => listed);
    await this.checkUrl(this.page, new RegExp(`${data.routes.list}(\\?|$)`));
    await this.checkTitle(this.page, data.pageTitle);
    await this.waitFor(this.platformToggle);
  }

  /**
   * Читает текущее значение списка "Platform".
   * @returns Выбранная платформа или null, если значение не выбрано.
   */
  async readPlatformValue(): Promise<LogPlatform | null> {
    const label =
      await test.step(`Прочитать значение списка [список=${data.emptyFilterLabel}]`, () =>
        this.platformToggle.innerText());
    const platforms = [data.platforms.ios, data.platforms.android];
    return platforms.find((platform) => platform.name === label.trim()) ?? null;
  }

  /**
   * Выбирает платформу в открытом списке "Platform" и дожидается отфильтрованного списка логов.
   * @param platform Платформа.
   * @returns Записи отфильтрованного списка из ответа API.
   */
  async selectPlatform(platform: LogPlatform): Promise<SupportLogRecord[]> {
    const filtered = this.page.waitForResponse(
      (response) =>
        this.isListResponse(response) &&
        new URL(response.url()).searchParams.get('platform') === platform.code,
      { timeout: data.requestTimeoutMs },
    );
    filtered.catch(() => undefined);
    await this.click(this.getPlatformOption(platform));
    const response =
      await test.step(`Дождаться списка логов платформы [платформа=${platform.name}, api=${data.api.list}]`, () =>
        filtered);
    const body = (await response.json()) as { records: SupportLogRecord[] };
    await this.checkText(this.platformToggle, formatExactPattern(platform.name));
    await this.checkElementCount(this.logRows, body.records.length);
    return body.records;
  }

  /**
   * Открывает список "Platform".
   */
  async openPlatformList(): Promise<void> {
    await this.click(this.platformToggle);
    await this.checkVisibility(this.getPlatformOption(data.platforms.ios));
  }

  /**
   * Открывает панель деталей лога строки и читает платформу устройства.
   * @param index Номер строки в списке.
   * @param record Запись этой строки из ответа API (для синхронизации панели со строкой).
   * @returns Платформа отображаемого лога.
   */
  async readRowPlatform(index: number, record: SupportLogRecord): Promise<DisplayedLogPlatform> {
    const row = this.logRows.nth(index);
    await this.checkTextContains(row, record.userEmail);
    await this.click(
      row
        .locator('app-table-body-cell.pointer')
        .filter({ has: this.page.locator('app-truncate-text') }),
    );
    await this.checkText(
      this.getDetailsValue(data.detailsKeys.email),
      formatExactPattern(record.userEmail),
    );
    if (record.notes) {
      await this.checkText(this.detailsRefNotes, formatExactPattern(record.notes));
    }
    const deviceModel = (
      await test.step(`Прочитать модель устройства лога [строка=${index + 1}, id=${record.id}]`, () =>
        this.getDetailsValue(data.detailsKeys.deviceModel).innerText())
    ).trim();
    const platform = data.appleDevicePattern.test(deviceModel)
      ? data.platforms.ios.name
      : deviceModel
        ? data.platforms.android.name
        : 'неизвестна';
    return { email: record.userEmail, ref: record.notes ?? '', deviceModel, platform };
  }

  /**
   * Читает платформы всех отображаемых логов через панель деталей.
   * @param records Записи отображаемого списка из ответа API.
   * @returns Платформы отображаемых логов.
   */
  async readDisplayedPlatforms(records: SupportLogRecord[]): Promise<DisplayedLogPlatform[]> {
    const displayed: DisplayedLogPlatform[] = [];
    for (const [index, record] of records.entries()) {
      displayed.push(await this.readRowPlatform(index, record));
    }
    return displayed;
  }

  /**
   * Проверяет, что все отображаемые логи относятся к выбранной платформе.
   * @param records Записи отображаемого списка из ответа API.
   * @param platform Выбранная платформа.
   * @param expectedResult Текст пункта Expected results.
   */
  async checkDisplayedPlatforms(
    records: SupportLogRecord[],
    platform: LogPlatform,
    expectedResult: string,
  ): Promise<void> {
    // Пустой список сделал бы проверку «каждый лог» тривиальной (Test Data: логи обеих платформ есть).
    await this.checkMinimum(records.length, 1, `Число логов платформы ${platform.name}`);
    const displayed = await this.readDisplayedPlatforms(records);
    await this.checkDeepEqual(
      displayed,
      displayed.map((log) => ({ ...log, platform: platform.name })),
      `Платформы отображаемых логов [фильтр=${platform.name}]`,
      expectedResult,
    );
  }

  /**
   * Выполняет Preconditions: вход администратором, страница "Mobile and AA Logs",
   * исходное значение фильтра "Platform" зафиксировано.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.openSupportLogs();
    this.initialPlatform = await this.readPlatformValue();
    this.prepared = true;
  }

  /**
   * Выполняет Cleanup: возвращает исходное значение фильтра "Platform".
   */
  async restorePlatformFilter(): Promise<void> {
    if (!this.prepared) return;
    const current = await this.readPlatformValue();
    if (current?.code === this.initialPlatform?.code) return;
    if (this.initialPlatform) {
      await this.openPlatformList();
      await this.selectPlatform(this.initialPlatform);
      return;
    }
    const reset = this.page.waitForResponse(
      (response) =>
        this.isListResponse(response) && !new URL(response.url()).searchParams.has('platform'),
      { timeout: data.requestTimeoutMs },
    );
    reset.catch(() => undefined);
    await this.click(this.platformClearIcon);
    await test.step(`Дождаться списка без фильтра [список=${data.emptyFilterLabel}]`, () => reset);
    await this.checkText(this.platformToggle, formatExactPattern(data.emptyFilterLabel));
  }

  /**
   * Сценарий AA-901163-001: фильтр "Platform" показывает логи выбранной платформы.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkPlatformFilter({
    supportLogsPlatformFilterPage: page,
    expectedResult,
  }: SupportLogsPlatformFilterFixtures): Promise<void> {
    // Шаг 1: открыть список "Platform".
    await page.openPlatformList();
    // Шаг 2: выбрать "iOS" → 2.1 каждый отображаемый лог относится к iOS.
    const iosRecords = await page.selectPlatform(data.platforms.ios);
    await page.checkDisplayedPlatforms(iosRecords, data.platforms.ios, data.expected.ios);
    // Шаг 3: выбрать в списке "Platform" значение "Android" → 3.1 каждый лог относится к Android.
    await page.openPlatformList();
    const androidRecords = await page.selectPlatform(data.platforms.android);
    await page.checkDisplayedPlatforms(androidRecords, data.platforms.android, expectedResult);
  }
}
