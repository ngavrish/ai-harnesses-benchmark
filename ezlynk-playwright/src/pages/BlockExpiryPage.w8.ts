import { expect, test } from '@playwright/test';
import { BLOCK_EXPIRY as data } from '../testdata/blockExpiry.w8.js';
import { LOGIN_UNBLOCK as login } from '../testdata/loginUnblock.js';
import { createRunEmail } from '../testdata/runData.js';
import { LoginUnblockPage } from './LoginUnblockPage.w8.js';

type BlockExpiryFixtures = Parameters<
  Parameters<typeof import('../testdata/blockExpiryFixtures.w8.js').test>[2]
>[0];

/** Итог ожидания шага 1: последний статус и моменты первого "Active". */
type BlockExpiryResult = {
  status: string;
  /** Первый "Active" после 24 часов (Date.now) или undefined. */
  activeAt?: number;
  /** Первый "Active" раньше 24 часов (Date.now) или undefined. */
  earlyActiveAt?: number;
};

/**
 * Логин кейса AA-900023-002 в браузере теста. Preconditions те же, что в AA-900025-001
 * (портал техника, выход, десять неверных паролей), но со своим Email, данными техника и паролем;
 * сценарий ждёт автоматического снятия блокировки через 24 часа и входит с правильным паролем.
 */
export class BlockExpiryPage extends LoginUnblockPage {
  /** Момент открытия страницы "Your login is temporarily blocked" (Date.now). */
  blockedAt = 0;

  /**
   * Метка адреса кейса.
   * @returns Метка без "+".
   */
  override get emailTag(): string {
    return data.emailTag;
  }

  /**
   * Данные формы "Fill in to complete the registration" из Preconditions кейса.
   * @returns "Name displayed" и "Contact phone".
   */
  override get technician(): { name: string; phone: string } {
    return data.technician;
  }

  /**
   * Неверный пароль кейса.
   * @returns Пароль из Preconditions.
   */
  override get wrongPassword(): string {
    return data.wrongPassword;
  }

  /**
   * Строит новый адрес кейса с меткой прогона: заблокированный на 24 часа логин не переиспользуется.
   * @param suffix Номер повтора (1 — без номера).
   * @returns Email кейса.
   */
  override buildEmail(suffix: number): string {
    return createRunEmail(suffix > 1 ? `${data.emailTag}-${suffix}` : data.emailTag);
  }

  /** Блокирует логин десятью неверными паролями и записывает время открытия страницы блокировки. */
  override async submitWrongPasswords(): Promise<void> {
    await super.submitWrongPasswords();
    this.blockedAt = Date.now();
    await test.step(`Запомнить время начала блокировки [время=${new Date(this.blockedAt).toISOString()}]`, async () => {
      await test.info().attach('Время начала блокировки', {
        body: new Date(this.blockedAt).toISOString(),
      });
    });
  }

  /**
   * Шаг 1: опрашивает статус пользователя в админке каждые 10 минут, пока не истекут 24 часа
   * с момента блокировки и статус не станет "Active" (не дольше 24 часов + запас).
   * @returns Последний статус и моменты первого "Active".
   */
  waitForBlockExpiry(): Promise<BlockExpiryResult> {
    const expiresAt = this.blockedAt + data.blockDurationMs;
    return test.step(`Дождаться истечения блокировки [часы=${data.blockDurationMs / data.hourMs}, ожидается=${login.texts.active}]`, async () => {
      const result: BlockExpiryResult = { status: '' };
      await expect
        .poll(
          async () => {
            result.status = await this.readAdminStatus();
            const now = Date.now();
            if (!login.texts.active.test(result.status)) return false;
            if (now < expiresAt) {
              result.earlyActiveAt ??= now;
              return false;
            }
            result.activeAt ??= now;
            return true;
          },
          {
            // Таймаут 0 у expect.poll означает «без ограничения», поэтому не меньше 1 мс.
            timeout: Math.max(expiresAt + data.graceMs - Date.now(), 1),
            intervals: [data.pollIntervalMs],
          },
        )
        .toBe(true)
        .catch(() => undefined);
      return result;
    });
  }

  /**
   * Сценарий AA-900023-002: через 24 часа после блокировки статус автоматически становится "Active";
   * вход с правильным паролем создаёт сессию и открывает ранее выбранный портал техника и "Customers".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkBlockExpiry({
    blockExpiryPage: page,
    expectedResult,
  }: BlockExpiryFixtures): Promise<void> {
    // Шаг 1: дождаться истечения 24 часов с момента блокировки.
    const expiry = await page.waitForBlockExpiry();
    await page.checkPattern(
      expiry.status,
      login.texts.active,
      'Статус пользователя в админке после 24 часов',
      data.expected.statusActive,
    );
    await page.checkUndefined(
      expiry.earlyActiveAt === undefined
        ? undefined
        : (expiry.earlyActiveAt - page.blockedAt) / data.hourMs,
      'Часы до статуса "Active", если он наступил раньше 24 часов',
      data.expected.statusActive,
    );
    await page.checkBelow(
      ((expiry.activeAt ?? Number.POSITIVE_INFINITY) - page.blockedAt) / data.hourMs,
      (data.blockDurationMs + data.graceMs) / data.hourMs,
      'Часы от блокировки до автоматического статуса "Active"',
      data.expected.statusActive,
    );

    // Шаг 2: ввести Email на странице "LOG IN TO EZ LYNK".
    await page.openLoginPage();
    await page.fill(page.loginEmailInput, page.caseEmail, { sensitive: true });
    await page.checkTextContains(page.pageHeader, login.texts.loginHeader, data.expected.loginForm);
    await page.checkVisibility(
      [page.loginEmailInput, page.loginPasswordInput, page.logInButton],
      data.expected.loginForm,
    );

    // Шаги 3–4: ввести пароль и нажать "Log in".
    await page.fill(page.loginPasswordInput, login.credentials.password, { sensitive: true });
    await page.submitRelogin();
    await page.checkEqual(
      await page.readSessionActive(),
      true,
      'Аутентифицированная сессия логина кейса',
      data.expected.session,
    );
    await page.checkUrl(page.page, login.routes.customers, {}, expectedResult);
    await page.checkVisibility(page.customersList, expectedResult);
    await page.checkText(page.portalTitle, login.texts.technicianPortalTitle, expectedResult);
  }
}
