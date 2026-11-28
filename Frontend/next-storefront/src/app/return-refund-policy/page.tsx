"use client";
import PageComponent from "../../old-pages/ReturnRefundPolicy/ReturnRefundPolicy";
import CmsPolicyView from "../../components/CmsPolicyView";

export default function Page() {
  return <CmsPolicyView policyKey="return-refund-policy" fallback={<PageComponent />} />;
}
