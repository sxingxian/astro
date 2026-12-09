import { ServicePage } from "@/components/ServicePage";
import { metadataFor } from "@/content/meta";

export const metadata = metadataFor("en", "ziwei");

export default function Page() {
  return <ServicePage service="ziwei" lang="en" />;
}
