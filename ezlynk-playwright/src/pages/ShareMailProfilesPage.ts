import { test, type Locator, type Page, type Response } from '@playwright/test';
import { setTimeout as delay } from 'node:timers/promises';
import { ImapInbox, type MailMessage } from '../api/ImapInbox.js';
import { ECU_PROFILE_NEW_SHARE as shareData } from '../testdata/ecuProfileNewShare.js';
import { SHARE_MAIL_PROFILES as data, type ShareMailRun } from '../testdata/shareMailProfiles.js';
import { EcuProfileNewSharePage } from './EcuProfileNewSharePage.js';
import type { ShareMailRecipientTechnician } from './ShareMailRecipientTechnician.js';

type ShareMailFixtures = Parameters<
  Parameters<typeof import('../testdata/shareMailProfilesFixtures.js').test>[2]
>[0];

/** Данные страницы Technician App Information из ответа GET /api/company/technicianAppInformation. */
type AppInformation = {
  phone?: string | null;
  supportEmail?: string | null;
  displayPhoneInEmails?: boolean;
};

/** Ссылка на профиль из письма: имя и адрес. */
type MailProfileLink = { name: string; href: string };

/** Класс отмеченной строки дерева шага "3. SELECT PROFILES". */
const CHECKED_CLASS = /(^|\s)_checked(\s|$)/;

/** Тема писем о шаринге профилей (единственное и множественное число). */
const SHARE_SUBJECT = /^ECU Profiles? (was|were) shared with you$/;

/** Адрес страницы профиля стенда, на которую ведёт ссылка из письма. */
const PROFILE_URL = /\/wp\/ecuProfile\/list\/[^/]+\/[^/]+\/profile\/\d+(\/\w+)?$/;

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Заменяет HTML-сущности, которые встречаются в адресах и тексте письма.
 * @param value Фрагмент HTML.
 * @returns Текст без сущностей.
 */
function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

/**
 * Извлекает адрес из значения заголовка вида "Имя <адрес>" или "адрес".
 * @param header Значение заголовка.
 * @returns Адрес в нижнем регистре.
 */
function parseAddress(header: string): string {
  return (/<([^>]+)>/.exec(header)?.[1] ?? header).trim().toLowerCase();
}

/**
 * Читает ссылки строк "ECU Profile name:" из HTML письма.
 * @param html HTML письма.
 * @returns Имена профилей и адреса ссылок.
 */
function readProfileLinks(html: string): MailProfileLink[] {
  const label = data.profileNameLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const row = new RegExp(
    `${label}\\s*</td>\\s*<td[^>]*>\\s*<a\\s[^>]*?href="([^"]+)"[^>]*>([^<]*)</a>`,
    'g',
  );
  return [...html.matchAll(row)].map((match) => ({
    href: decodeEntities(match[1] ?? ''),
    name: decodeEntities(match[2] ?? '').trim(),
  }));
}

/**
 * Читает текст абзаца контактов техника A ("If you have questions, please contact …").
 * @param html HTML письма.
 * @returns Текст абзаца без разметки и комментариев; пустая строка, если абзаца нет.
 */
