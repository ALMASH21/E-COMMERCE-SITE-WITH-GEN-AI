export function getDiscountPercent(product) {
  const discount = Number(product?.discount ?? product?.discountPercent ?? 0);
  if (!Number.isFinite(discount) || discount < 0 || discount > 100) {
    throw new RangeError("Product discount must be a number between 0 and 100.");
  }
  return discount;
}

export function getEffectivePrice(product) {
  const price = Number(product?.price);
  if (!Number.isFinite(price) || price < 0) {
    throw new RangeError("Product price must be a non-negative number.");
  }
  return price * (1 - getDiscountPercent(product) / 100);
}
