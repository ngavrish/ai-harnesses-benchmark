import { test, type Locator, type Response } from '@playwright/test';
import { SHARE_TECHNICIAN_EMAILS as data } from '../testdata/shareTechnicianEmails.w7.js';
import { expect } from '../ui/failureEvidence.js';
import { EcuProfileBinaryDownloadPage } from './EcuProfileBinaryDownloadPage.w7-1.js';

type ShareTechnicianEmailsFixtures = Parameters<
  Parameters<typeof import('../testdata/shareTechnicianEmailsFixtures.w7.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста с учётом пробелов вокруг.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение полного совпадения.
 */
function buildExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Приводит Email к виду для сравнения: без пробелов вокруг и в нижнем регистре.
 * @param email Email со страницы "SHARED BY ME" или из дропдауна.
 * @returns Нормализованный Email.
 */
function formatEmailKey(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Маскирует Email для отчёта: значения из .env в отчёт не попадают.
 * @param email Нормализованный Email.
 * @param techBEmail Нормализованный Email техника B.
 * @returns "TECH_B_EMAIL" для техника B, иначе только plus-метка адреса.
 */
function formatMaskedEmail(email: string, techBEmail: string): string {
  if (email === techBEmail) return 'TECH_B_EMAIL';
  const [local = '', domain = ''] = email.split('@');
  const tag = local.includes('+') ? local.slice(local.indexOf('+')) : '';
  return `${local.charAt(0)}***${tag}@${domain ? '***' : ''}`;
}

/**
 * Корневая папка Cal ID F_SUPERDUTY_1112_67LCA техника A, меню 3dot папки "AAT-REAL Target folder",
 * шаг "1. CHOOSE TECHNICIAN" визарда "NEW SHARE" и страница "Sharing To Techs" для записи Email.
 */
export class ShareTechnicianEmailsPage extends EcuProfileBinaryDownloadPage {
  /** Email техников из "SHARED BY ME", записанные перед шагом 1 (нормализованные). */
  private recordedEmails: string[] = [];

  /**
   * Находит кнопку "+ New" в верхней правой части страницы папки.
   * @returns Локатор кнопки добавления.
   */
  get newButton(): Locator {
    return this.page.locator('app-ecu-profiles-add-button');
  }

  /**
   * Находит строки таблицы текущей папки.
   * @returns Локатор строк таблицы.
   */
  get tableRows(): Locator {
    return this.page.locator('app-table-body app-table-body-row');
  }

  /**
   * Находит строку папки в таблице текущей папки по точному имени.
   * @param name Имя папки.
   * @returns Локатор строки таблицы.
   */
  getFolderRow(name: string): Locator {
    return this.tableRows.filter({
      has: this.page.locator(
        `.profile-name-container-wrapper._is-folder .profile-name-link[title="${name}"]`,
      ),
    });
  }

  /**
   * Находит кнопку 3dot в строке папки.
   * @param name Имя папки.
   * @returns Локатор иконки 3dot.
   */
  getFolderMenuButton(name: string): Locator {
    return this.getFolderRow(name).locator('app-ecu-profile-folder-context-menu .dropdown-icon');
  }

  /**
   * Находит пункт открытого контекстного меню по тексту.
   * @param text Текст пункта меню.
   * @returns Локатор пункта меню.
   */
  getMenuItem(text: string): Locator {
    return this.page.locator('app-context-menu-item').filter({ hasText: buildExactText(text) });
  }

  /**
   * Находит визард "NEW SHARE".
   * @returns Локатор содержимого визарда.
   */
  get wizard(): Locator {
    return this.page.locator('app-ecu-profile-create-share-wizard .modal-adaptive-content-holder');
  }

  /**
   * Находит заголовок визарда.
   * @returns Локатор заголовка.
   */
  get wizardTitle(): Locator {
    return this.wizard.locator('app-modal-title .title');
  }

  /**
   * Находит активную хлебную крошку шага визарда.
   * @returns Локатор активного шага.
   */
  get activeBreadcrumb(): Locator {
    return this.wizard.locator('.modal-state-breadcrumb-active');
  }

  /**
   * Находит поле "Enter technician email".
   * @returns Локатор поля Email.
   */
  get technicianEmailInput(): Locator {
    return this.wizard.locator('input[placeholder="Enter technician email"]');
  }

  /**
   * Находит пункты открытого autocomplete-дропдауна поля Email.
   * @returns Локатор пунктов дропдауна.
   */
  get suggestionItems(): Locator {
    return this.wizard.locator('app-dropdown-items-container.open app-dropdown-item');
  }

  /**
   * Находит кнопку подтверждения окна "CANCEL SHARING".
   * @returns Локатор кнопки "Yes".
   */
  get cancelConfirmButton(): Locator {
    return this.page
      .locator('app-confirm-modal app-button')
      .filter({ hasText: buildExactText(data.cancelConfirmButton) });
  }

  /**
   * Находит Email техников в строках списка "SHARED BY ME".
   * @returns Локатор ячеек Email.
   */
  get sharedByMeEmails(): Locator {
    return this.page.locator('.technician-email');
  }

  /**
   * Ожидает успешный GET, который приложение отправляет само при действии в UI.
   * @param pathname Путь API.
   * @param isRoot Для списка папки — только запрос корня (без folderId).
   * @returns Ответ стенда.
   */
  waitForAppGet(pathname: string, isRoot = false): Promise<Response> {
    const answered = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return (
          response.request().method() === 'GET' &&
          url.pathname === pathname &&
          (!isRoot || url.searchParams.get('folderId') === null) &&
          response.ok()
        );
      },
      { timeout: data.loadTimeoutMs },
    );
    answered.catch(() => undefined);
    return answered;
  }

  /**
   * Догружает порции ленивого списка прокруткой, как пользователь: до появления строки target
   * или, без target, пока список не перестанет расти. Неполная порция означает конец списка.
   * @param rows Строки прокручиваемого списка.
   * @param target Искомая строка; без неё догружается весь список.
   */
  async scrollToListRow(rows: Locator, target?: Locator): Promise<void> {
    await this.waitFor(rows.first());
    for (let portion = 0; portion < data.maxListPortions; portion += 1) {
      if (target && (await target.filter({ visible: true }).count()) > 0) return;
      const shown = await rows.count();
      if (shown % data.listPortionSize !== 0) return;
      let grown = false;
      for (let attempt = 1; attempt <= data.listScrollAttempts && !grown; attempt += 1) {
        await test.step(`Прокрутить список [строк=${shown}, попытка=${attempt}]`, async () => {
          await rows.last().scrollIntoViewIfNeeded();
          await this.page.mouse.wheel(0, data.lazyWheelPx);
        });
        grown = await expect(rows)
          .not.toHaveCount(shown, { timeout: data.listPortionTimeoutMs })
          .then(
            () => true,
            () => false,
          );
      }
      if (!grown) return;
    }
  }

  /**
   * Открывает "Sharing To Techs" (вкладка "SHARED BY ME") и записывает с экрана Email всех техников
   * списка, догружая порции прокруткой. Отсутствие техника B в списке — невыполненное предусловие.
   */
  async recordSharedByMeEmails(): Promise<void> {
    const listed = this.waitForAppGet(data.api.sharedByMe);
    await this.openRoute(data.routes.sharedByMe);
    await test.step(`Дождаться списка SHARED BY ME [путь=${data.api.sharedByMe}]`, () => listed);
    await this.scrollToListRow(this.sharedByMeEmails);
    // Длинный Email в строке обрезан многоточием: полный адрес — в подсказке title ячейки.
    const texts = await test.step(`Прочитать Email [путь=${data.routes.sharedByMe}]`, () =>
      this.sharedByMeEmails.evaluateAll((cells) =>
        cells.map((cell) => {
          const titled = Array.from(cell.querySelectorAll('[title]'));
          titled.unshift(cell);
          const outer = cell.closest('[title]');
          if (outer) titled.push(outer);
          const titles = titled.map((element) => element.getAttribute('title') ?? '');
          return titles.find((title) => title.includes('@')) ?? cell.textContent ?? '';
        }),
      ));
    this.recordedEmails = [...new Set(texts.map(formatEmailKey).filter(Boolean))];
    if (!this.recordedEmails.includes(formatEmailKey(data.readEnv('TECH_B_EMAIL'))))
      throw new Error('Предусловие не выполнено: техника B нет в списке SHARED BY ME техника A');
  }

  /**
   * Возвращается на стартовую страницу — корень Cal ID на вкладке PUBLIC, отсортированный по имени
   * по убыванию, — и догружает порции, пока не появится строка папки "AAT-REAL Target folder".
   */
  async openStartFolderRow(): Promise<void> {
    const row = this.getFolderRow(data.folderName);
    for (let attempt = 1; attempt <= data.folderOpenAttempts; attempt += 1) {
      const listed = this.waitForAppGet(data.api.publicList, true);
      await this.openRoute(`${data.routes.publicRoot}?sortBy=name&sortDir=desc`);
      await test.step(`Дождаться списка папки [путь=${data.api.publicList}]`, () => listed);
      await this.waitFor(this.newButton);
      await this.scrollToListRow(this.tableRows, row);
      if ((await row.count()) > 0) break;
    }
    await this.waitFor(row);
  }

  /**
   * Выполняет Preconditions: вход техником A, запись Email из "SHARED BY ME", возврат в корень Cal ID.
   */
  async prepareCase(): Promise<void> {
    await this.logIn();
    await this.recordSharedByMeEmails();
    await this.openStartFolderRow();
  }

  /**
   * Cleanup: закрывает визард "NEW SHARE" без создания шары (Escape → "CANCEL SHARING" → "Yes").
   */
  async closeShareWizard(): Promise<void> {
    if (!(await this.wizard.isVisible())) return;
    await this.page.keyboard.press('Escape');
    await this.click(this.cancelConfirmButton);
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * Вводит символ в поле "Enter technician email" и дожидается запроса подсказок.
   * @param value Вводимое значение.
   */
  async fillEmailPrefix(value: string): Promise<void> {
    const suggested = this.waitForAppGet(data.api.technicianEmails);
    await this.fill(this.technicianEmailInput, value);
    await test.step(`Дождаться подсказок Email [путь=${data.api.technicianEmails}]`, () =>
      suggested);
  }

  /**
   * Сценарий AA-900563-001: 3dot папки → "Share with technician" → ввод "g" показывает Email техников
   * из "SHARED BY ME", начинающиеся на "g", включая Email техника B.
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkTechnicianEmailSuggestions({
    emailsPage: page,
    expectedResult,
  }: ShareTechnicianEmailsFixtures): Promise<void> {
    const { expected } = data;
    const techBEmail = formatEmailKey(data.readEnv('TECH_B_EMAIL'));

    // Шаг 1: кнопка 3dot в строке папки.
    const row = page.getFolderRow(data.folderName);
    await page.hover(row);
    await page.click(page.getFolderMenuButton(data.folderName));
    await page.checkVisibility(page.getMenuItem(data.shareOption), expected.menu);

    // Шаг 2: "Share with technician".
    await page.click(page.getMenuItem(data.shareOption));
    await page.checkText(page.wizardTitle, buildExactText(data.wizardTitle), expected.wizard);
    await page.checkText(
      page.activeBreadcrumb,
      buildExactText(data.technicianStep),
      expected.wizard,
    );

    // Шаг 3: первый символ Email техника B.
    const expectedEmails = page.recordedEmails
      .filter((email) => email.startsWith(data.emailPrefix))
      .sort();
    await page.fillEmailPrefix(data.emailPrefix);
    await page.checkVisibility(page.suggestionItems.first(), expected.suggestions);
    await page.checkElementCount(page.suggestionItems, expectedEmails.length, expected.suggestions);
    const shown = (await page.suggestionItems.allInnerTexts()).map(formatEmailKey).sort();
    await page.checkEqual(
      shown.includes(techBEmail),
      true,
      'Подсказки содержат TECH_B_EMAIL',
      expected.suggestions,
    );
    await page.checkDeepEqual(
      shown.map((email) => formatMaskedEmail(email, techBEmail)),
      expectedEmails.map((email) => formatMaskedEmail(email, techBEmail)),
      'Подсказки = Email из SHARED BY ME на "g"',
      expectedResult,
    );
  }
}
