/**
 * Pasarelas de pago. Cada pasarela implementa `PaymentGateway`.
 *
 * Estado actual: Azul y CardNET están PREPARADAS pero NO CONECTADAS. No hay cobro
 * con tarjeta en línea; los pagos se registran manualmente desde el panel
 * (transferencia, efectivo) hasta que EntoursRD obtenga credenciales de comercio.
 * Para conectar una pasarela: implementar `createCheckout` y `verifyWebhook`
 * con la documentación oficial del banco y completar las variables en .env.
 */
import { config } from '../config';

export interface CheckoutRequest {
  bookingCode: string;
  amount: number;
  currency: 'DOP' | 'USD';
  customerEmail: string;
  returnUrl: string;
}

export interface PaymentGateway {
  key: 'CARD_AZUL' | 'CARD_CARDNET';
  name: string;
  isConfigured(): boolean;
  createCheckout(req: CheckoutRequest): Promise<{ redirectUrl: string; gatewayTxId: string }>;
}

class NotConnectedGateway implements PaymentGateway {
  constructor(
    public key: 'CARD_AZUL' | 'CARD_CARDNET',
    public name: string,
    /** Credenciales esperadas; se usan cuando se implemente la integración real. */
    public credentials: () => (string | undefined)[],
  ) {}
  /** Siempre false: aunque existan credenciales, la integración aún no está implementada. */
  isConfigured() {
    return false;
  }
  async createCheckout(): Promise<never> {
    throw new Error(`${this.name} no está conectada todavía.`);
  }
}

export const gateways: PaymentGateway[] = [
  new NotConnectedGateway('CARD_AZUL', 'Azul', () => [config.AZUL_MERCHANT_ID, config.AZUL_AUTH_KEY]),
  new NotConnectedGateway('CARD_CARDNET', 'CardNET', () => [config.CARDNET_MERCHANT_ID, config.CARDNET_API_KEY]),
];

/** Métodos que el cliente puede elegir en la web hoy. */
export function onlineMethodAvailable(method: string): boolean {
  if (method === 'TRANSFER' || method === 'CASH') return true;
  return gateways.some((g) => g.key === method && g.isConfigured());
}
