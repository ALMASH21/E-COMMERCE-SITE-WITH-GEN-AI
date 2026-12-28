import { configureStore } from "@reduxjs/toolkit";
import authReducer from "./authSlice.js";
import cartReducer from "./cartSlice.js";
import favoritesReducer from "./favoritesSlice.js";
import promotionReducer from "./promotionSlice.js";

const CART_STORAGE_KEY = "fasgifts-cart";

function readSavedCart() {
  if (typeof window === "undefined") return [];
  try {
    const saved = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) {
      console.warn("Saved FasGifts cart was invalid and has been ignored.");
      return [];
    }
    return parsed.filter((item) => (
      item &&
      typeof item.id === "string" &&
      Number.isInteger(item.quantity) &&
      item.quantity > 0
    )).map((item) => ({ ...item, quantity: Math.min(item.quantity, 50) }));
  } catch (error) {
    console.error("Unable to restore the saved FasGifts cart.", error);
    return [];
  }
}

const store = configureStore({
  reducer: {
    auth: authReducer,
    cart: cartReducer,
    favorites: favoritesReducer,
    promotion: promotionReducer,
  },
  preloadedState: { cart: readSavedCart() },
});

let savedCart = store.getState().cart;
store.subscribe(() => {
  const cart = store.getState().cart;
  if (cart === savedCart || typeof window === "undefined") return;
  savedCart = cart;
  try {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
  } catch (error) {
    console.error("Unable to save the FasGifts cart in this browser.", error);
  }
});

export default store;
