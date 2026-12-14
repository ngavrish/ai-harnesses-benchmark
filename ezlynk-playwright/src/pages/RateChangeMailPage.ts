import { test, type Locator, type Page } from '@playwright/test';
import { setTimeout as delay } from 'node:timers/promises';
import { ImapInbox, type MailMessage } from '../api/ImapInbox.js';
import { cleanUpAll } from '../testdata/cleanup.js';
import { RATE_CHANGE_MAIL as data } from '../testdata/rateChangeMail.js';
import { EcuProfileSharedRateChangePage } from './EcuProfileSharedRateChangePage.js';
import type { ProfileUnshareRecipientTechnician } from './ProfileUnshareRecipientTechnician.js';
import { ShareMailProfilesPage } from './ShareMailProfilesPage.js';

type RateChangeMailFixtures = Parameters<
  Parameters<typeof import('../testdata/rateChangeMailFixtures.js').test>[2]
>[0];

/**
 * Формирует регулярное выражение точного совпадения текста.
 * @param text Ожидаемый текст.
 * @returns Регулярное выражение с экранированными спецсимволами.
 */
function buildExactText(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}

/**
 * Заменяет HTML-сущности в тексте письма.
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
 * Переводит HTML письма в текст без разметки и комментариев.
 * @param html HTML письма.
 * @returns Текст с одиночными пробелами.
 */
