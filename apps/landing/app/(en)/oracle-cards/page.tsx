import { ServicePage } from "@/components/ServicePage";
import { metadataFor } from "@/content/meta";

export const metadata = metadataFor("en", "oracle");

export default function Page() {
  return <ServicePage service="oracle" lang="en" />;
}
