import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { toast } from 'sonner';

export interface CartItem {
  id: string;
  name: string;
  price: number;
  image?: string;
  quantity: number;
  brand?: string;
  category?: string;
  stock?: number;
  cashback?: number;
}

interface CartContextType {
  cartItems: CartItem[];
  totalItemsCount: number;
  totalPrice: number;
  totalCashback: number;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  addToCart: (product: {
    id: string;
    name: string;
    price: number;
    image?: string;
    brand?: string;
    category?: string;
    stock?: number;
    cashback?: number;
  }, quantity?: number) => void;
  removeFromCart: (productId: string) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  clearCart: () => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export function CartProvider({ children }: { children: ReactNode }) {
  const [cartItems, setCartItems] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('applepai_customer_cart');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      console.warn('Failed to parse saved cart:', e);
      return [];
    }
  });

  const [isCartOpen, setIsCartOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem('applepai_customer_cart', JSON.stringify(cartItems));
    } catch (e) {
      console.warn('Failed to save cart to localStorage:', e);
    }
  }, [cartItems]);

  const totalItemsCount = cartItems.reduce((acc, item) => acc + item.quantity, 0);

  const totalPrice = cartItems.reduce((acc, item) => acc + item.price * item.quantity, 0);

  const totalCashback = cartItems.reduce((acc, item) => {
    const cb = item.cashback !== undefined ? item.cashback : (item.price > 3000 ? 3000 : item.price);
    return acc + cb * item.quantity;
  }, 0);

  const addToCart = (product: {
    id: string;
    name: string;
    price: number;
    image?: string;
    brand?: string;
    category?: string;
    stock?: number;
    cashback?: number;
  }, quantity = 1) => {
    if (product.stock !== undefined && product.stock <= 0) {
      toast.error(`"${product.name}" is currently out of stock.`);
      return;
    }

    setCartItems(prev => {
      const existingIndex = prev.findIndex(it => it.id === product.id);
      if (existingIndex > -1) {
        const existing = prev[existingIndex];
        const newQty = existing.quantity + quantity;
        if (product.stock !== undefined && newQty > product.stock) {
          toast.error(`Only ${product.stock} units available in stock.`);
          return prev;
        }
        const updated = [...prev];
        updated[existingIndex] = {
          ...existing,
          quantity: newQty,
        };
        return updated;
      }

      return [
        ...prev,
        {
          id: product.id,
          name: product.name,
          price: product.price,
          image: product.image,
          quantity: quantity,
          brand: product.brand,
          category: product.category,
          stock: product.stock,
          cashback: product.cashback,
        },
      ];
    });

    toast.success(`Added "${product.name}" to bag!`, {
      description: `Bag count updated (${totalItemsCount + quantity} items)`,
      action: {
        label: "View Bag",
        onClick: () => setIsCartOpen(true),
      },
    });
  };

  const removeFromCart = (productId: string) => {
    setCartItems(prev => prev.filter(it => it.id !== productId));
    toast.info("Item removed from your bag");
  };

  const updateQuantity = (productId: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(productId);
      return;
    }

    setCartItems(prev =>
      prev.map(it => {
        if (it.id === productId) {
          if (it.stock !== undefined && quantity > it.stock) {
            toast.error(`Maximum available stock is ${it.stock} units`);
            return it;
          }
          return { ...it, quantity };
        }
        return it;
      })
    );
  };

  const clearCart = () => {
    setCartItems([]);
    toast.info("Your shopping bag is now empty");
  };

  return (
    <CartContext.Provider
      value={{
        cartItems,
        totalItemsCount,
        totalPrice,
        totalCashback,
        isCartOpen,
        setIsCartOpen,
        addToCart,
        removeFromCart,
        updateQuantity,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
}
