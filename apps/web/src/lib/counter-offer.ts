/** Kwanza input -> exact minor units; never convert money through Number. */
export function counterPriceMinor(value: string): string | null {
  const normal = value.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(normal)) return null;
  const [whole, fraction = ''] = normal.split('.');
  const amount = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  return amount > 0n ? amount.toString() : null;
}
