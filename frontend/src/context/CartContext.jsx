import { createContext, useCallback, useContext, useState } from 'react';
import { recommendationsAPI } from '../services/api';

const CartContext = createContext(null);

export function CartProvider({ children }) {
  const [items, setItems] = useState([]);

  const addItem = useCallback((product, quantity = 1, { track = true } = {}) => {
    if (!product || product.stock <= 0) {
      return { ok: false, message: 'This product is currently out of stock.' };
    }
    let result = { ok: true, message: `Added ${product.name} to cart.` };
    setItems((prev) => {
      const existing = prev.find((i) => i.prod_id === product.prod_id);
      const currentQty = existing ? existing.quantity : 0;
      const targetQty = currentQty + quantity;
      if (targetQty > product.stock) {
        result = { ok: false, message: `Only ${product.stock} units available in stock.` };
        return prev;
      }
      if (existing) {
        return prev.map((i) =>
          i.prod_id === product.prod_id
            ? { ...i, quantity: targetQty, stock: product.stock, price: Number(product.price) }
            : i
        );
      }
      return [
        ...prev,
        {
          prod_id: product.prod_id,
          name: product.name,
          sku: product.sku,
          price: Number(product.price),
          stock: product.stock,
          image_url: product.image_url,
          category_name: product.category_name,
          quantity,
        },
      ];
    });

    if (track && result.ok && localStorage.getItem('access_token')) {
      recommendationsAPI.trackInteraction(product.prod_id, 'ADD_TO_CART').catch(() => {});
    }
    return result;
  }, []);

  const updateQuantity = useCallback((prodId, newQuantity) => {
    if (newQuantity <= 0) {
      setItems((prev) => prev.filter((i) => i.prod_id !== prodId));
      return { ok: true };
    }
    let result = { ok: true };
    setItems((prev) =>
      prev.map((item) => {
        if (item.prod_id !== prodId) return item;
        if (newQuantity > item.stock) {
          result = { ok: false, message: `Maximum available stock is ${item.stock}.` };
          return item;
        }
        return { ...item, quantity: newQuantity };
      })
    );
    return result;
  }, []);

  const removeItem = useCallback((prodId) => {
    setItems((prev) => prev.filter((i) => i.prod_id !== prodId));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
  }, []);

  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        items,
        itemCount,
        subtotal,
        addItem,
        updateQuantity,
        removeItem,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
