import pdfMake from "pdfmake/build/pdfmake";
import fonts from "pdfmake/build/vfs_fonts";
import type { Content, TableCell } from "pdfmake/interfaces";
import type { Doc } from "./types";

pdfMake.addVirtualFileSystem(fonts);

export async function downloadInvoice(doc: Doc) {
  if (doc.kind !== "Invoice" || !doc.postedAt || !doc.number) {
    throw new Error("An issued invoice is required.");
  }
  const s = doc.snapshot;
  const seller = s.registration?.address;
  const buyer = s.buyer;
  const testCopy = s.environment === "Local verification" || s.environment === "Sandbox";
  const content: Content[] = [];
  content.push(
    { text: "Invoice", fontSize: 22, bold: true },
    { text: doc.number, fontSize: 14, bold: true, marginBottom: testCopy ? 0 : 10 },
    ...(testCopy ? [{ text: "Test copy", fontSize: 10, color: "#435b60", marginBottom: 10 }] : []),
    { text: "Invoice date · " + doc.effective.slice(0, 10) },
    { text: "Sales order · " + s.order, marginBottom: 14 },
    {
      columns: [
        {
          stack: [
            { text: "From", bold: true },
            seller?.legalName || s.seller,
            ...(seller ? [seller.address, seller.city + " " + seller.pin] : []),
            ...(s.registration
              ? ["Seller registration " + s.registration.registration]
              : []),
          ],
        },
        {
          stack: [
            { text: "Bill to", bold: true },
            buyer?.legalName || s.customer || doc.partyName || "",
            ...(buyer
              ? [
                  buyer.address,
                  buyer.city + " " + buyer.pin,
                  "GSTIN " + buyer.gstin,
                ]
              : []),
            ...(s.place ? ["Place of supply " + s.place] : []),
          ],
        },
      ],
      columnGap: 16,
      marginBottom: 14,
    },
  );
  if (
    doc.events?.some((e) => e.action === "finance.irp.cancellation.confirmed")
  ) {
    content.push("IRP registration cancelled by provider");
  } else if (doc.registrationState) {
    content.push("IRP status · " + doc.registrationState);
  }
  if (doc.irn) {
    content.push(
      (s.environment === "Live" ? "Live" : "Sandbox") + " IRN " + doc.irn,
      "Acknowledgement " + doc.registrationResponse?.AckNo,
    );
  }
  if (doc.registrationResponse?.qrImage) {
    content.push({
      image: doc.registrationResponse.qrImage,
      width: 106,
      marginBottom: 8,
    });
  }
  const rows: TableCell[][] = (s.lines ?? []).map((line) => [
    [
      line.description + " · " + line.sku,
      ...(line.classification
        ? [line.classification + " · " + line.code + " · " + line.treatment]
        : []),
    ].join("\n"),
    line.quantity + " " + line.unit,
    { text: line.unitPrice, alignment: "right" },
    { text: line.taxable, alignment: "right" },
    {
      text: [
        line.tax,
        ...line.components.map(
          (c) => c.name + " " + c.rate + "% · " + c.amount,
        ),
      ].join("\n"),
      alignment: "right",
    },
    { text: line.amount, alignment: "right" },
  ]);
  content.push(
    {
      text: s.basis + " price · Amounts in " + doc.currency,
      margin: [0, 8, 0, 6],
    },
    {
      table: {
        headerRows: 1,
        widths: ["*", 42, 54, 60, 71, 64],
        body: [
          ["Item", "Units", "Unit price", "Taxable", "Tax", "Total"].map(
            (text, i) => ({
              text,
              bold: true,
              alignment: i > 1 ? "right" : "left",
            }),
          ),
          ...rows,
        ],
      },
      layout: "lightHorizontalLines",
    },
    {
      marginTop: 12,
      layout: "noBorders",
      table: {
        widths: ["*", 95],
        body: [
          ["Taxable amount", s.taxable],
          ["Tax", s.tax],
          ["Round-off", s.roundOff],
          ["Invoice total", doc.currency + " " + s.amountDue],
        ].map(([label, value], i) =>
          [label, value].map((text) => ({
            text,
            alignment: "right",
            bold: i === 3,
          })),
        ),
      },
    },
  );
  await pdfMake
    .createPdf({
      info: { title: "Invoice " + doc.number },
      pageSize: "A4",
      pageMargins: [32, 38, 32, 38],
      defaultStyle: { fontSize: 10, color: "#183337" },
      content,
    })
    .download(doc.number.replace(/[^\w.-]/g, "-") + ".pdf");
}
