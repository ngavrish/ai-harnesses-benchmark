/** Идентификаторы исходных сценариев чеклиста для заголовков и метаданных тестов. */
export const WEB_AUTH_CASES = {
  errorIcon: 'WEB-LOGIN-26',
  errorHover: 'WEB-LOGIN-27',
  errorPinned: 'WEB-LOGIN-28',
  recoveryTabs: 'WEB-FORGOTPASSWORD-60',
  emailPlaceholder: 'WEB-FORGOTPASSWORD-61',
  invalidEmail: 'WEB-FORGOTPASSWORD-62',
  defaultCountry: 'WEB-FORGOTPASSWORD-64',
  countrySelection: 'WEB-FORGOTPASSWORD-65',
  invalidPhone: 'WEB-FORGOTPASSWORD-66',
  phoneInputCharacters: 'WEB-FORGOTPASSWORD-67',
  demonstration: 'WEB-DEMO',
} as const;

/** Входные значения и технические ожидания сценариев, используемые внутри PageObject. */
export const WEB_AUTH = {
  nonEmptyMask: /\S/,
  invalidEmail: 'invalid-email',
  invalidPhone: '1',
  requiredFieldMessage: 'This field is required',
  errorIconSource: /error-info-icon\.svg$/,
  emailPlaceholder: 'Enter your email',
  invalidEmailMessage: /Please check your email|Please enter your email/,
  invalidPhoneMessage: /Please check your phone|The phone number is too short for this country/,
  phoneInput: {
    letters: 'abcXYZ',
    mixed: '+1 abc234def567ghi8901',
    atLimit: '+1 2345678901',
    overLimit: '+1 234567890123456789',
    emptyUsa: /^\+1[\s()_-]*$/,
    fullUsa: /^\+1[\s()-]*234[\s()-]*567[\s()-]*8901$/,
  },
  usa: {
    name: /USA|United States/i,
    prefix: /^\+1/,
    mask: /\(?[0_#Xx]{3}\)?[ -][0_#Xx]{3}[ -][0_#Xx]{4}/,
  },
  uk: { name: 'United Kingdom', prefix: /^\+44/, mask: /[0_#Xx]/ },
  demonstration: {
    title: 'Намеренно неверный заголовок страницы входа',
    message: 'DEMO_ONLY: намеренно неверный заголовок для демонстрации ошибки в отчёте',
  },
} as const;
