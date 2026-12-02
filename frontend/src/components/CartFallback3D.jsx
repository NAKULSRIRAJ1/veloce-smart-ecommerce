import { Gift, Headphones, ShoppingBag, ShoppingCart } from 'lucide-react';
import './CartFallback3D.css';

export default function CartFallback3D({ mode = 'login', transitioning = false }) {
  return (
    <div className="fallback-3d-stage" aria-hidden="true">
      <div className={`fallback-cart-card ${mode} ${transitioning ? 'success' : ''}`}>
        <ShoppingCart size={72} color="#FFFFFF" strokeWidth={1.6} />
        <div className="fallback-orbit-item item-1">
          <Gift size={20} />
        </div>
        <div className="fallback-orbit-item item-2">
          <Headphones size={20} />
        </div>
        <div className="fallback-orbit-item item-3">
          <ShoppingBag size={20} />
        </div>
      </div>
    </div>
  );
}
