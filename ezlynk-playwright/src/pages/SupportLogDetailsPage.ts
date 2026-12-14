import { test, type Locator } from '@playwright/test';
import { SUPPORT_LOG_DETAILS as data } from '../testdata/supportLogDetails.js';
import { SupportLogsDownloadPage } from './SupportLogsDownloadPage.w5.js';

type SupportLogDetailsFixtures = Parameters<
  Parameters<typeof import('../testdata/supportLogDetailsFixtures.js').test>[2]
>[0];

/** Значения тестового лога в строке таблицы. */
type LogRowValues = { logDate: string; userEmail: string };

/** Пара "поле — значение" раздела боковой панели. */
type PanelPair = { key: string; value: string };

/** Содержимое раздела боковой панели. */
type PanelSection = { title: string; pairs: PanelPair[]; text: string };

/** Поле раздела, ожидаемое кейсом. */
type ExpectedField = { title: string; pattern: RegExp };

/**
 * Экранирует строку для точного совпадения в регулярном выражении.
 * @param value Исходная строка.
 * @returns Строка, безопасная для RegExp.
 */
function formatRegExpLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Находит пару раздела по подписи поля.
 * @param section Раздел боковой панели.
 * @param field Поле, ожидаемое кейсом.
 * @returns Найденная пара либо undefined.
 */
function findPair(section: PanelSection, field: ExpectedField): PanelPair | undefined {
  return section.pairs.find((pair) => field.pattern.test(pair.key));
}

/** Боковая панель лога на странице "Mobile and AA Logs" (меню "Support Logs"). */
export class SupportLogDetailsPage extends SupportLogsDownloadPage {
  /** "Log Date" и "User Email" первой строки, записанные в Preconditions. */
  private recordedRow: LogRowValues | undefined;

  /**
   * Находит боковую панель лога.
   * @returns Локатор панели.
   */
  get detailsPanel(): Locator {
    return this.page.locator('app-log-details');
  }

  /**
   * Находит раздел боковой панели по заголовку (верхний регистр задаёт стиль, в DOM — "User Info").
   * @param title Заголовок раздела.
   * @returns Локатор раздела.
   */
  getPanelSection(title: string): Locator {
    return this.detailsPanel.locator('app-panel-body').filter({
      has: this.page.locator('app-panel-header', {
        hasText: new RegExp(`^\\s*${formatRegExpLiteral(title)}\\s*$`, 'i'),
      }),
    });
  }

  /**
   * Читает "Log Date" и "User Email" первой строки (полный Email — из подсказки усечённого текста).
   * @returns Значения строки.
   */
  async readFirstRowValues(): Promise<LogRowValues> {
    const firstRow = this.logRows.first();
    await this.waitFor(firstRow);
    return test.step(`Прочитать значения первой строки [строка=${1}]`, () =>
      firstRow.evaluate((row, { logDate, userEmail }) => {
        const cells = [...row.querySelectorAll('app-table-body-cell')];
        const emailCell = cells[userEmail];
        const titled = emailCell?.querySelector('[title]')?.getAttribute('title');
        return {
          logDate: ((cells[logDate] as HTMLElement | undefined)?.innerText ?? '').trim(),
          userEmail: (titled || (emailCell as HTMLElement | undefined)?.innerText || '').trim(),
        };
      }, data.cellIndex));
  }

  /**
   * Preconditions: вход администратором, страница "Mobile and AA Logs", запись значений первой строки.
   */
  override async prepareCase(): Promise<void> {
    await super.prepareCase();
    this.recordedRow = await this.readFirstRowValues();
    if (!this.recordedRow.logDate || !this.recordedRow.userEmail) {
      throw new Error('Подготовка: в первой строке логов нет "Log Date" или "User Email"');
    }
  }

  /**
   * Шаг 1: нажимает первую строку (значения совпадают с записанными) и дожидается панели этого лога.
   * @returns Записанные значения тестового лога.
   */
  async openFirstLogDetails(): Promise<LogRowValues> {
    const recorded = this.recordedRow;
    if (!recorded) throw new Error('Подготовка не записала значения первой строки');
    const current = await this.readFirstRowValues();
    if (current.logDate !== recorded.logDate || current.userEmail !== recorded.userEmail) {
      throw new Error(
        `Первая строка изменилась после подготовки: ${JSON.stringify(current)} ≠ ${JSON.stringify(recorded)}`,
      );
    }
    await this.click(
      this.logRows.first().locator('app-table-body-cell').nth(data.cellIndex.logDate),
    );
    await this.waitFor(
      this.getPanelSection(data.userInfo.title)
        .locator('app-pair')
        .filter({
          hasText: new RegExp(`^\\s*Email\\s*${formatRegExpLiteral(recorded.userEmail)}\\s*$`),
        }),
    );
    return recorded;
  }

