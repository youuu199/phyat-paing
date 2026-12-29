import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validatePassword } from '../src/utils/validatePassword.ts';

describe('validatePassword', () => {
  it('returns "length" when password is shorter than 8 characters', () => {
    assert.equal(validatePassword(''), 'length');
    assert.equal(validatePassword('Abc123'), 'length');
    assert.equal(validatePassword('1234567'), 'length');
  });

  it('returns "number" when password has 8+ chars but no digit', () => {
    assert.equal(validatePassword('PasswordOnly'), 'number');
    assert.equal(validatePassword('abcdefgh'), 'number');
  });

  it('returns null for valid passwords', () => {
    assert.equal(validatePassword('Password1'), null);
    assert.equal(validatePassword('abc12345'), null);
  });
});
