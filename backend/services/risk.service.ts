export type RiskLevel = 'normal' | 'warning' | 'high_risk';

export const WARNING_RISK_THRESHOLD_PAISE = 10_000_000; // ₹1,00,000
export const HIGH_RISK_THRESHOLD_PAISE = 15_000_000; // ₹1,50,000

export interface CustomerRiskAssessment {
  riskLevel: RiskLevel;
  activeLoanCount: number;
  totalActiveOutstandingPrincipalPaise: number;
  thresholdPaise: number;
  excessAmountPaise: number;
  bannerMessage: string | null;
}

export function evaluateCustomerRisk(
  loans: Array<{ status: string; outstandingPrincipalPaise: number }>
): CustomerRiskAssessment {
  const activeLoans = loans.filter(
    (loan) => loan.status !== 'closed' && loan.outstandingPrincipalPaise > 0
  );

  const totalActiveOutstandingPrincipalPaise = activeLoans.reduce(
    (sum, loan) => sum + Math.max(0, Math.round(loan.outstandingPrincipalPaise)),
    0
  );

  let riskLevel: RiskLevel = 'normal';
  let excessAmountPaise = 0;
  let bannerMessage: string | null = null;

  if (totalActiveOutstandingPrincipalPaise >= HIGH_RISK_THRESHOLD_PAISE) {
    riskLevel = 'high_risk';
    excessAmountPaise = totalActiveOutstandingPrincipalPaise - HIGH_RISK_THRESHOLD_PAISE;
    bannerMessage = 'HIGH RISK – CUSTOMER EXCEEDED ₹1,50,000 LIMIT';
  } else if (totalActiveOutstandingPrincipalPaise >= WARNING_RISK_THRESHOLD_PAISE) {
    riskLevel = 'warning';
    bannerMessage = 'WARNING – CUSTOMER APPROACHING ₹1,50,000 LIMIT';
  }

  return {
    riskLevel,
    activeLoanCount: activeLoans.length,
    totalActiveOutstandingPrincipalPaise,
    thresholdPaise: HIGH_RISK_THRESHOLD_PAISE,
    excessAmountPaise,
    bannerMessage,
  };
}
