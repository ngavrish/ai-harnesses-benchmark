import { expect, test } from '@playwright/test';
import { BLOCK_EXPIRY as data } from '../testdata/blockExpiry.js';
import { LOGIN_UNBLOCK as unblock } from '../testdata/loginUnblock.js';
import { LoginUnblockPage } from './LoginUnblockPage.js';

type BlockExpiryFixtures = Parameters<
  Parameters<typeof import('../testdata/blockExpiryFixtures.js').test>[2]
>[0];

/**
 * Страница входа и портал техника кейса AA-900023-002 в браузере теста.
 * Preconditions (как в AA-900025-001): подтверждённый техник выбрал портал техника, вышел через меню
 * пользователя и заблокирован десятью неверными паролями "Wrong900023-2!"; время открытия страницы
 * блокировки записывается. Сценарий ждёт 24 часа, опрашивая статус в админке, и входит снова.
 */
export class BlockExpiryPage extends LoginUnblockPage {
  /** Время открытия страницы "Your login is temporarily blocked" (мс с эпохи). */
  blockedAt = 0;
  /** Время первого чтения статуса "Active" в админке (мс с эпохи). */
  firstActiveAt?: number;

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
   * Неверный пароль Preconditions кейса.
   * @returns "Wrong900023-2!".
   */
  override get wrongPassword(): string {
    return data.wrongPassword;
  }

  /**
   * Вводит неверный пароль десять раз и записывает время открытия страницы блокировки
   * как время начала блокировки.
   */
  override async submitWrongPasswords(): Promise<void> {
    await super.submitWrongPasswords();
    this.blockedAt = Date.now();
    await test.info().attach('Время начала блокировки', {
      body: new Date(this.blockedAt).toISOString(),
    });
  }

  /**
   * Шаг 1: опрашивает статус в админке, пока с начала блокировки не пройдут 24 часа и статус не
   * станет "Active" (не дольше 24 часов и запаса); записывает момент первого статуса "Active".
   * Итог фиксирует проверка 1.1.
   * @returns Последний прочитанный статус.
   */
  waitForBlockExpiry(): Promise<string> {
    return test.step(`Дождаться истечения блокировки [длительность_мс=${data.blockDurationMs}, интервал_мс=${data.statusPollIntervalMs}]`, async () => {
      let status = '';
      const deadline = this.blockedAt + data.blockDurationMs + data.expiryGraceMs;
      await expect
        .poll(
          async () => {
            status = await this.readAdminStatus();
            const active = unblock.texts.active.test(status);
            if (active && this.firstActiveAt === undefined) this.firstActiveAt = Date.now();
            return active && Date.now() - this.blockedAt >= data.blockDurationMs;
          },
          {
            timeout: Math.max(deadline - Date.now(), data.statusPollIntervalMs),
            intervals: [data.statusPollIntervalMs],
          },
        )
        .toBe(true)
        .catch(() => undefined);
      return status;
    });
  }

  /**
   * Считает, сколько прошло от начала блокировки до первого статуса "Active".
   * @returns Длительность в мс или -1, если статус "Active" не наблюдался.
   */
  readActiveDelayMs(): number {
    return this.firstActiveAt === undefined ? -1 : this.firstActiveAt - this.blockedAt;
  }

  /**
   * Сценарий AA-900023-002: через 24 часа статус "Blocked" автоматически меняется на "Active";
   * вход с правильным паролем создаёт сессию и открывает ранее выбранный портал техника и "Customers".
   * @param fixtures Подготовленная страница кейса и текст ожидаемого результата.
   */
  static async checkBlockExpiry({
    blockExpiryPage: login,
    expectedResult,
  }: BlockExpiryFixtures): Promise<void> {
    // Шаг 1: дождаться истечения 24 часов с момента блокировки.
    const status = await login.waitForBlockExpiry();
    await login.checkPattern(
      status,
      unblock.texts.active,
      'Статус пользователя в админке после 24 часов',
      data.expected.statusActive,
    );
    await login.checkMinimum(
      login.readActiveDelayMs(),
      data.blockDurationMs,
      'Время от блокировки до статуса "Active", мс',
      data.expected.statusActive,
    );
    await login.checkBelow(
      login.readActiveDelayMs(),
      data.blockDurationMs + data.expiryGraceMs,
      'Время от блокировки до статуса "Active", мс',
      data.expected.statusActive,
    );

    // Шаг 2: ввести Email на странице "LOG IN TO EZ LYNK".
    await login.openLoginPage();
    await login.fill(login.loginEmailInput, login.caseEmail, { sensitive: true });
    await login.checkTextContains(
      login.pageHeader,
      unblock.texts.loginHeader,
      data.expected.loginForm,
    );
    await login.checkVisibility(
      [login.loginEmailInput, login.loginPasswordInput, login.logInButton],
      data.expected.loginForm,
    );

    // Шаги 3–4: ввести пароль и нажать "Log in".
    await login.fill(login.loginPasswordInput, unblock.credentials.password, { sensitive: true });
    await login.submitRelogin();
    await login.checkEqual(
      await login.readSessionActive(),
      true,
      'Аутентифицированная сессия логина кейса',
      data.expected.session,
    );
    await login.checkUrl(login.page, unblock.routes.customers, {}, expectedResult);
    await login.checkVisibility(login.customersList, expectedResult);
    await login.checkText(login.portalTitle, unblock.texts.technicianPortalTitle, expectedResult);
  }
}