function convertHtmlToText(html: string): string {
  return decodeEntities(html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Извлекает адрес из заголовка вида "Имя <адрес>" или "адрес".
 * @param header Значение заголовка.
 * @returns Адрес в нижнем регистре.
 */
function parseAddress(header: string): string {
  return (/<([^>]+)>/.exec(header)?.[1] ?? header).trim().toLowerCase();
}

/**
 * Читает адрес кнопки "Open EZ LYNK web app" из HTML письма.
 * @param html HTML письма.
 * @returns Адрес ссылки; пустая строка, если кнопки нет.
 */
function readButtonHref(html: string): string {
  const label = data.buttonText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`<a\\s[^>]*?href="([^"]+)"[^>]*>\\s*${label}\\s*</a>`).exec(html);
  return decodeEntities(match?.[1] ?? '');
}

/**
 * Профиль "AAT-REAL ECMTCM public" техника A (столбец "Rate" PUBLIC папки Cal ID), настройки
 * Technician App Information и письмо технику B о смене рейт-тега в ящике IMAP (AA-900096-001).
 */
export class RateChangeMailPage extends EcuProfileSharedRateChangePage {
  /** Страница Technician App Information техника A (телефон и "Display phone in emails"). */
  private readonly appInformation: ShareMailProfilesPage;
  /** Почтовый ящик IMAP, куда приходят письма технику B. */
  private readonly mailbox = new ImapInbox({
    host: data.readEnv('MAIL_IMAP_HOST'),
    user: data.readEnv('MAIL_IMAP_USER'),
    password: data.readEnv('MAIL_IMAP_PASSWORD'),
  });
  /** Подтверждённый support email техника A. */
  private supportEmail = '';
  /** Имя компании техника A ("Name displayed"). */
  private companyName = '';
  /** Ключи писем о смене рейт-тега, полученных до шага 1. */
  private knownMails = new Set<string>();
  /** Письма этого прогона: Cleanup удаляет только их. */
  private readonly runMails: MailMessage[] = [];

  /**
   * Связывает страницу кейса с браузерной страницей техника A.
   * @param page Браузерная страница теста.
   * @param repeatIndex Номер повтора теста.
   */
  constructor(page: Page, repeatIndex: number) {
    super(page);
    this.appInformation = new ShareMailProfilesPage(page, repeatIndex);
  }

  /**
   * Находит строки рейт-тегов страницы шары Cal ID у техника B.
   * @param recipient Техник B.
   * @param tag Название рейт-тега.
   * @returns Локатор строки рейт-тега.
   */
  findRecipientRateRow(recipient: ProfileUnshareRecipientTechnician, tag: string): Locator {
    return recipient.page.locator('app-sharing-profiles-list app-table-body-row').filter({
      has: recipient.page.locator('app-rate-label-name', { hasText: buildExactText(tag) }),
    });
  }

  /**
   * Находит строку профиля кейса в окне "ECU PROFILES SHARED WITH ME" техника B.
   * @param recipient Техник B.
   * @returns Локатор имени профиля.
   */
  findRecipientModalProfile(recipient: ProfileUnshareRecipientTechnician): Locator {
    return recipient.page
      .locator('app-ecu-profiles-shared-with-me .share-ecu-profiles-and-folders-table__name')
      .filter({ hasText: buildExactText(data.profileName) });
  }

  /**
   * Ищет письма технику B с темой о смене рейт-тега профиля кейса.
   * @returns Найденные письма.
   */
  async findRateMails(): Promise<MailMessage[]> {
    return this.appInformation.retryImap(() =>
      this.mailbox.findMails({
        recipient: data.readEnv('TECH_B_EMAIL'),
        subject: data.buildSubject(this.companyName),
        since: new Date(Date.now() - 86_400_000),
      }),
    );
  }

  /**
   * Preconditions: вход техником A, шара профиля технику B, рейт-тег "Unrated", "Contact phone"
   * и включённый "Display phone in emails", известные письма; стартовая страница — PUBLIC папка Cal ID.
   */
  async prepareRateChangeMailCase(): Promise<void> {
    await this.prepareSharedRateChangeCase();
    await this.appInformation.prepareAppInformation();
    const info = await this.appInformation.openAppInformation();
    if (!info.supportEmail) throw new Error('У техника A нет support email');
    this.supportEmail = info.supportEmail.trim().toLowerCase();
    this.companyName = (
      (await this.appInformation.getOverviewValue(data.nameDisplayedLabel).textContent()) ?? ''
    ).trim();
    if (!this.companyName) throw new Error('Не прочитано "Name displayed" техника A');
    const mails =
      await test.step(`Прочитать письма технику B [тема=${data.buildSubject(this.companyName)}]`, () =>
        this.findRateMails());
    this.knownMails = new Set(mails.map((mail) => `${mail.folder}:${mail.uid}`));
    await this.openCaseFolder();
  }

  /**
   * Cleanup: рейт-тег "Unrated", шара (если создана подготовкой), исходные телефон и
   * переключатель, удаление писем этого прогона.
   */
  async restoreRateChangeMailCase(): Promise<void> {
    await cleanUpAll([
      () => this.restoreSharedRateChangeCase(),
      () => this.appInformation.restoreAppInformation(),
      async () => {
        // Письмо могло прийти после ошибки теста: ищем ещё раз новые письма прогона.
        if (!this.companyName) return;
        const fresh = (await this.findRateMails()).filter(
          (mail) => !this.knownMails.has(`${mail.folder}:${mail.uid}`),
        );
        const mails = [...this.runMails, ...fresh].filter(
          (mail, index, all) =>
            all.findIndex((item) => item.folder === mail.folder && item.uid === mail.uid) === index,
        );
        await test.step(`Очистить ящик от писем прогона [количество=${mails.length}]`, () =>
          this.appInformation.retryImap(() => this.mailbox.deleteMails(mails)));
      },
    ]);
  }

  /**
   * Шаг 1: плашка "Unrated" → тоггл "Rate A" → "Confirm" в окне подтверждения.
   */
  async submitRateChange(): Promise<void> {
    await this.click(this.currentRate);
    await this.waitFor(this.openedRatesDropdown);
    const saved = this.startRateTagWait();
    await this.click(this.getRateToggle(data.newRate));
    await this.click(this.confirmModalButton);
    const response = await saved();
    await this.checkEqual(response.ok(), true, 'смена рейт-тега принята стендом');
    await this.waitFor(this.currentRate.filter({ hasText: buildExactText(data.newRate) }));
  }

  /**
   * Шаг 2: дожидается нового письма технику B о смене рейт-тега профиля кейса.
   * @returns Новое письмо; undefined, если оно не пришло за время ожидания.
   */
  async waitForRateMail(): Promise<MailMessage | undefined> {
    return test.step(`Дождаться письма технику B по IMAP [ожидание_мс=${data.mail.waitMs}]`, async () => {
      const deadline = Date.now() + data.mail.waitMs;
      for (;;) {
        const fresh = (await this.findRateMails()).filter(
          (mail) => !this.knownMails.has(`${mail.folder}:${mail.uid}`),
        );
        this.runMails.push(...fresh);
        fresh.forEach((mail) => this.knownMails.add(`${mail.folder}:${mail.uid}`));
        const mail =
          this.runMails.find((item) => convertHtmlToText(item.html).includes(data.newRate)) ??
          this.runMails.at(0);
        if (mail || Date.now() >= deadline) return mail;
        await delay(data.mail.pollIntervalMs);
      }
    });
  }

  /**
   * Шаг 3: техник B нажимает "Open EZ LYNK web app" и дожидается страницы стенда.
   * @param recipient Техник B.
   * @param href Адрес кнопки из письма.
   */
  async openMailButton(recipient: ProfileUnshareRecipientTechnician, href: string): Promise<void> {
    await test.step(`Открыть кнопку письма [кнопка=${data.buttonText}]`, async () => {
      await recipient.page.goto(href, { timeout: data.pageLoadTimeoutMs });
      await recipient.page.waitForURL(
        (url) => url.origin === new URL(data.readEnv('WEB_BASE_URL')).origin,
        { timeout: data.pageLoadTimeoutMs, waitUntil: 'commit' },
      );
    });
  }

  /**
   * Сценарий AA-900096-001: смена рейт-тега "Unrated" → "Rate A" расшаренного профиля, письмо
   * технику B (пункты 1.1, 2.1, 2.2, 2.3) и кнопка письма в сессии техника B (3.1).
   * @param fixtures Подготовленные техник A, техник B и текст пункта 3.1.
   */
  static async checkRateChangeMail({
    rateChangeMailPage: page,
    rateChangeMailRecipient: recipient,
    expectedResult,
  }: RateChangeMailFixtures): Promise<void> {
    const { expected } = data;
    // Шаг 1.
    await page.submitRateChange();

    // Шаг 2. Проверка 1.1: технику B пришло письмо о смене рейт-тега с темой по уточнению.
    const mail = await page.waitForRateMail();
    await page.checkEqual(
      mail?.subject.trim(),
      data.buildSubject(page.companyName),
      'тема нового письма технику B',
      expected.mailReceived,
    );
    if (!mail) throw new Error('Письмо технику B не пришло');
    const text = convertHtmlToText(mail.html);

    // Проверка 2.1: Reply-To — support email техника A (адрес не выводится в отчёт).
    await page.checkEqual(
      parseAddress(mail.replyTo) === page.supportEmail,
      true,
      'Reply-To письма совпадает с support email техника A',
      expected.replyTo,
    );

    // Проверка 2.2: профиль, старый и новый рейт-теги.
    await page.checkEqual(
      text.includes(data.profileName),
      true,
      `в письме указан профиль ${data.profileName}`,
      expected.rates,
    );
    await page.checkEqual(
      text.includes(data.initialRate),
      true,
      `в письме указан старый рейт-тег ${data.initialRate}`,
      expected.rates,
    );
    await page.checkEqual(
      text.includes(data.newRate),
      true,
      `в письме указан новый рейт-тег ${data.newRate}`,
      expected.rates,
    );

    // Проверка 2.3: контакты техника A — support email и телефон.
    const start = text.indexOf(data.contactsLead);
    const contacts = start < 0 ? '' : text.slice(start);
    await page.checkEqual(
      contacts.toLowerCase().includes(page.supportEmail),
      true,
      'в контактах письма указан support email техника A',
      expected.contacts,
    );
    const phone = /\bcall\s+(\+?[\d\s().-]*\d)/i.exec(contacts)?.[1]?.replace(/[^\d+]/g, '');
    await page.checkEqual(
      phone,
      data.contactPhone,
      'телефон в контактах письма',
      expected.contacts,
    );

    // Шаг 3: кнопка "Open EZ LYNK web app" в сессии техника B.
    const href = readButtonHref(mail.html);
    if (!href) throw new Error(`В письме нет кнопки ${data.buttonText}`);
    await page.openMailButton(recipient, href);

    // Проверка 3.1: страница шары Cal ID, профиль в строке рейт-тега "Rate A".
    await page.checkUrl(recipient.page, data.sharePageUrl, {}, expectedResult);
    const rateRow = page.findRecipientRateRow(recipient, data.newRate);
    await page.checkVisibility(rateRow, expectedResult);
    await page.click(rateRow.locator('app-truncate-text'));
    await page.checkVisibility(page.findRecipientModalProfile(recipient), expectedResult);
  }
}
