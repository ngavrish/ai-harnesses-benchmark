import { mergeTests } from '@playwright/test';
import { registrationTest } from './registrationFixtures.w5-1.js';
import { test as defineUiTest } from '../uiFixtures.w5-1.js';
export const registrationTestWithEvidence = mergeTests(registrationTest, defineUiTest);
export { registrationTestWithEvidence as registrationTest };
export { registrationConfigured, expect } from './registrationFixtures.w5-1.js';
