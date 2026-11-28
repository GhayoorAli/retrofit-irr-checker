"use client";

import { LANDLORD_CO2_COST_SHARE, type OwnerOffer } from "@/domain/ownerOffer";
import { formatEuro, formatNumber, formatPercent, formatYears } from "@/lib/format";
import { Button, Card, Stat } from "../ui";

function steps(offer: OwnerOffer, ownerShare: number): string[] {
  if (offer.model === "contracting") {
    return [
      `re-green plans, finances, builds and operates the plant for ${offer.termYears} years. You invest nothing.`,
      `You receive a fixed roof lease of ${formatEuro(offer.incomeYear1)} a year, independent of the plant's yield.`,
      `Your tenants buy heat and solar power from re-green; the gas boiler stays as backup.`,
      `After ${offer.termYears} years the plant passes to you for ${formatEuro(offer.transferPrice)}.`,
    ];
  }
  return [
    `You invest ${formatEuro(offer.investment)} and own the plant from day one.`,
    `re-green plans, builds and operates it on your behalf.`,
    `You keep ${formatPercent(ownerShare, 0)} of the operating result; year 1 leaves ${formatEuro(offer.incomeYear1)} after the loan payment.`,
    `Your tenants buy heat and solar power from the plant; the gas boiler stays as backup.`,
  ];
}

/** The business case from the building owner's side, laid out to be printed and handed over. */
export function OwnerOfferPanel({ offer, scenarioName, ownerShare }: { offer: OwnerOffer; scenarioName: string; ownerShare: number }) {
  const isContracting = offer.model === "contracting";
  const term = `over ${offer.termYears} years`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Offer for the building owner</h2>
          <p className="mt-0.5 text-sm text-ink-2">
            {scenarioName || "Untitled scenario"} · {isContracting ? "Contracting" : "Owner financing"} · {offer.termYears}-year term
          </p>
        </div>
        <Button onClick={() => window.print()} className="print:hidden">
          Print or save as PDF
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Your investment"
          value={formatEuro(offer.investment)}
          hint={isContracting ? "re-green invests" : `${formatEuro(offer.ownEquity)} own funds, rest loan`}
        />
        <Stat
          label={isContracting ? "Roof lease per year" : "Your cashflow in year 1"}
          value={formatEuro(offer.incomeYear1)}
          hint={`${formatEuro(offer.totalIncome)} ${term}`}
        />
        <Stat
          label="CO₂ levy you avoid in year 1"
          value={formatEuro(offer.landlordCo2CostAvoidedYear1)}
          hint={`${formatEuro(offer.totalLandlordCo2CostAvoided)} ${term}`}
        />
        <Stat label="Your net benefit" value={formatEuro(offer.netBenefit)} hint={term} />
        <Stat
          label="Your tenants save in year 1"
          value={formatEuro(offer.tenantSavingsYear1)}
          hint={`${formatEuro(offer.totalTenantSavings)} ${term}`}
        />
        <Stat
          label="CO₂ saved per year"
          value={`${formatNumber(offer.co2SavedPerYear)} t`}
          hint={`${formatPercent(offer.co2ReductionRate)} less than today`}
        />
        {isContracting ? (
          <Stat label="Plant passes to you" value={formatEuro(offer.transferPrice)} hint={`after ${offer.termYears} years`} />
        ) : (
          <>
            <Stat label="Return on your own funds" value={formatPercent(offer.ownerIrr, 2)} hint="IRR after debt service" />
            <Stat label="Payback" value={formatYears(offer.paybackYears)} hint="of the investment" />
          </>
        )}
      </div>

      <Card title="How it works">
        <ol className="list-decimal space-y-1.5 pl-5 text-sm">
          {steps(offer, ownerShare).map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </Card>

      <Card title="Year by year">
        <div className="overflow-x-auto">
          <table className="tabular w-full min-w-[28rem] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs text-ink-2">
                <th scope="col" className="py-1.5 font-medium">
                  Year
                </th>
                <th scope="col" className="py-1.5 text-right font-medium">
                  {isContracting ? "Roof lease" : "Your cashflow"}
                </th>
                <th scope="col" className="py-1.5 text-right font-medium">
                  CO₂ levy avoided
                </th>
                <th scope="col" className="py-1.5 text-right font-medium">
                  Tenant savings
                </th>
              </tr>
            </thead>
            <tbody>
              {offer.years.map((year) => (
                <tr key={year.year} className="border-b border-line/60 last:border-0">
                  <th scope="row" className="py-1 text-left font-normal text-ink-2">
                    {year.year}
                  </th>
                  <td className="py-1 text-right">{formatEuro(year.income)}</td>
                  <td className="py-1 text-right">{formatEuro(year.landlordCo2CostAvoided)}</td>
                  <td className="py-1 text-right">{formatEuro(year.tenantSavings)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-line font-semibold">
                <th scope="row" className="py-1.5 text-left">
                  Total
                </th>
                <td className="py-1.5 text-right">{formatEuro(offer.totalIncome)}</td>
                <td className="py-1.5 text-right">{formatEuro(offer.totalLandlordCo2CostAvoided)}</td>
                <td className="py-1.5 text-right">{formatEuro(offer.totalTenantSavings)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>

      <p className="text-xs text-ink-3">
        Forecast from this scenario&apos;s inputs, before tax. CO₂ levy avoided: the landlord&apos;s {formatPercent(LANDLORD_CO2_COST_SHARE, 0)} share
        of the CO₂ cost of the gas the heat pump replaces (CO₂ cost split for non-residential buildings). Tenant savings: the building&apos;s
        energy bill today minus the bill with the plant, less the landlord&apos;s share. Net benefit: income plus CO₂ levy avoided, less own funds
        {isContracting ? " and the transfer price" : ""}.
      </p>
    </div>
  );
}
