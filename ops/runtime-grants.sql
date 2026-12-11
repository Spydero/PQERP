-- Audit privileges for deployment
GRANT USAGE ON SCHEMA public TO pqerp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public."User", public."Session", public."Account", public."Verification",
  public."Organization", public."Member", public."Warehouse", public."Product",
  public."Sku", public."Receipt", public."Issue", public."Movement" TO pqerp_app;
GRANT SELECT, INSERT ON TABLE public."GoodsReturn" TO pqerp_app;
GRANT UPDATE (status) ON TABLE public."GoodsReturn" TO pqerp_app;
GRANT SELECT, INSERT ON TABLE public."Customer", public."Shipment", public."ShipmentLine" TO pqerp_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public."SalesOrder", public."SalesLine" TO pqerp_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public."Transfer", public."PurchaseOrder", public."PurchaseLine" TO pqerp_app;
GRANT SELECT, INSERT ON TABLE public."ArrivalReview" TO pqerp_app;
GRANT UPDATE (decision, reason, "deliveryId") ON TABLE public."ArrivalReview" TO pqerp_app;
GRANT SELECT, INSERT ON TABLE public."Supplier", public."Delivery", public."PurchaseReceipt" TO pqerp_app;
REVOKE ALL PRIVILEGES ON TABLE public."Audit" FROM PUBLIC, pqerp_app;
GRANT SELECT, INSERT ON TABLE public."Audit", public."StockEntry" TO pqerp_app;

-- Finance runtime grants
GRANT SELECT, INSERT, UPDATE ON "FinanceProfile", "FinanceDocument" TO pqerp_app;
GRANT SELECT, INSERT, UPDATE ON "AccessRole", "CashMatch" TO pqerp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "FinanceReview" TO pqerp_app;
GRANT SELECT ON "ValuationAdjustment" TO pqerp_app;
GRANT SELECT, INSERT ON "ValuationClose" TO pqerp_app;
GRANT SELECT, INSERT ON "FinancePortion", "CashEntry", "TaxCode" TO pqerp_app;

-- Reports runtime grant
GRANT SELECT, INSERT, UPDATE, DELETE ON "StockMinimum" TO pqerp_app;

-- M11 Replenishment
GRANT SELECT, INSERT, UPDATE ON "ReplenishmentPolicy", "SupplierConstraint" TO pqerp_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "SupplierPreference" TO pqerp_app;
GRANT SELECT, INSERT ON "PlanningSubmission" TO pqerp_app;

-- Commerce runtime grants
GRANT SELECT, INSERT, UPDATE ON "CommerceConnection", "CommerceMapping", "CommerceOrder" TO pqerp_app;
GRANT SELECT, INSERT, UPDATE ON "CommerceScan" TO pqerp_app;
GRANT SELECT, INSERT ON "CommerceObservation", "CommerceEvent" TO pqerp_app;