  /**
   * Читает раздел боковой панели: пары "поле — значение" и текст раздела.
   * @param title Заголовок раздела.
   * @returns Содержимое раздела.
   */
  async readPanelSection(title: string): Promise<PanelSection> {
    const section = this.getPanelSection(title);
    await this.waitFor(section);
    return test.step(`Прочитать раздел панели [раздел=${title}]`, () =>
      section.evaluate((body, sectionTitle) => {
        const pairs = [...body.querySelectorAll('app-pair')].map((pair) => ({
          key: ((pair.querySelector('app-pair-key') as HTMLElement | null)?.innerText ?? '').trim(),
          value: (
            (pair.querySelector('app-pair-content') as HTMLElement | null)?.innerText ?? ''
          ).trim(),
        }));
        const text = (
          (body.querySelector('app-panel-body-text') as HTMLElement | null)?.innerText ?? ''
        ).trim();
        return { title: sectionTitle, pairs, text };
      }, title));
  }

  /**
   * Сопоставляет поля раздела с ожидаемыми кейсом: поле показано и имеет значение.
   * @param section Раздел боковой панели.
   * @param fields Поля, ожидаемые кейсом.
   * @returns Признак отображения каждого поля.
   */
  mapShownFields(
    section: PanelSection,
    fields: ExpectedField[],
  ): { section: string; field: string; shown: boolean }[] {
    return fields.map((field) => ({
      section: section.title,
      field: field.title,
      shown: Boolean(findPair(section, field)?.value),
    }));
  }

  /**
   * Cleanup: закрывает боковую панель повторным нажатием выбранной строки.
   */
  async closeDetailsPanel(): Promise<void> {
    if ((await this.detailsPanel.count()) === 0) return;
    await this.click(
      this.logRows
        .and(this.page.locator('.selected'))
        .locator('app-table-body-cell')
        .nth(data.cellIndex.logDate),
    );
    await this.waitFor(this.detailsPanel, 'detached');
  }

  /**
   * Сценарий AA-901167-001: боковая панель лога отображает сведения о пользователе и устройстве.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkLogDetailsPanel({
    supportLogDetailsPage: page,
    expectedResult,
  }: SupportLogDetailsFixtures): Promise<void> {
    // Шаг 1: нажать первую строку таблицы логов.
    const recorded = await page.openFirstLogDetails();
    const userInfo = await page.readPanelSection(data.userInfo.title);
    const appInfo = await page.readPanelSection(data.appInfo.title);
    const textSections: PanelSection[] = [];
    for (const title of data.textSections) {
      textSections.push(await page.readPanelSection(title));
    }
    const technician = data.userInfo.fields.find((field) => field.title === data.technicianField);
    const technicianValue = technician ? findPair(userInfo, technician)?.value : undefined;

    // 1.1 USER INFO: Name, Email (тестового лога), Phone, Technician(s) в формате кейса.
    await page.checkDeepEqual(
      {
        fields: page.mapShownFields(userInfo, data.userInfo.fields),
        email: findPair(userInfo, { title: 'Email', pattern: /^Email$/ })?.value,
        technicianFormat: data.technicianValuePattern.test(technicianValue ?? ''),
      },
      {
        fields: data.userInfo.fields.map((field) => ({
          section: data.userInfo.title,
          field: field.title,
          shown: true,
        })),
        email: recorded.userEmail,
        technicianFormat: true,
      },
      data.expected.userInfo,
    );
    // 1.2 APP INFO: OS version, Device model, App, App version, AA firmware version.
    await page.checkDeepEqual(
      page.mapShownFields(appInfo, data.appInfo.fields),
      data.appInfo.fields.map((field) => ({
        section: data.appInfo.title,
        field: field.title,
        shown: true,
      })),
      data.expected.appInfo,
    );
    // 1.3 SUBMISSION TYPE и REF # / NOTES отображаются со значением.
    await page.checkDeepEqual(
      textSections.map((section) => ({ section: section.title, shown: section.text.length > 0 })),
      data.textSections.map((title) => ({ section: title, shown: true })),
      data.expected.textSections,
      expectedResult,
    );
  }
}