function readContactsText(html: string): string {
  const start = html.indexOf(data.contactsLead);
  if (start < 0) return '';
  const end = html.indexOf('</p>', start);
  return decodeEntities(
    html
      .slice(start, end < 0 ? undefined : end)
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Вкладка "INFO" профиля "AAT-REAL ECM only" техника A, визард "NEW SHARE", страница
 * Technician App Information (Preconditions/Cleanup) и письма технику B в ящике IMAP.
 */
export class ShareMailProfilesPage extends EcuProfileNewSharePage {
  /** Подтверждённый support email техника A, записанный перед шагом 1. */
  private supportEmail = '';
  /** Исходный номер "Contact phone" (без кода страны) и исходный телефон из данных страницы. */
  private originalPhone: { national: string; full: string } | undefined;
  /** Исходное состояние "Display phone in emails". */
  private originalDisplayPhone: boolean | undefined;
  /** Время начала теста: письма ищутся с суток до него. */
  private readonly caseStartedAt = new Date();
  /** Почтовый ящик IMAP, куда приходят письма технику B. */
  private readonly mailbox = new ImapInbox({
    host: data.readEnv('MAIL_IMAP_HOST'),
    user: data.readEnv('MAIL_IMAP_USER'),
    password: data.readEnv('MAIL_IMAP_PASSWORD'),
  });

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param repeatIndex Номер повтора теста.
   */
  constructor(page: Page, repeatIndex: number) {
    super(page, repeatIndex);
  }

  /**
   * Находит блок "OVERVIEW" страницы Technician App Information.
   * @returns Локатор панели.
   */
  get overviewPanel(): Locator {
    return this.page.locator('app-information app-panel').filter({
      has: this.page.locator('app-panel-header', { hasText: data.appInformation.overviewTitle }),
    });
  }

  /**
   * Находит значение строки блока OVERVIEW по подписи.
   * @param label Подпись строки.
   * @returns Локатор содержимого строки.
   */
  getOverviewValue(label: string): Locator {
    return this.overviewPanel
      .locator('app-pair')
      .filter({ has: this.page.locator('app-pair-key', { hasText: label }) })
      .locator('app-pair-content');
  }

  /**
   * Находит чекбокс переключателя "Display phone in emails".
   * @returns Локатор чекбокса.
   */
  get displayPhoneCheckbox(): Locator {
    return this.getOverviewValue(data.appInformation.labels.displayPhone).locator(
      'app-round-switch input[type="checkbox"]',
    );
  }

  /**
   * Находит видимый ползунок переключателя "Display phone in emails".
   * @returns Локатор ползунка.
   */
  get displayPhoneSlider(): Locator {
    return this.getOverviewValue(data.appInformation.labels.displayPhone).locator(
      'app-round-switch .slider',
    );
  }

  /**
   * Находит поле номера "Contact phone" страницы "Edit information" (код страны — отдельный список).
   * @returns Локатор поля.
   */
  get phoneInput(): Locator {
    return this.page.locator('app-company-edit input[type="tel"]');
  }

  /**
   * Открывает Technician App Information и читает её данные из ответа стенда.
   * @returns Данные страницы.
   */
  async openAppInformation(): Promise<AppInformation> {
    await this.openRoute(data.appInformation.route);
    await this.waitFor(this.displayPhoneSlider);
    // Данные читаются отдельным запросом: ожидание ответа страницы могло поймать ответ,
    // запрошенный предыдущей страницей, тело которого после навигации недоступно.
    const body =
      await test.step(`Прочитать данные страницы [путь=${data.appInformation.api}]`, async () => {
        const response = await this.page.request.get(
          new URL(data.appInformation.api, data.readEnv('WEB_BASE_URL')).href,
        );
        if (!response.ok())
          throw new Error(`GET ${data.appInformation.api}: HTTP ${response.status()}`);
        return (await response.json()) as AppInformation;
      });
    // Переключатель отрисовывается до загрузки настроек: ждём состояние из данных страницы.
    await this.checkCheckbox(this.displayPhoneCheckbox, { not: !body.displayPhoneInEmails });
    return body;
  }

  /**
   * Меню 3dot блока OVERVIEW → "Edit information" → номер "Contact phone" → "Save".
   * @param national Номер без кода страны.
   * @param onPrevious Получает номер, бывший в поле, до нажатия "Save" (для Cleanup).
   */
  async savePhone(national: string, onPrevious?: (previous: string) => void): Promise<void> {
    await this.click(this.overviewPanel.locator('app-panel-action-bar app-context-menu'));
    await this.click(
      this.page
        .locator('.dropdown-container app-context-menu-item')
        .filter({ hasText: data.appInformation.editInformationOption }),
    );
    // Поля формы появляются только после загрузки данных компании (имя техника непустое).
    await this.checkValue(this.page.locator('app-company-edit input[name="name"]'), /\S/);
    await this.waitFor(this.phoneInput);
    onPrevious?.((await this.phoneInput.inputValue()).trim());
    await this.fill(this.phoneInput, national);
    const saved = this.startApiWait('PUT', data.appInformation.api);
    await this.click(this.saveButton);
    await test.step(`Дождаться сохранения [путь=${data.appInformation.api}]`, () => saved);
    await this.waitFor(this.page.locator('app-company-edit'), 'detached');
  }

  /**
   * Переключает "Display phone in emails" и дожидается сохранения состояния.
   * @param enabled Требуемое состояние.
   */
  async setDisplayPhone(enabled: boolean): Promise<void> {
    if ((await this.displayPhoneCheckbox.isChecked()) === enabled) return;
    const saved = this.page.waitForResponse(
      (response: Response) =>
        response.request().method() !== 'GET' &&
        new URL(response.url()).pathname
          .toLowerCase()
          .includes(data.appInformation.displayPhoneApi.toLowerCase()),
      { timeout: data.pageLoadTimeoutMs },
    );
    saved.catch(() => undefined);
    await this.click(this.displayPhoneSlider);
    const response = await saved;
    if (!response.ok())
      throw new Error(
        `Переключатель не сохранён: ${new URL(response.url()).pathname} → ${response.status()}`,
      );
    await this.checkCheckbox(this.displayPhoneCheckbox, { not: !enabled });
  }

  /**
   * Preconditions на странице Technician App Information: записывает support email, телефон
   * и переключатель, задаёт "Contact phone" +12025550195 и включает "Display phone in emails".
   */
  async prepareAppInformation(): Promise<void> {
    const info = await this.openAppInformation();
    if (!info.supportEmail) throw new Error('У техника A нет support email');
    this.supportEmail = info.supportEmail.trim().toLowerCase();
    this.originalDisplayPhone = !!info.displayPhoneInEmails;
    const full = info.phone ?? '';
    const { contactPhone } = data;
    if (full === contactPhone.full) {
      test.info().annotations.push({
        type: 'prep',
        description: `"Contact phone" техника A уже ${contactPhone.full} — Cleanup его не меняет`,
      });
    } else {
      await this.savePhone(contactPhone.national, (national) => {
        this.originalPhone = { national, full };
      });
      const saved = await this.openAppInformation();
      await this.checkEqual(saved.phone, contactPhone.full, '"Contact phone" техника A');
    }
    await this.setDisplayPhone(true);
  }

  /**
   * Cleanup на странице Technician App Information: возвращает телефон и переключатель.
   */
  async restoreAppInformation(): Promise<void> {
    if (this.originalDisplayPhone === undefined) return;
    const info = await this.openAppInformation();
    const original = this.originalPhone;
    if (original?.national && info.phone !== original.full) {
      await this.savePhone(original.national);
      await this.openAppInformation();
    }
    await this.setDisplayPhone(this.originalDisplayPhone);
    this.originalPhone = undefined;
    this.originalDisplayPhone = undefined;
  }

  /**
   * Находит письма, адресованные технику B (любая тема), начиная с суток до начала теста.
   * @returns Письма технику B.
   */
  async findRecipientMails(): Promise<MailMessage[]> {
    return this.mailbox.findMails({
      recipient: this.recipientEmail,
      since: new Date(this.caseStartedAt.getTime() - data.mail.lookbackMs),
    });
  }

  /**
   * Читает ключи уже полученных писем технику B.
   * @returns Ключи писем (папка и UID).
   */
  async readRecipientMailKeys(): Promise<Set<string>> {
    return test.step(`Прочитать письма технику B [техник=${data.recipientForm.name}]`, async () => {
      const mails = await this.retryImap(() => this.findRecipientMails());
      return new Set(mails.map((mail) => `${mail.folder}:${mail.uid}`));
    });
  }

  /**
   * Шаг 2: дожидается нового письма о шаринге технику B (точную тему проверяет пункт 1.1).
   * Прочие новые письма технику B пропускаются: вместе с шарой без uses стенд отправляет ещё
   * письмо "You ran out of uses for …", и оно может прийти раньше письма о шаринге.
   * @param known Ключи писем, полученных до шага 1.
   * @returns Новое письмо о шаринге.
   */
  async waitForRecipientMail(known: Set<string>): Promise<MailMessage> {
    return test.step(`Дождаться письма технику B по IMAP [ожидание_мс=${data.mail.waitMs}]`, async () => {
      const deadline = Date.now() + data.mail.waitMs;
      for (;;) {
        const mails = await this.retryImap(() => this.findRecipientMails());
        const fresh = mails.filter((mail) => !known.has(`${mail.folder}:${mail.uid}`));
        const mail = fresh.find((item) => SHARE_SUBJECT.test(item.subject.trim()));
        if (mail) return mail;
        if (Date.now() >= deadline)
          throw new Error(
            `Письмо о шаринге технику B не пришло за ${data.mail.waitMs} мс; новые письма: ` +
              (fresh.map((item) => `"${item.subject.trim()}"`).join(', ') || 'нет'),
          );
        await delay(data.mail.pollIntervalMs);
      }
    });
  }

  /**
   * Удаляет письма, адресованные технику B, из ящика.
   */
  async deleteRecipientMails(): Promise<void> {
    if (!this.recipientEmail) return;
    await test.step(`Очистить ящик от писем технику B [техник=${data.recipientForm.name}]`, async () => {
      await this.retryImap(async () => this.mailbox.deleteMails(await this.findRecipientMails()));
    });
  }

  /**
   * Preconditions техника A: вход, нет шар технику B и его писем, настройки Technician App
   * Information, стартовая вкладка "INFO" профиля "AAT-REAL ECM only".
   * @param recipientEmail Email подготовленного техника B.
   */
  async prepareShareMailCase(recipientEmail: string): Promise<void> {
    this.recipientEmail = recipientEmail;
    await this.logIn();
    this.loggedIn = true;
    // Шар техника A для техника B быть не должно: остатки прервавшегося прогона удаляются.
    this.sharesCreated = true;
    await this.deleteRecipientShares();
    await this.deleteRecipientMails();
    await this.prepareAppInformation();
    await this.openProfileInfo(data.startProfile.id);
  }

  /**
   * Cleanup: "Delete shares" в записи техника B, исходные телефон и переключатель,
   * удаление писем технику B.
   */
  async cleanUpShareMailCase(): Promise<void> {
    if (!this.loggedIn) return;
    const errors: unknown[] = [];
    const steps = [
      async () => {
        // Уход со страницы: иначе ожидание списка шар поймает ответ старой страницы без тела.
        await this.openRoute(shareData.routes.calIdRoot);
        // Шара могла создаться, даже если ответ "Share" не дождались: решает список SHARED BY ME.
        this.sharesCreated = true;
        await this.deleteRecipientShares();
      },
      () => this.restoreAppInformation(),
      () => this.deleteRecipientMails(),
    ];
    for (const step of steps) {
      try {
        await step();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length) throw new AggregateError(errors, `Cleanup ${data.caseId} failed`);
  }

  /**
   * Шаг 1: 3dot профиля → "Share with technician" → Email техника B → "Next" → "Next" при
   * выбранном Cal ID → отметка профилей → "Next" → "Share" на шаге "4. ADD USES".
   * @param run Прогон кейса.
   */
  async submitProfilesShare(run: ShareMailRun): Promise<void> {
    await this.openProfileInfo(data.startProfile.id);
    await this.openShareWizard();
    await this.fillTechnicianEmail(this.recipientEmail);
    await this.waitFor(this.nextButton.and(this.page.locator(':not(.disabled)')));
    await this.submitNextStep('GET', shareData.api.availableCalIds);

    // Список Cal ID и отметка исходного Cal ID отрисовываются после ответа: состояние читается после них.
    const calId = this.getCalIdItem(data.calId);
    await this.waitFor(calId);
    await this.waitFor(this.calIdCheckmarks.first());
    await this.waitFor(this.globalSpinner, 'hidden');
    const checkmark = calId.locator('.wizard-row__checkmark img:visible');
    if (!(await checkmark.count())) await this.click(calId);
    await this.waitFor(checkmark);
    await this.submitNextStep('POST', shareData.api.availableProfiles);
    // Исходный профиль отмечен по умолчанию: ждём отметку до чтения состояния чекбоксов.
    await this.waitFor(this.getTreeProfile(data.startProfile.name));
    await this.checkClass(this.getTreeProfile(data.startProfile.name), CHECKED_CLASS);
    await this.waitFor(this.globalSpinner, 'hidden');

    for (const name of run.profiles) {
      const row = this.getTreeProfile(name);
      await this.scrollToRow(row);
      if (!(await this.getTreeCheckboxInput(row).isChecked()))
        await this.click(this.getTreeCheckbox(row));
      await this.checkClass(row, CHECKED_CLASS);
    }
    await this.submitNextStep('POST', shareData.api.uses);
    await this.checkText(this.activeBreadcrumb, buildExactText(shareData.stepTitles.uses));
    await this.submitShareCreation();
    await this.waitFor(this.wizard, 'detached');
  }

  /**
   * Проверяет письмо прогона (пункты 1.1–2.3) и ссылки на профили в сессии техника B (3.1).
   * @param run Прогон кейса.
   * @param mail Письмо прогона.
   * @param recipient Техник B.
   * @param deferLastLink Не проверять последнюю ссылку (её проверяет итоговый ассерт сценария).
   * @returns Последняя ссылка письма.
   */
  async checkMail(
    run: ShareMailRun,
    mail: MailMessage,
    recipient: ShareMailRecipientTechnician,
    deferLastLink: boolean,
  ): Promise<MailProfileLink | undefined> {
    const { expected } = data;
    // 1.1: тема письма.
    await this.checkEqual(
      mail.subject.trim(),
      run.subject,
      `${run.label}: тема письма`,
      expected.subject,
    );

    // 2.1: Reply-To — support email техника A (адрес не выводится в отчёт).
    await this.checkEqual(
      parseAddress(mail.replyTo) === this.supportEmail,
      true,
      `${run.label}: Reply-To письма совпадает с support email техника A`,
      expected.replyTo,
    );

    // 2.2: имена расшаренных профилей.
    const links = readProfileLinks(mail.html);
    await this.checkDeepEqual(
      links.map((link) => link.name).sort(),
      [...run.profiles].sort(),
      `${run.label}: имена профилей в письме`,
      expected.profileNames,
    );

    // 2.3: контакты техника A — support email и телефон.
    const contacts = readContactsText(mail.html);
    await this.checkEqual(
      contacts.toLowerCase().includes(this.supportEmail),
      true,
      `${run.label}: в контактах письма указан support email техника A`,
      expected.contacts,
    );
    const phone = /\bcall\s+(\+?[\d\s().-]*\d)/i.exec(contacts)?.[1]?.replace(/[^\d+]/g, '');
    await this.checkEqual(
      phone,
      data.contactPhone.full,
      `${run.label}: телефон в контактах письма`,
      expected.contacts,
    );

    // Шаг 3 / 3.1: каждое имя открывает страницу профиля с этим именем
    // (последнюю ссылку последнего прогона сценарий проверяет итоговым ассертом).
    const checked = deferLastLink ? links.slice(0, -1) : links;
    for (const link of checked) await this.checkProfileLink(recipient, link, expected.profileLinks);
    return links.at(-1);
  }

  /**
   * Шаг 3: открывает ссылку профиля из письма в сессии техника B и проверяет страницу (3.1).
   * @param recipient Техник B.
   * @param link Имя профиля и адрес ссылки.
   * @param expectedResult Текст пункта 3.1 для итоговой проверки.
   */
  async checkProfileLink(
    recipient: ShareMailRecipientTechnician,
    link: MailProfileLink,
    expectedResult: string,
  ): Promise<void> {
    await recipient.openMailLink(link.href, link.name);
    await this.checkUrl(recipient.page, PROFILE_URL, {}, data.expected.profileLinks);
    await this.checkText(
      recipient.profileBreadcrumbName,
      buildExactText(link.name),
      expectedResult,
    );
  }

  /**
   * Перед вторым прогоном: удаляет шару первого прогона ("Delete shares" → "Delete") и его письмо.
   */
  async removePreviousRun(): Promise<void> {
    await this.openRoute(shareData.routes.calIdRoot);
    await this.deleteRecipientShares();
    await this.deleteRecipientMails();
  }

  /**
   * Прогон кейса: шаг 1 (шаринг), шаг 2 (письмо) и проверки 1.1–3.1.
   * @param run Прогон кейса.
   * @param recipient Техник B.
   * @param deferLastLink Не проверять последнюю ссылку (её проверяет итоговый ассерт сценария).
   * @returns Последняя ссылка письма.
   */
  async checkShareRun(
    run: ShareMailRun,
    recipient: ShareMailRecipientTechnician,
    deferLastLink: boolean,
  ): Promise<MailProfileLink | undefined> {
    return test.step(`Выполнить прогон кейса [прогон=${run.label}, профили=${run.profiles.join(', ')}]`, async () => {
      const known = await this.readRecipientMailKeys();
      // Шаг 1.
      await this.submitProfilesShare(run);
      // Шаг 2.
      const mail = await this.waitForRecipientMail(known);
      // Шаг 3 и пункты 1.1–3.1.
      return this.checkMail(run, mail, recipient, deferLastLink);
    });
  }

  /**
   * Сценарий AA-900095-001: прогон 1 — шаринг одного профиля, прогон 2 — двух профилей
   * технику B; письмо о шаринге и ссылки на профили (пункты 1.1, 2.1, 2.2, 2.3, 3.1).
   * @param fixtures Подготовленные техник A, техник B и текст итогового пункта.
   */
  static async checkShareMails({
    shareMailPage: page,
    shareMailRecipient: recipient,
    expectedResult,
  }: ShareMailFixtures): Promise<void> {
    const { first: firstRun, second: secondRun } = data.runs;
    await page.checkShareRun(firstRun, recipient, false);
    await page.removePreviousRun();
    const lastLink = await page.checkShareRun(secondRun, recipient, true);
    if (!lastLink) throw new Error(`${secondRun.label}: в письме нет ссылок на профили`);
    // Шаг 3 / 3.1 для последней ссылки второго прогона — итоговый ассерт.
    await recipient.openMailLink(lastLink.href, lastLink.name);
    await page.checkUrl(recipient.page, PROFILE_URL, {}, data.expected.profileLinks);
    await page.checkText(
      recipient.profileBreadcrumbName,
      buildExactText(lastLink.name),
      expectedResult,
    );
  }
}
