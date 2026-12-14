import { LoginUnblockPage } from '../../../src/pages/LoginUnblockPage.js';
import { LOGIN_UNBLOCK } from '../../../src/testdata/loginUnblock.js';
import { test } from '../../../src/testdata/loginUnblockFixtures.js';

/**
 * AA-900025-001. Кнопка "Unblock login" в письме о блокировке меняет статус пользователя
 * с "Blocked" на "Active"; вход с правильным паролем открывает ранее выбранный портал техника
 * и страницу "Customers". Проверяются пункты Expected results 1.1, 2.1, 4.1, 6.1 и 6.2.
 * Preconditions и Cleanup — в фикстуре loginUnblockFixtures.
 */
test(LOGIN_UNBLOCK.title, LOGIN_UNBLOCK.metadata, LoginUnblockPage.checkLoginUnblock);
