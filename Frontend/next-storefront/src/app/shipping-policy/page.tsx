"use client";
import PageComponent from "../../old-pages/ShippingPolicy/ShippingPolicy";
import CmsPolicyView from "../../components/CmsPolicyView";

export default function Page() {
  return <CmsPolicyView policyKey="shipping-policy" fallback={<PageComponent />} />;
}
