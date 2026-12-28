import { describe, expect, it } from 'vitest';
import { counterPriceMinor } from './counter-offer';
describe('contraproposta · valores exatos', () => {
  it.each([['50 000', '5000000'], ['50,75', '5075'], ['12.5', '1250'], ['0,01', '1'], ['999999999999,99', '99999999999999']])('converte %s sem ponto flutuante', (input, expected) => expect(counterPriceMinor(input)).toBe(expected));
  it.each(['', '0', '-1', '1e5', 'NaN', '1,234', '1.2.3', '9999999999999', '<script>'])('recusa %s', input => expect(counterPriceMinor(input)).toBeNull());
});
