import { test as defineTest } from '../fixtures.w5-1.js';
import type { Page } from '@playwright/test';
import { SignUpPage } from '../pages/SignUpPage.w5-1.js';
import { OwnedLogin } from '../api/OwnedLogin.js';
export const registrationConfigured = Boolean(
  process.env.MAILPIT_BASE_URL && process.env.TEST_EMAIL_DOMAIN && process.env.WEB_BASE_URL,
);
export const registrationUnavailable = !registrationConfigured;
export const registrationWebUnavailable = !process.env.WEB_BASE_URL;

type RegistrationFixtures = {
  ownedLogin: OwnedLogin;
  signUpPage: SignUpPage;
  pendingRegistrationPage: Page;
  pendingSignUpPage: SignUpPage;
  registrationPage: SignUpPage;
  registeredLogin: OwnedLogin;
  confirmedLogin: OwnedLogin;
  accountState: 'new' | 'registered' | 'confirmed';
};
export const registrationTest = defineTest.extend<RegistrationFixtures>({
  accountState: ['new', { option: true }],
  /**
   * Создаёт объект страницы регистрации без навигации для работы со ссылкой подтверждения.
   * @param fixtures — Страница браузера и адрес стенда.
   * @param use — Выполняет тест с объектом регистрации.
   */
  registrationPage: async ({ page, config, registeredLogin, loginApi }, use) => {
    const signup = new SignUpPage(page, config.webBaseUrl!);
    signup.setRegistrationContext(registeredLogin, loginApi);
    await use(signup);
  },
  /**
   * Создаёт объект страницы для уже открытого экрана ожидания подтверждения.
   * @param fixtures — Страница после регистрации и адрес стенда.
   * @param use — Выполняет тест с экраном ожидания.
   */
  pendingSignUpPage: async ({ pendingRegistrationPage, config, ownedLogin, loginApi }, use) => {
    const signup = new SignUpPage(pendingRegistrationPage, config.webBaseUrl!);
    signup.setRegistrationContext(ownedLogin, loginApi);
    await use(signup);
  },
  /**
   * Заполняет регистрационную форму адресом и паролем выделенного тестового аккаунта с сокрытием значений в отчёте.
   * @param fixtures — Открытая форма и тестовый аккаунт.
   * @param use — Выполняет тест с заполненной формой.
   */
  signUpPage: async ({ signUpPage: signup, ownedLogin, loginApi }, use) => {
    signup.setRegistrationContext(ownedLogin, loginApi);
    await signup.fill(signup.getField('email'), ownedLogin.email, { sensitive: true });
    await signup.fill(signup.getField('password'), ownedLogin.password, { sensitive: true });
    await signup.fill(signup.getField('confirmPassword'), ownedLogin.password, { sensitive: true });
    await use(signup);
  },
  /**
   * Принимает оба юридических документа, отправляет регистрацию и ожидает письмо; заранее включает очистку созданного аккаунта.
   * @param fixtures — Форма регистрации, страница браузера и выделенный аккаунт.
   * @param use — Выполняет тест на экране ожидания подтверждения.
   */
  pendingRegistrationPage: async ({ signUpPage, page, ownedLogin }, use) => {
    // The pending screen relies on router state created by the legal wizard.
    await signUpPage.click(signUpPage.proceedButton);
    await signUpPage.checkVisibility(signUpPage.termsHeading);
    await signUpPage.waitFor(signUpPage.renderedLegalDocumentFrame);
    await signUpPage.scrollToBottom(signUpPage.legalDocumentContent);
    await signUpPage.click(signUpPage.acceptButton);
    await signUpPage.checkVisibility(signUpPage.privacyHeading);
    ownedLogin.enableAccountCleanup();
    await signUpPage.waitFor(signUpPage.renderedLegalDocumentFrame);
    await signUpPage.scrollToBottom(signUpPage.legalDocumentContent);
    await signUpPage.click(signUpPage.acceptButton);
    await signUpPage.checkVisibility(signUpPage.resendLink);
    await ownedLogin.inbox.waitForConfirmation();
    await use(page);
  },
  /**
   * Создаёт отдельный аккаунт и почтовый ящик для сценария, подготавливает нужное состояние и гарантирует очистку ресурсов после теста.
   * @param fixtures — Playwright, настройки стенда и требуемое состояние аккаунта.
   * @param use — Выполняет тест с выделенным аккаунтом.
   * @param info — Аннотации исходного сценария для идентификатора аккаунта.
   */
  ownedLogin: async ({ playwright, config, accountState }, use, info) => {
    const id = info.annotations.find((a) =>
      ['sourceCaseId', 'relatedCaseId'].includes(a.type),
    )?.description;
    if (!id || !registrationConfigured)
      throw new Error(
        'Registration needs a source case, WEB_BASE_URL, MAILPIT_BASE_URL, and TEST_EMAIL_DOMAIN',
      );
    const mailbox = await playwright.request.newContext();
    try {
      const account = await playwright.request.newContext();
      try {
        const login = new OwnedLogin(
          id,
          account,
          mailbox,
          config.webBaseUrl!,
          process.env.MAILPIT_BASE_URL!,
          process.env.TEST_EMAIL_DOMAIN!,
        );
        // Connectivity check precedes creation; cleanup also runs after partial setup failures.
        await login.inbox.getMessages();
        try {
          if (accountState !== 'new') {
            await login.register();
            await login.inbox.waitForConfirmation();
          }
          if (accountState === 'confirmed') await login.confirm();
          await use(login);
        } finally {
          await login.dispose();
        }
      } finally {
        await account.dispose();
      }
    } finally {
      await mailbox.dispose();
    }
  },
  /**
   * Регистрирует выделенный аккаунт через API и ожидает доставку письма подтверждения.
   * @param fixtures — Новый тестовый аккаунт.
   * @param use — Выполняет тест с зарегистрированным аккаунтом.
   */
  registeredLogin: async ({ ownedLogin }, use) => {
    await ownedLogin.register();
    await ownedLogin.inbox.waitForConfirmation();
    await use(ownedLogin);
  },
  /**
   * Подтверждает почтовый адрес зарегистрированного аккаунта перед выполнением теста.
   * @param fixtures — Зарегистрированный аккаунт с письмом подтверждения.
   * @param use — Выполняет тест с подтверждённым аккаунтом.
   */
  confirmedLogin: async ({ registeredLogin }, use) => {
    await registeredLogin.confirm();
    await use(registeredLogin);
  },
});
registrationTest.use({ trace: 'off', screenshot: 'off' });
export { expect } from '../fixtures.w5-1.js';
