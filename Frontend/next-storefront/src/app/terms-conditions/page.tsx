"use client";
import PageComponent from "../../old-pages/TermsConditions/TermsConditions";
import CmsPolicyView from "../../components/CmsPolicyView";

export default function Page() {
  return <CmsPolicyView policyKey="terms-conditions" fallback={<PageComponent />} />;
}
