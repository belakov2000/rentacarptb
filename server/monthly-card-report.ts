import type { cardPayments } from "../db/schema.js";
import { localStamp, money, seller, SHOP } from "./fiscal.js";

type CardPayment = Pick<typeof cardPayments.$inferSelect, "id" | "bookingId" | "terminal" | "orderNo" | "amountCents" | "currency" | "approval" | "rrn" | "intRef" | "tranDate" | "cardBrand" | "resolvedAt">;

const field = (name: string, value: unknown) =>
  `<${name}>${String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</${name}>`;

export function monthlyCardXml(month: string, rows: CardPayment[]) {
  const [year, m] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, m, 0)).getUTCDate();
  const transactions = rows.map((row, i) =>
    `    <Transaction SEQ="${i + 1}">\n` + [
      field("ID", row.id),
      field("Timestamp", row.resolvedAt ? localStamp(row.resolvedAt).replace(" ", "T") : ""),
      field("BookingID", row.bookingId),
      field("OrderNumber", row.orderNo),
      field("TerminalNumber", row.terminal),
      field("ChannelName", row.cardBrand),
      field("TransactionType", "PURCHASE"),
      field("AuthorizationCode", row.approval),
      field("RRN", row.rrn),
      field("InternalReference", row.intRef),
      field("GatewayTransactionDate", row.tranDate),
      field("Amount", money(row.amountCents)),
      field("Currency", row.currency === "978" ? "EUR" : row.currency),
    ].map(line => "      " + line).join("\n") + "\n    </Transaction>"
  );
  const totals = new Map<string, number>();
  for (const row of rows) {
    const currency = row.currency === "978" ? "EUR" : row.currency;
    totals.set(currency, (totals.get(currency) || 0) + row.amountCents);
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<WebsiteCardPaymentReport source="BORICA" dateBasis="confirmed-payment" timezone="Europe/Sofia">',
    '  ' + field("Title", "Месечна справка за успешни картови плащания през сайта"),
    '  ' + field("PeriodStart", month + "-01"),
    '  ' + field("PeriodEnd", month + "-" + lastDay),
    '  <MerchantInfo>' + field("Name", seller.name) + field("Bulstat", seller.eik) + field("ElectronicShopNumber", SHOP) + '</MerchantInfo>',
    '  ' + field("Note", "Справка от сайта. Банковите комисиони, изплатени суми и банкови сторно операции се сверяват по извлеченията на банката."),
    '  <Transactions>', ...transactions, '  </Transactions>',
    '  <Total>', '    ' + field("Count", rows.length),
    ...Array.from(totals, ([currency, cents]) => '    <CurrencyTotal>' + field("Currency", currency) + field("Amount", money(cents)) + '</CurrencyTotal>'),
    '  </Total>', '</WebsiteCardPaymentReport>', '',
  ].join("\n");
}
