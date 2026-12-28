import { createSlice } from "@reduxjs/toolkit";

export function getCartQuantityLimit(product) {
  return Number.isInteger(product.stock) && product.stock >= 0
    ? Math.min(product.stock, 50)
    : 50;
}

const cartSlice = createSlice({
  name: "cart",
  initialState: [],
  reducers: {
    addToCart(state, action) {
      const product = action.payload;
      const existing = state.find((item) => item.id === product.id);
      const quantity = product.quantity || 1;
      const stockLimit = getCartQuantityLimit(product);
      if (stockLimit === 0) return;

      if (existing) {
        existing.quantity = Math.min(stockLimit, existing.quantity + quantity);
      } else if (stockLimit > 0) {
        state.push({ ...product, quantity: Math.min(stockLimit, quantity) });
      }
    },
    syncCartProducts(state, action) {
      const currentProducts = new Map(action.payload.map((product) => [product.id, product]));
      return state.map((item) => {
        const product = currentProducts.get(item.id);
        return product
          ? { ...item, ...product, quantity: item.quantity, unavailable: false }
          : { ...item, stock: 0, unavailable: true };
      });
    },
    changeCartQuantity(state, action) {
      const { productId, amount } = action.payload;
      return state
        .map((item) =>
          item.id === productId
            ? {
                ...item,
                quantity: amount > 0
                  ? Math.min(getCartQuantityLimit(item), item.quantity + amount)
                  : item.quantity + amount,
              }
            : item,
        )
        .filter((item) => item.quantity > 0);
    },
    removeFromCart(state, action) {
      return state.filter((item) => item.id !== action.payload);
    },
    clearCart() {
      return [];
    },
  },
});

export const { addToCart, changeCartQuantity, clearCart, removeFromCart, syncCartProducts } = cartSlice.actions;
export default cartSlice.reducer;
