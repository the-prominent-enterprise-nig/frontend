import type { VipCouponCheck } from '@/src/libs/data/VipCouponData'

// Docket NIG #123 — what a coupon comes off at Checkout. Mirrors the backend's
// checkoutCouponTarget (src/pos/vip-coupons/vip-coupon.rules.ts), which is the
// one that decides; this only keeps the register's figures in step with it.

export type CheckoutCouponTarget =
  | { usage: 'cash_sale' | 'down_payment'; amount: number }
  | { problem: string }

const peso = (n: number) => `₱${n.toLocaleString('en-PH')}`

export function checkoutCouponTarget(
  coupon: Pick<
    VipCouponCheck,
    'discountAmount' | 'minPurchaseAmount' | 'allowCashSale' | 'allowDownPayment'
  >,
  sale: {
    total: number
    /** Cash lines handed over today, after any tax withheld. */
    cashDue: number
    downPayment: number
  }
): CheckoutCouponTarget {
  const { discountAmount: amount } = coupon
  if (!coupon.allowCashSale && !coupon.allowDownPayment) {
    return { problem: 'This VIP coupon is only for monthly installments.' }
  }
  if (sale.total < coupon.minPurchaseAmount) {
    return {
      problem: `This VIP coupon needs a purchase of ${peso(coupon.minPurchaseAmount)} or more.`,
    }
  }
  if (coupon.allowCashSale && sale.cashDue > amount) return { usage: 'cash_sale', amount }
  if (coupon.allowDownPayment && sale.downPayment > amount) {
    return { usage: 'down_payment', amount }
  }
  const covered = [
    coupon.allowCashSale ? 'cash amount' : null,
    coupon.allowDownPayment ? 'down payment' : null,
  ]
    .filter(Boolean)
    .join(' or ')
  return { problem: `This VIP coupon needs a ${covered} of more than ${peso(amount)}.` }
}
