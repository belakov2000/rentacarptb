async function fiscal() {
  const v = $("#view"),
    current = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Europe/Sofia",
      year: "numeric",
      month: "2-digit",
    }).format(new Date());
  const selected = qs().get("month") || current;
  const previous = new Date(Date.UTC(Number(current.slice(0, 4)), Number(current.slice(5)) - 2, 1)).toISOString().slice(0, 7);
  const path = "/api/admin/fiscal?month=" + encodeURIComponent(selected);
  v.innerHTML = loading();
  try {
    const d = await api(path);
    const bookingLink = (id) =>
      '<a href="/admin/bookings/' +
      encodeURIComponent(id) +
      '">' +
      esc(id.slice(0, 6).toUpperCase()) +
      "</a>";
    const docLink = (x, kind, label) =>
      '<a href="/api/admin/fiscal?payment=' +
      encodeURIComponent(x.id) +
      "&amp;kind=" +
      kind +
      '">' +
      esc(label) +
      "</a>";
    const problems = d.issues
      .map(
        (i) =>
          "<li>" +
          (i.booking ? bookingLink(i.booking) + " · " : "") +
          esc(i.message) +
          (i.payment && i.message.startsWith("Въведи действителния")
            ? '<form class="row" data-external="' +
              esc(i.payment) +
              '"><label>№ на документ <input name="doc" pattern="[0-9]{1,10}" maxlength="10" required></label><label>Дата на документа <input type="date" name="date" required></label><button class="btn">Запази</button></form>'
            : "") +
          "</li>",
      )
      .join("");
    const documents = d.documents
      .map(
        (x) =>
          "<tr><td>" +
          esc(x.date) +
          "</td><td>" +
          bookingLink(x.order) +
          "</td><td>" +
          (x.invoice ? docLink(x, "invoice", x.invoice) : "—") +
          "</td><td>" +
          (x.missingRrn
            ? '<form data-rrn="' +
              esc(x.id) +
              '"><label>Потвърдена от банката RRN <input name="rrn" pattern="[0-9]{12}" required></label><button class="btn">Запази</button></form>'
            : x.receipt
              ? docLink(x, "receipt", x.receipt)
              : "—") +
          "</td></tr>",
      )
      .join("");
    v.innerHTML =
      '<div class="panel"><h3>Месечен отчет за картови плащания (БОРИКА)</h3>' +
      '<p>Електронен магазин № ' + esc(d.shop) + '</p>' +
      '<p>Само успешни реални онлайн плащания. Предходният месец е готов за изтегляне от първо число. Сумите са преди банкови комисиони.</p>' +
      '<form id="cardReport"><label for="cardMonth">Месец за картовия отчет</label><input type="month" id="cardMonth" value="' + esc(previous) + '" required max="' + esc(current) + '"><button class="btn">Изтегли XML за БОРИКА</button></form>' +
      '<h4>Обединено банково извлечение</h4><p>Избери всички разархивирани дневни XML файлове от Пощенска банка за месеца. Обединяват се записите за виртуален ПОС V6200750 по дата на изплащане, с действителните комисиони. Провери дали си включил всички дневни извлечения.</p>' +
      '<form id="bankReport"><label for="bankFiles">Дневни банкови XML файлове</label><input id="bankFiles" type="file" accept=".xml" multiple required><button class="btn">Обедини банковите XML</button></form><p id="bankResult" role="status"></p></div>' +
      '<div class="panel"><form id="fiscalMonth"><label for="fy">Отчетен месец</label><input type="month" id="fy" value="' +
      esc(selected) +
      '" required> <button class="btn">Покажи</button></form>' +
      "<p>Приключени продажби в отчета: " +
      d.orders.length +
      " · " +
      (d.orders.reduce((n, x) => n + x.amount, 0) / 100).toFixed(2) +
      " €<br>Възстановявания: " +
      d.refunds.length +
      " · " +
      (d.refunds.reduce((n, x) => n + x.amount, 0) / 100).toFixed(2) +
      " €</p>" +
      (problems
        ? "<h3>За проверка преди изтегляне</h3><ul>" + problems + "</ul>"
        : d.orders.length
          ? '<a class="btn" href="' +
            esc(path) +
            '&amp;format=xml">Изтегли XML за счетоводството</a>'
          : "Няма приключени продажби или възстановявания за този месец.") +
      (d.refunds.length
        ? "<h3>Възстановявания</h3><ul>" +
          d.refunds
            .map(
              (r) =>
                "<li>" +
                esc(r.date) +
                " · " +
                bookingLink(r.order) +
                " · " +
                (r.amount / 100).toFixed(2) +
                " €</li>",
            )
            .join("") +
          "</ul>"
        : "") +
      "</div>" +
      '<div class="panel scroll"><h3>Документи, издадени през месеца</h3>' +
      (documents
        ? "<table><thead><tr><th>Дата</th><th>Резервация</th><th>Фактура</th><th>Документ за картово плащане</th></tr></thead><tbody>" +
          documents +
          "</tbody></table>"
        : "Няма издадени документи.") +
      "</div>";
    $("#fiscalMonth").onsubmit = (e) => {
      e.preventDefault();
      history.pushState(
        null,
        "",
        "/admin/fiscal?month=" + encodeURIComponent($("#fy").value),
      );
      fiscal();
    };
    $("#cardReport").onsubmit = (e) => {
      e.preventDefault();
      location.href = "/api/admin/fiscal?format=card-xml&month=" + encodeURIComponent($("#cardMonth").value);
    };
    $("#bankReport").onsubmit = async (e) => {
      e.preventDefault();
      const month = $("#cardMonth").value;
      try {
        const files = Array.from($("#bankFiles").files);
        const result = mergeBankReports(await Promise.all(files.map(file => file.text())), month, d.shop);
        const url = URL.createObjectURL(new Blob([result.xml], { type: "application/xml;charset=utf-8" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = `Consolidated_Merchant_Transaction_Report_${month}.xml`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        $("#bankResult").textContent = `Обединени ${result.count} транзакции от ${files.length} файла. Сума: ${result.amount} €. Комисиони: ${result.commission} €. Изплатено: ${result.payment} €.`;
      } catch (error) {
        $("#bankResult").textContent = error.message;
      }
    };
    v.querySelectorAll("form[data-external], form[data-rrn]").forEach(
      (form) =>
        (form.onsubmit = async (e) => {
          e.preventDefault();
          const button = form.querySelector("button");
          button.disabled = true;
          try {
            await api("/api/admin/fiscal", {
              method: "POST",
              body: JSON.stringify({
                payment: form.dataset.external || form.dataset.rrn,
                ...Object.fromEntries(new FormData(form)),
              }),
            });
            await fiscal();
          } catch (err) {
            button.disabled = false;
            window.alert(err.message);
          }
        }),
    );
  } catch (e) {
    if (e.message !== "unauthorized") v.innerHTML = failed(e);
  }
}

function mergeBankReports(sources, month, shop) {
  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month) || !sources.length) throw new Error("Избери месец и дневни XML файлове.");
  if (!/^RF\d{7}$/.test(shop || "")) throw new Error("Липсва валиден номер на електронния магазин.");
  const serializer = new XMLSerializer();
  const parser = new DOMParser();
  const documents = sources.map(source => parser.parseFromString(source, "application/xml"));
  const read = (node, key) => node.querySelector(":scope > " + key)?.textContent.trim() || "";
  const rows = new Map();
  const fields = ["Amount", "Commission", "InstallmentDiscounting", "PromotionCashback", "Payment"];
  const totals = Object.fromEntries(fields.map(key => [key, 0]));
  // Older Postbank reports use mills (three decimal places) and a positive total commission.
  const mills = (value) => {
    if (!/^-?\d+(\.\d{1,3})?$/.test(value)) throw new Error("Невалидна сума в банковото извлечение.");
    const result = Math.round(Number(value) * 1000);
    if (!Number.isSafeInteger(result)) throw new Error("Невалидна сума в банковото извлечение.");
    return result;
  };
  for (const doc of documents) {
    if (doc.querySelector("parsererror") || doc.doctype || doc.documentElement.tagName !== "CPaymentAdvice" || doc.querySelector("MerchantInfo > Bulstat")?.textContent.trim() !== "208817102" || doc.querySelector("MerchantInfo > AccountCurrency")?.textContent.trim() !== "978") throw new Error("Файлът не е очакваното банково XML извлечение в евро за дружеството.");
    for (const row of doc.querySelectorAll("Transactions > Transaction")) {
      if (read(row, "TerminalNumber") !== "V6200750") continue;
      const date = read(row, "PaymentDate");
      if (!date.startsWith(month + "-")) continue;
      const id = read(row, "ID");
      if (!id) throw new Error("Липсва идентификатор на транзакция.");
      const copy = row.cloneNode(true);
      copy.removeAttribute("SEQ");
      const fingerprint = serializer.serializeToString(copy);
      if (rows.has(id) && rows.get(id).fingerprint !== fingerprint) throw new Error("Има различни записи за една и съща транзакция.");
      rows.set(id, { row, fingerprint, doc });
    }
  }
  if (!rows.size) throw new Error("Няма транзакции за избрания месец и виртуалния ПОС.");
  const entries = [...rows.values()].sort((a, b) => read(a.row, "PaymentDate").localeCompare(read(b.row, "PaymentDate")) || read(a.row, "Timestamp").localeCompare(read(b.row, "Timestamp")));
  const template = entries[entries.length - 1].doc;
  const output = template.cloneNode(true);
  const account = output.querySelector("MerchantInfo > AccountNumber")?.textContent.trim();
  const target = output.querySelector("Transactions");
  const total = output.querySelector("Total");
  if (!target || !total || !account) throw new Error("Липсват данни в банковото извлечение.");
  target.replaceChildren();
  for (const [i, entry] of entries.entries()) {
    if (entry.doc.querySelector("MerchantInfo > AccountNumber")?.textContent.trim() !== account) throw new Error("Извлеченията са за различни банкови сметки.");
    const row = output.importNode(entry.row, true);
    row.setAttribute("SEQ", i + 1);
    target.appendChild(row);
    for (const key of fields) {
      const value = read(row, key);
      if (!value && key === "PromotionCashback") continue;
      totals[key] += mills(value);
    }
  }
  const templateCommission = mills(read(template.querySelector("Total"), "Commission"));
  const templateRowCommission = [...template.querySelectorAll("Transactions > Transaction")].reduce((sum, row) => sum + mills(read(row, "Commission")), 0);
  if (templateCommission !== templateRowCommission && templateCommission !== -templateRowCommission) throw new Error("Несъвместим сбор на банковите комисиони.");
  const negativeCommission = templateRowCommission ? templateCommission === -templateRowCommission : !!template.querySelector("Total > PromotionCashback");
  if (negativeCommission) totals.Commission = -totals.Commission;
  const format = (value) => (value / 1000).toFixed(value % 10 ? 3 : 2);
  for (const key of [...fields, "Count"]) {
    let node = total.querySelector(":scope > " + key);
    if (!node && key === "PromotionCashback") {
      if (!totals[key]) continue;
      node = output.createElement(key);
      total.insertBefore(node, total.querySelector("Payment"));
    }
    if (!node) throw new Error("Липсва поле в банковия сбор.");
    node.textContent = key === "Count" ? rows.size : format(totals[key]);
  }
  const title = output.querySelector("CPaymentAdvice > Title");
  if (title) title.textContent = `Обобщено месечно извлечение за картови плащания онлайн — ${month} — електронен магазин № ${shop} (по предоставени банкови извлечения)`;
  return { xml: '<?xml version="1.0" encoding="UTF-8"?>\n' + serializer.serializeToString(output.documentElement), count: rows.size, amount: format(totals.Amount), commission: format(totals.Commission), payment: format(totals.Payment) };
}

// Loaded after the shared admin shell and before its authenticated first render.
SECTIONS.splice(SECTIONS.findIndex(([id]) => id === "reports") + 1, 0, [
  "fiscal",
  "Отчет за НАП и фактури",
]);
VIEWS.fiscal = fiscal;
