import { useState } from "react";
import { fields, useWrite, type Sku } from "../../lib/api";
import type { Setup, Reg, Address } from "./types";
export function InvoicingSetup({
  org,
  owner,
  data,
  items,
}: {
  org: string;
  owner:boolean;
  data: Setup;
  items: Sku[];
}) {
  const saved = data.profile?.jurisdiction;
  const [regs, setRegs] = useState<Reg[]>(
    saved?.registrations ?? [
      { registration: "", state: "", unionTerritory: false },
    ],
  );
  const write = useWrite(org);
  return (
    <>
      <section className="panel">
        <h2>Invoicing setup</h2>
        <p>
          India · INR ·{" "}
          {saved?.mode === "Live GST" ? "Live profile" : "Local verification"}
        </p>
        <p>
          Before live issuance, confirm GST registrations, domestic supply and
          transport requirements, IRP applicability and access, numbering and
          cutover with your accountant. Verification numbers use TEST-.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = fields(e.currentTarget);
            write.mutate({
              path: "finance/setup",
              method: "PUT",
              body: {
                ...f,
                registrations: regs,
                supplyTypes: ["Domestic goods"],
              },
            });
          }}
        >
          {regs.map((reg, i) => (
            <fieldset key={i}>
              <legend>Seller registration {i + 1}</legend>
              <div className="grid">
                <label>
                  Registration identifier
                  <input
                    required
                    value={reg.registration}
                    onChange={(e) =>
                      setRegs(
                        regs.map((r, n) =>
                          n === i ? { ...r, registration: e.target.value } : r,
                        ),
                      )
                    }
                  />
                </label>
                <label>
                  Seller state code
                  <input
                    required
                    pattern="[0-9]{2}"
                    value={reg.state}
                    onChange={(e) =>
                      setRegs(
                        regs.map((r, n) =>
                          n === i ? { ...r, state: e.target.value } : r,
                        ),
                      )
                    }
                  />
                </label>
                <label>
                  Local tax component
                  <select
                    value={reg.unionTerritory ? "UTGST" : "SGST"}
                    onChange={(e) =>
                      setRegs(
                        regs.map((r, n) =>
                          n === i
                            ? {
                                ...r,
                                unionTerritory: e.target.value === "UTGST",
                              }
                            : r,
                        ),
                      )
                    }
                  >
                    <option>SGST</option>
                    <option>UTGST</option>
                  </select>
                </label>
              </div>
              <details>
                <summary>Registered seller address for IRP</summary>
                <div className="grid">
                  {(["legalName", "address", "city", "pin"] as const).map(
                    (k) => (
                      <label key={k}>
                        {k}
                        <input
                          value={reg.address?.[k] ?? ""}
                          onChange={(e) =>
                            setRegs(
                              regs.map((r, n) =>
                                n === i
                                  ? {
                                      ...r,
                                      address: {
                                        ...r.address,
                                        [k]: e.target.value,
                                      } as Address,
                                    }
                                  : r,
                              ),
                            )
                          }
                        />
                      </label>
                    ),
                  )}
                </div>
              </details>
            </fieldset>
          ))}
          <button
            type="button"
            className="secondary"
            onClick={() =>
              setRegs([
                ...regs,
                { registration: "", state: "", unionTerritory: false },
              ])
            }
          >
            Add seller registration
          </button>
          <div className="grid">
            <label>
              Supported supply
              <select>
                <option>Domestic goods</option>
              </select>
            </label>
            {Object.entries({
              mode: [
                "Verification GST",
                "Verification tax disabled",
                "Live GST",
              ],
              irp: ["Unconfirmed", "Required", "Not applicable"],
              basis: ["Exclusive", "Inclusive"],
              rounding: ["Paise", "Whole rupee"],
            }).map(([key, opts]) => (
              <label key={key}>
                {
                  {
                    mode: "Tax mode",
                    irp: "IRP applicability",
                    basis: "Default price basis",
                    rounding: "Commercial rounding",
                  }[key]
                }
                <select
                  name={key}
                  defaultValue={String(
                    saved?.[key as keyof typeof saved] ?? opts[0],
                  )}
                >
                  {opts.map((x) => (
                    <option key={x} disabled={key==="mode" && x==="Live GST" && !owner && saved?.mode!=="Live GST"}>{x}</option>
                  ))}
                </select>
              </label>
            ))}
            <label>
              Invoice series
              <input
                required
                pattern="[A-Z0-9\-]{1,10}"
                name="series"
                readOnly={!owner && saved?.mode==="Live GST"}
                defaultValue={saved?.series}
              />
            </label>
            <label>
              Cutover date
              <input
                required
                type="date"
                name="cutover"
                readOnly={!owner && saved?.mode==="Live GST"}
                defaultValue={saved?.cutover}
              />
            </label>
          </div>
          <label>
            Accountant confirmation reference for live use
            <input
              name="approvalReference"
              defaultValue={saved?.approvalReference}
            />
          </label>
          <button disabled={write.isPending}>Save invoicing setup</button>
        </form>
      </section>
      {saved && (
        <section className="panel">
          <h2>Tax codes and classification</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              write.mutate({
                path: "finance/codes",
                body: fields(e.currentTarget),
              });
            }}
          >
            <div className="grid">
              <label>
                Seller registration
                <select name="registration">
                  {saved.registrations.map((r) => (
                    <option key={r.registration}>{r.registration}</option>
                  ))}
                </select>
              </label>
              {["classification", "code", "effective", "rate", "cess"].map(
                (k) => (
                  <label key={k}>
                    {
                      {
                        classification: "Item classification",
                        code: "Tax code",
                        effective: "Effective from",
                        rate: "GST rate (%)",
                        cess: "Cess (%)",
                      }[k]
                    }
                    <input
                      required
                      name={k}
                      type={k === "effective" ? "date" : "text"}
                      defaultValue={k === "cess" ? "0" : undefined}
                    />
                  </label>
                ),
              )}
              <label>
                Treatment
                <select name="treatment">
                  <option>Taxable</option>
                  <option>Exempt</option>
                  <option>Zero-rated</option>
                </select>
              </label>
            </div>
            <button disabled={write.isPending}>Add effective tax code</button>
          </form>
          {data.codes.map((c) => (
            <p key={c.id}>
              {c.code} · {c.classification} · {c.treatment} · {c.rate}% from{" "}
              {c.effective.slice(0, 10)}
            </p>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = fields(e.currentTarget);
              write.mutate({
                path: "finance/classification/" + f.sku,
                method: "PUT",
                body: f,
              });
            }}
          >
            <div className="grid">
              <label>
                SKU
                <select name="sku">
                  {items.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Classification
                <input required name="classification" />
              </label>
            </div>
            <button disabled={write.isPending}>Save SKU classification</button>
          </form>
        </section>
      )}
      {write.error && <p role="alert">{write.error.message}</p>}
      {write.isSuccess && <p role="status">Saved.</p>}
    </>
  );
}
