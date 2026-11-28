"use client";
import PageComponent from "../../old-pages/PrivacyPolicy/PrivacyPolicy";
import CmsPolicyView from "../../components/CmsPolicyView";

export default function Page() {
  return <CmsPolicyView policyKey="privacy-policy" fallback={<PageComponent />} />;
}
